// 서버 생성/리소스 변경/정지/삭제/노드 이전
import { BEDROCK_VARIANTS } from "./minecraft";
import { autoSetupFeatures } from "./mcExtras";
import { settleReferral } from "./referral";
import { db, t, eq, and, ne, sql, inArray } from "@aude/db";
import { ptero, isPteroV2, type PteroServer } from "./pterodactyl";
import { lxc } from "./lxc";
import { effectiveLimits, ops, type ServerRow } from "./serverOps";
import { logActivity, systemLog } from "./activity";
import { notify } from "./discord";
import { randomToken } from "./security";
import { cloudflare } from "./cloudflare";
import { assignMain, releaseServer, syncAaaa } from "./ipv6";
import { autoSubdomain } from "./domains";
import { freshPasswords } from "./dbAdmin";

const DAY = 86_400_000;
export const FREE_PERIOD_DAYS = 7;
export const PAID_PERIOD_DAYS = 30;
/** 만료 후 데이터 보관 기간. 이 안에 갱신하면 서버가 그대로 복구된다 */
export const EXPIRED_RETENTION_DAYS = Number(process.env.EXPIRED_RETENTION_DAYS ?? 30);

export function deletionDate(expiresAt: Date): Date {
  return new Date(expiresAt.getTime() + EXPIRED_RETENTION_DAYS * DAY);
}

/** 플랜의 DB 개수: 음수면 무제한 (Pterodactyl 에는 null 로 보냄) */
export const dbLimit = (n: number) => (n < 0 ? null : n);

export class CapacityError extends Error {
  constructor() { super("현재 수용 가능한 노드가 없습니다."); }
}

type NodeRow = typeof t.nodes.$inferSelect;
type PlanRow = typeof t.plans.$inferSelect;
type UserRow = typeof t.users.$inferSelect;

async function usedOnNode(nodeId: string) {
  const rows = await db
    .select({
      mem: sql<number>`coalesce(sum(${t.plans.memoryMb} + ${t.servers.extraMemoryMb}),0)`,
      disk: sql<number>`coalesce(sum(${t.plans.diskMb} + ${t.servers.extraDiskMb}),0)`,
    })
    .from(t.servers)
    .innerJoin(t.plans, eq(t.plans.id, t.servers.planId))
    .where(and(eq(t.servers.nodeId, nodeId), ne(t.servers.status, "DELETED")));
  return { mem: Number(rows[0]?.mem ?? 0), disk: Number(rows[0]?.disk ?? 0) };
}

export async function pickNode(plan: PlanRow, preferNodeId?: string): Promise<NodeRow | null> {
  const nodes = await db.select().from(t.nodes).where(and(eq(t.nodes.backend, plan.backend), eq(t.nodes.maintenance, false)));
  const candidates = preferNodeId ? nodes.filter((n) => n.id === preferNodeId) : nodes;
  let best: { node: NodeRow; free: number } | null = null;
  for (const n of candidates) {
    const used = await usedOnNode(n.id);
    const freeMem = n.memoryMb - used.mem;
    const freeDisk = n.diskMb - used.disk;
    if (freeMem >= plan.memoryMb && freeDisk >= plan.diskMb && (!best || freeMem > best.free)) best = { node: n, free: freeMem };
  }
  return best?.node ?? null;
}

export async function hasCapacity(planId: string): Promise<boolean> {
  const plan = await db.query.plans.findFirst({ where: eq(t.plans.id, planId) });
  if (!plan) return false;
  return (await pickNode(plan)) !== null;
}

async function ensurePteroUser(user: UserRow): Promise<number> {
  if (user.pteroUserId) return user.pteroUserId;
  const existing = await ptero.findUserByEmail(user.email);
  const pu =
    existing ??
    (await ptero.createUser({
      email: user.email,
      username: `aude_${user.id.replace(/-/g, "").slice(0, 12)}`,
      first_name: user.name.slice(0, 30) || "Aude",
      last_name: "User",
      external_id: user.id,
    }));
  await db.update(t.users).set({ pteroUserId: pu.id }).where(eq(t.users.id, user.id));
  return pu.id;
}

/** 서버 생성 (주문 이행/무료서버) */
export async function provisionServer(input: { userId: string; planId: string; name: string; eggId?: string; presetId?: string; nodeId?: string; workspaceId?: string | null }): Promise<ServerRow> {
  const user = await db.query.users.findFirst({ where: eq(t.users.id, input.userId) });
  const plan = await db.query.plans.findFirst({ where: eq(t.plans.id, input.planId) });
  if (!user || !plan) throw new Error("사용자 또는 플랜이 없어요.");
  const eggId = input.eggId ?? plan.eggId;
  const egg = eggId ? await db.query.eggs.findFirst({ where: eq(t.eggs.id, eggId) }) : null;
  if (!egg) throw new Error("서버 템플릿(에그)이 지정되지 않았어요.");
  const preset = input.presetId ? await db.query.communityPresets.findFirst({ where: eq(t.communityPresets.id, input.presetId) }) : null;
  const node = await pickNode(plan, input.nodeId);
  if (!node) throw new CapacityError();

  const days = plan.isFree ? FREE_PERIOD_DAYS : PAID_PERIOD_DAYS;
  const [server] = await db
    .insert(t.servers)
    .values({
      name: input.name.slice(0, 60),
      ownerId: user.id,
      workspaceId: input.workspaceId ?? null,
      planId: plan.id,
      nodeId: node.id,
      eggId: egg.id,
      category: plan.category,
      backend: plan.backend,
      status: "PROVISIONING",
      expiresAt: new Date(Date.now() + days * DAY),
    })
    .returning();
  if (!server) throw new Error("서버 레코드 생성 실패");
  await db.insert(t.serverMembers).values({ serverId: server.id, userId: user.id, role: "OWNER" });
  // 친구 초대로 가입했다면 첫 서버에서 쿠폰 지급 (실패해도 서버 생성은 계속)
  void settleReferral(user.id).catch((e) => console.error("[referral] settle 실패", e));

  try {
    if (plan.backend === "PTERODACTYL") {
      // v2 는 nest 가 없어도 된다
      if (!node.pteroNodeId || !egg.pteroEggId || (!egg.pteroNestId && !isPteroV2())) throw new Error("Pterodactyl 노드/에그 매핑이 없어요.");
      const pteroUserId = await ensurePteroUser(user);
      // plan.allocations 는 "쓸 수 있는 최대 포트 수". 만들 때는 기본 포트만 잡고 나머지는 사용자가 네트워크 탭에서 추가한다.
      const allocs = await ptero.freeAllocations(node.pteroNodeId, Math.min(plan.allocations, Number(process.env.PORTS_AT_CREATE ?? 1)));
      if (allocs.length === 0) throw new CapacityError();
      const pEgg = await ptero.getEgg(egg.pteroNestId, egg.pteroEggId);
      const environment: Record<string, string> = {};
      for (const v of pEgg.relationships?.variables?.data ?? []) environment[v.attributes.env_variable] = v.attributes.default_value ?? "";
      Object.assign(environment, egg.environment ?? {}, preset?.environment ?? {});
      // 코드는 손님이 직접 올린다. 저장소 주소가 없는데 내려받으려다 설치가 실패하지 않게
      if (environment.USER_UPLOAD !== undefined && !environment.GIT_ADDRESS) environment.USER_UPLOAD = "1";
      if (plan.category === "DATABASE") freshPasswords(environment);
      const ps = await ptero.createServer({
        name: server.name,
        user: pteroUserId,
        egg: egg.pteroEggId,
        docker_image: preset?.dockerImage ?? egg.dockerImage ?? pEgg.docker_image,
        startup: preset?.startup ?? egg.startup ?? pEgg.startup,
        environment,
        limits: { memory: plan.memoryMb, swap: 0, disk: plan.diskMb, io: 500, cpu: plan.cpuPercent },
        feature_limits: { databases: dbLimit(plan.databases), allocations: plan.allocations, backups: plan.backups },
        allocation: { default: allocs[0]!.id, additional: allocs.slice(1).map((a) => a.id) },
        external_id: server.id,
      });
      // 플러그인 쓰는 자바 마크 서버는 Bedrock 접속(Geyser)을 기본으로 붙인다. 설치가 끝나면 worker 가 진행
      // 플러그인 쓰는 자바 마크 서버는 자동 세팅 (Bedrock · 지도 · 음성 채팅 · spark · 한국어). 설치가 끝나면 worker 가 진행
      const auto = plan.category === "MINECRAFT" && BEDROCK_VARIANTS.includes((egg.variant ?? "").toLowerCase());
      await db.update(t.servers).set({ pteroServerId: ps.id, pteroIdentifier: ps.identifier, status: "ACTIVE", bedrock: auto ? "AUTO" : null, ...(auto ? { features: autoSetupFeatures() } : {}) }).where(eq(t.servers.id, server.id));
    } else {
      const lxcName = `aude-${server.id.replace(/-/g, "").slice(0, 16)}`;
      // 공인 IP 는 남는 게 있을 때만 준다. 포트 포워딩 1000개는 항상
      const ipRow = await db.query.lxcIps.findFirst({ where: and(eq(t.lxcIps.nodeId, node.id), sql`${t.lxcIps.serverId} is null`) });
      const block = await allocatePortBlock(node.id);
      // 마크 서버 포트: 무료 5개, 유료 100개 (블록 자리는 그대로 1000칸씩 잡는다)
      const mcPorts = plan.category === "MINECRAFT" ? (server.poolId ? Number(process.env.POOL_PORTS ?? 100) : Math.max(5, plan.allocations)) : 0;
      const ports = mcPorts ? { start: block.start, count: Math.min(block.count, mcPorts) } : block;
      await db.update(t.servers).set({ portStart: ports.start, portCount: ports.count }).where(eq(t.servers.id, server.id));
      const r = await lxc.create(node, {
        name: lxcName,
        image: preset?.dockerImage ?? egg.lxcImage ?? "ubuntu:24.04",
        memoryMb: plan.memoryMb,
        cpuPercent: plan.cpuPercent,
        diskMb: plan.diskMb,
        ip: ipRow?.address,
        ports,
      });
      if (ipRow) await db.update(t.lxcIps).set({ serverId: server.id }).where(eq(t.lxcIps.id, ipRow.id));
      await db.update(t.servers).set({ lxcName, lxcIp: r.ipv4 ?? ipRow?.address ?? null, dedicatedIp: ipRow?.address ?? null, status: "ACTIVE" }).where(eq(t.servers.id, server.id));
    }
  } catch (e) {
    await db.update(t.servers).set({ status: "INSTALL_FAILED" }).where(eq(t.servers.id, server.id));
    await systemLog("error", "provision", `서버 생성 실패 ${server.id}`, { error: String(e) });
    await notify("error", "서버 생성 실패", `${user.email} / ${plan.name}\n${String(e).slice(0, 500)}`);
    throw e;
  }

  // IPv6 하나와 name.mine.pub 주소를 자동으로 붙인다. 실패해도 서버는 그대로 쓴다
  const made = (await db.query.servers.findFirst({ where: eq(t.servers.id, server.id) }))!;
  await assignMain(made).catch((e) => systemLog("warn", "ipv6", "IPv6 할당 실패", { serverId: server.id, e: String(e) }));
  await autoSubdomain(made).catch((e) => systemLog("warn", "domain", "자동 주소 만들기 실패", { serverId: server.id, e: String(e) }));
  await syncAaaa(server.id).catch(() => undefined);

  await logActivity({ serverId: server.id, userId: user.id, action: "server.created", meta: { plan: plan.slug } });
  await notify("server", "서버 생성", `${user.name} 님이 ${plan.name} 서버를 만들었습니다.`, [{ name: "서버", value: server.name }]);
  return (await db.query.servers.findFirst({ where: eq(t.servers.id, server.id) }))!;
}

/** 플랜+추가자원 반영 */
/** VPS(LXC) 포트 포워딩: 노드마다 겹치지 않는 1000개 블록 */
export const LXC_PORTS = Number(process.env.LXC_PORTS_PER_SERVER ?? 1000);
const LXC_PORT_BASE = Number(process.env.LXC_PORT_BASE ?? 20000);
const LXC_PORT_MAX = Number(process.env.LXC_PORT_MAX ?? 59999);
export async function allocatePortBlock(nodeId: string) {
  const used = new Set((await db.select({ p: t.servers.portStart }).from(t.servers).where(and(eq(t.servers.nodeId, nodeId), sql`${t.servers.portStart} is not null`))).map((r) => r.p));
  for (let start = LXC_PORT_BASE; start + LXC_PORTS - 1 <= LXC_PORT_MAX; start += LXC_PORTS) if (!used.has(start)) return { start, count: LXC_PORTS };
  throw new CapacityError();
}

export async function applyLimits(server: ServerRow) {
  const lim = await effectiveLimits(server);
  if (server.backend === "PTERODACTYL" && server.pteroServerId) {
    const cur: PteroServer = await ptero.getServer(server.pteroServerId);
    await ptero.updateBuild(server.pteroServerId, cur, { memory: lim.memoryMb, disk: lim.diskMb, cpu: lim.cpuPercent }, {
      backups: lim.plan.backups, databases: dbLimit(lim.plan.databases), allocations: lim.plan.allocations,
    });
  } else if (server.backend === "LXC" && server.nodeId && server.lxcName) {
    const node = await db.query.nodes.findFirst({ where: eq(t.nodes.id, server.nodeId) });
    if (node) await lxc.setLimits(node, server.lxcName, { memoryMb: lim.memoryMb, cpuPercent: lim.cpuPercent, diskMb: lim.diskMb });
  }
}

export async function changePlan(serverId: string, newPlanId: string, actorId: string) {
  const server = await db.query.servers.findFirst({ where: eq(t.servers.id, serverId) });
  const newPlan = await db.query.plans.findFirst({ where: eq(t.plans.id, newPlanId) });
  if (!server || !newPlan) throw new Error("서버 또는 플랜이 없어요.");
  if (newPlan.backend !== server.backend || newPlan.category !== server.category) throw new Error("같은 종류의 플랜으로만 변경할 수 있어요.");
  await db.update(t.servers).set({ planId: newPlanId }).where(eq(t.servers.id, serverId));
  await applyLimits({ ...server, planId: newPlanId });
  await logActivity({ serverId, userId: actorId, action: "server.plan_changed", meta: { from: server.planId, to: newPlanId } });
}

/** 기간 연장. 만료/정지 상태면 해제 */
export async function extendServer(serverId: string, days: number, actorId: string | null, reason: string) {
  const server = await db.query.servers.findFirst({ where: eq(t.servers.id, serverId) });
  if (!server) throw new Error("서버 없음");
  const base = server.expiresAt > new Date() ? server.expiresAt.getTime() : Date.now();
  const expiresAt = new Date(base + days * DAY);
  if (server.status === "DELETED") throw new Error("보관 기간이 지나 삭제된 서버는 복구할 수 없어요.");
  // 만료(EXPIRED)만 갱신으로 복구한다. 관리자 정지(SUSPENDED)는 갱신해도 풀리지 않는다.
  const restore = server.status === "EXPIRED";
  await db.update(t.servers).set({ expiresAt, status: restore ? "ACTIVE" : server.status }).where(eq(t.servers.id, serverId));
  if (restore) {
    await ops.unsuspend(server).catch((e) => systemLog("error", "extend", "정지 해제 실패", { serverId, e: String(e) }));
    await ops.power(server, "start").catch((e) => systemLog("warn", "extend", "복구 후 시작 실패", { serverId, e: String(e) }));
  }
  await logActivity({ serverId, userId: actorId, action: restore ? "server.restored" : "server.renewed", meta: { days, reason, expiresAt } });
}

/** 추가 리소스 임시 부여 (쿠폰/이벤트/교환권) */
export async function grantExtraResources(serverId: string, extra: { memoryMb: number; diskMb: number; cpuPercent: number; days: number }, actorId: string | null, reason: string) {
  const server = await db.query.servers.findFirst({ where: eq(t.servers.id, serverId) });
  if (!server) throw new Error("서버 없음");
  const updated = {
    extraMemoryMb: server.extraMemoryMb + extra.memoryMb,
    extraDiskMb: server.extraDiskMb + extra.diskMb,
    extraCpuPercent: server.extraCpuPercent + extra.cpuPercent,
    extraExpiresAt: new Date(Math.max(server.extraExpiresAt?.getTime() ?? 0, Date.now()) + extra.days * DAY),
  };
  await db.update(t.servers).set(updated).where(eq(t.servers.id, serverId));
  await applyLimits({ ...server, ...updated });
  await logActivity({ serverId, userId: actorId, action: "server.extra_resources", meta: { ...extra, reason } });
}

export async function clearExpiredExtras(server: ServerRow) {
  const cleared = { extraMemoryMb: 0, extraDiskMb: 0, extraCpuPercent: 0, extraExpiresAt: null };
  await db.update(t.servers).set(cleared).where(eq(t.servers.id, server.id));
  await applyLimits({ ...server, ...cleared });
  await logActivity({ serverId: server.id, action: "server.extra_expired" });
}

export async function suspendServer(serverId: string, status: "SUSPENDED" | "EXPIRED", reason: string) {
  const server = await db.query.servers.findFirst({ where: eq(t.servers.id, serverId) });
  if (!server) return;
  await ops.suspend(server).catch((e) => systemLog("error", "suspend", "정지 실패", { serverId, e: String(e) }));
  await db.update(t.servers).set({ status }).where(eq(t.servers.id, serverId));
  await logActivity({ serverId, action: `server.${status.toLowerCase()}`, meta: { reason } });
}

export async function deleteServer(serverId: string, actorId: string | null) {
  const server = await db.query.servers.findFirst({ where: eq(t.servers.id, serverId) });
  if (!server || server.status === "DELETED") return;
  // DNS 정리
  const doms = await db.select().from(t.domains).where(eq(t.domains.serverId, serverId));
  for (const d of doms) {
    for (const id of d.cfRecordIds) await cloudflare.deleteRecord(id).catch(() => undefined);
    if (d.cfCustomHostId) await cloudflare.deleteCustomHostname(d.cfCustomHostId).catch(() => undefined);
  }
  await db.delete(t.domains).where(eq(t.domains.serverId, serverId));
  await releaseServer(serverId).catch((e) => systemLog("warn", "ipv6", "IPv6 회수 실패", { serverId, e: String(e) }));
  if (server.backend === "PTERODACTYL" && server.pteroServerId) {
    await ptero.deleteServer(server.pteroServerId, true);
  } else if (server.backend === "LXC" && server.nodeId && server.lxcName) {
    const node = await db.query.nodes.findFirst({ where: eq(t.nodes.id, server.nodeId) });
    if (node) await lxc.destroy(node, server.lxcName);
    await db.update(t.lxcIps).set({ serverId: null }).where(eq(t.lxcIps.serverId, serverId));
  }
  await db.update(t.servers).set({
    status: "DELETED",
    pteroServerId: null, pteroIdentifier: null, lxcName: null, statusSlug: null,
  }).where(eq(t.servers.id, serverId));
  await logActivity({ serverId, userId: actorId, action: "server.deleted" });
}

/**
 * 노드 이전 (Pterodactyl): 백업 생성 → 새 노드에 같은 설정으로 서버 생성 → 백업 파일을 새 서버로 pull → 압축 해제 → 기존 서버 삭제.
 * 백업 다운로드 URL 은 Wings 가 서명한 1회용 URL 이므로 새 서버의 Wings 가 직접 받아갈 수 있다.
 */
export async function migrateServer(serverId: string, targetNodeId: string, actorId: string, log: (m: string) => void = () => undefined) {
  const server = await db.query.servers.findFirst({ where: eq(t.servers.id, serverId) });
  const target = await db.query.nodes.findFirst({ where: eq(t.nodes.id, targetNodeId) });
  if (!server || !target) throw new Error("서버 또는 대상 노드가 없어요.");
  if (server.backend !== "PTERODACTYL" || target.backend !== "PTERODACTYL" || !server.pteroServerId || !server.pteroIdentifier || !target.pteroNodeId)
    throw new Error("Pterodactyl 서버만 이전할 수 있어요.");
  const { pteroClient } = await import("./pterodactyl");
  const oldIdent = server.pteroIdentifier;
  log("서버 정지");
  await pteroClient.power(oldIdent, "stop").catch(() => undefined);
  log("백업 생성");
  const b = await pteroClient.createBackup(oldIdent, `migrate-${Date.now()}`);
  for (let i = 0; i < 360; i++) {
    const list = await pteroClient.listBackups(oldIdent);
    const cur = list.find((x) => x.uuid === b.uuid);
    if (cur?.completed_at) {
      if (!cur.is_successful) throw new Error("백업 실패");
      break;
    }
    await new Promise((r) => setTimeout(r, 5000));
  }
  const url = await pteroClient.backupDownloadUrl(oldIdent, b.uuid);
  const old = await ptero.getServer(server.pteroServerId);
  const inUse = (await pteroClient.allocations(oldIdent).catch(() => [])).length;
  const allocs = await ptero.freeAllocations(target.pteroNodeId, Math.max(1, inUse));
  if (allocs.length === 0) throw new CapacityError();
  log("새 노드에 서버 생성");
  const user = await db.query.users.findFirst({ where: eq(t.users.id, server.ownerId) });
  const ns = await ptero.createServer({
    name: old.name,
    user: user?.pteroUserId ?? (await ensurePteroUser(user!)),
    egg: old.egg,
    docker_image: old.container.image,
    startup: old.container.startup_command,
    environment: old.container.environment,
    limits: { memory: old.limits.memory, swap: old.limits.swap, disk: old.limits.disk, io: old.limits.io, cpu: old.limits.cpu },
    feature_limits: old.feature_limits,
    allocation: { default: allocs[0]!.id, additional: allocs.slice(1).map((a) => a.id) },
    external_id: undefined,
  });
  // 설치 완료 대기
  for (let i = 0; i < 120; i++) {
    try {
      const det = await pteroClient.details(ns.identifier);
      if (!(det as { is_installing?: boolean }).is_installing) break;
    } catch { /* not ready */ }
    await new Promise((r) => setTimeout(r, 5000));
  }
  await pteroClient.power(ns.identifier, "kill").catch(() => undefined);
  log("백업 파일 전송");
  await pteroClient.pull(ns.identifier, url, "/", "migrate-backup.tar.gz");
  await pteroClient.decompress(ns.identifier, "/", "migrate-backup.tar.gz");
  await pteroClient.remove(ns.identifier, "/", ["migrate-backup.tar.gz"]);
  log("DB 갱신 및 기존 서버 삭제");
  await db.update(t.servers).set({ pteroServerId: ns.id, pteroIdentifier: ns.identifier, nodeId: target.id }).where(eq(t.servers.id, serverId));
  await ptero.deleteServer(server.pteroServerId, true);
  await ptero.updateDetails(ns.id, { name: old.name, user: old.user, external_id: serverId }).catch(() => undefined);
  await logActivity({ serverId, userId: actorId, action: "server.migrated", meta: { to: target.name } });
  log("완료");
}

/** 소유권 이전 */
export async function transferOwnership(serverId: string, newOwnerId: string, actorId: string) {
  const server = await db.query.servers.findFirst({ where: eq(t.servers.id, serverId) });
  const newOwner = await db.query.users.findFirst({ where: eq(t.users.id, newOwnerId) });
  if (!server || !newOwner) throw new Error("서버 또는 사용자가 없어요.");
  await db.update(t.servers).set({ ownerId: newOwnerId }).where(eq(t.servers.id, serverId));
  await db.delete(t.serverMembers).where(and(eq(t.serverMembers.serverId, serverId), inArray(t.serverMembers.userId, [newOwnerId, server.ownerId])));
  await db.insert(t.serverMembers).values([
    { serverId, userId: newOwnerId, role: "OWNER" },
    { serverId, userId: server.ownerId, role: "ADMIN" },
  ]);
  if (server.backend === "PTERODACTYL" && server.pteroServerId) {
    const pid = await ensurePteroUser(newOwner);
    await ptero.updateDetails(server.pteroServerId, { name: server.name, user: pid, external_id: serverId });
  }
  await logActivity({ serverId, userId: actorId, action: "server.ownership_transferred", meta: { to: newOwner.email } });
}

export function newStatusSlug(): string {
  return randomToken(6).toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 8);
}
