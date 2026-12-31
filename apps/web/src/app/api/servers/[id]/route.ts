import { needsEula } from "@aude/core/mcEula";
import { statusUrl } from "@aude/core/env";
import { z } from "zod";
import { db, t, eq } from "@aude/db";
import { deleteServer, newStatusSlug, deletionDate, EXPIRED_RETENTION_DAYS } from "@aude/core/provisioning";
import { effectiveLimits } from "@aude/core/serverOps";
import { logActivity } from "@aude/core/activity";
import { can } from "@aude/core/permissions";
import { lineFor } from "@aude/core/catalog";
import { setMaintenance } from "@aude/core/maintenance";
import { llmReady } from "@aude/core/llm";
import { switchedOff } from "@aude/core/switches";
import { route, requireServer, body, bad } from "@/lib/http";

export const GET = route<{ id: string }>(async (_req, { id }) => {
  const a = await requireServer(id, "view");
  const s = a.server;
  const lim = await effectiveLimits(s);
  const egg = s.eggId ? await db.query.eggs.findFirst({ where: eq(t.eggs.id, s.eggId) }) : null;
  const node = s.nodeId ? await db.query.nodes.findFirst({ where: eq(t.nodes.id, s.nodeId) }) : null;
  const perms = ["console.read", "console.write", "power", "files.read", "files.write", "backups", "schedules", "startup", "network", "players", "plugins", "members", "settings", "deploy", "danger", "billing", "ai"] as const;
  return {
    id: s.id, name: s.name, status: s.status, category: s.category, backend: s.backend, role: a.role, isStaff: a.isStaff,
    poolId: s.poolId, expiresAt: s.expiresAt, createdAt: s.createdAt,
    deleteAt: s.status === "EXPIRED" ? deletionDate(s.expiresAt) : null, retentionDays: EXPIRED_RETENTION_DAYS,
    limits: { memoryMb: lim.memoryMb, diskMb: lim.diskMb, cpuPercent: lim.cpuPercent, backups: lim.plan.backups, allocations: lim.plan.allocations },
    plan: { id: lim.plan.id, name: lim.plan.name, isFree: lim.plan.isFree, priceKrw: lim.plan.priceKrw },
    extra: { memoryMb: s.extraMemoryMb, diskMb: s.extraDiskMb, cpuPercent: s.extraCpuPercent, expiresAt: s.extraExpiresAt },
    egg: egg ? { id: egg.id, name: egg.name, variant: egg.variant, allowCustomImage: egg.allowCustomImage } : null,
    node: node ? { name: node.name, location: node.location, publicIp: node.publicIp } : null,
    line: lineFor(s.category)?.title ?? s.category,
    maintenance: s.maintenance, maintenanceMsg: s.maintenanceMsg,
    statusSlug: s.statusSlug, statusUrl: s.statusSlug ? statusUrl(`/${s.statusSlug}`) : null, statusPublic: s.statusPublic, discordInvite: s.discordInvite,
    staticMode: s.staticMode, autoRestartCrash: s.autoRestartCrash, crashExplain: s.crashExplain, aiAuto: !!s.features?.aiAuto,
    // AI 를 지금 쓸 수 있는지: 쓸 수 있으면 AI 탭이 첫 화면이다
    aiReady: llmReady() && !(await switchedOff("ai")),
    healthcheck: { type: s.healthcheckType, target: s.healthcheckTarget, autoRestart: s.healthcheckAutoRestart, lastOk: s.lastHealthOk, lastAt: s.lastHealthAt },
    mcLoader: s.mcLoader, bedrock: s.bedrock, needsEula: await needsEula(s), botMode: s.botMode, lxcIp: s.lxcIp, sshUser: s.sshUser,
    permissions: Object.fromEntries(perms.map((p) => [p, can(a.role, p)])),
  };
});

const Patch = z.object({
  name: z.string().min(1).max(60).optional(),
  maintenance: z.boolean().optional(),
  maintenanceMsg: z.string().max(200).nullable().optional(),
  statusPublic: z.boolean().optional(),
  discordInvite: z.string().regex(/^(https:\/\/)?(discord\.gg|discord\.com\/invite)\/[\w-]+$/, "디스코드 초대 링크 형식이 아닙니다.").nullable().optional(),
  staticMode: z.boolean().optional(),
  autoRestartCrash: z.boolean().optional(),
  crashExplain: z.boolean().optional(),
  healthcheck: z.object({ autoRestart: z.boolean() }).optional(),
  // AI 자동 모드: 켜면 위험한 작업도 묻지 않고 한다
  aiAuto: z.boolean().optional(),
});

export const PATCH = route<{ id: string }>(async (req, { id }) => {
  const a = await requireServer(id, "settings");
  const b = await body(req, Patch);
  const set: Partial<typeof t.servers.$inferInsert> = {};
  if (b.name !== undefined) set.name = b.name;
  if (b.maintenanceMsg !== undefined && b.maintenance === undefined) set.maintenanceMsg = b.maintenanceMsg;
  if (b.statusPublic !== undefined) {
    set.statusPublic = b.statusPublic;
    if (b.statusPublic && !a.server.statusSlug) set.statusSlug = newStatusSlug();
  }
  if (b.discordInvite !== undefined) set.discordInvite = b.discordInvite ? (b.discordInvite.startsWith("https://") ? b.discordInvite : `https://${b.discordInvite}`) : null;
  if (b.staticMode !== undefined) set.staticMode = b.staticMode;
  if (b.autoRestartCrash !== undefined) set.autoRestartCrash = b.autoRestartCrash;
  if (b.crashExplain !== undefined) set.crashExplain = b.crashExplain;
  if (b.aiAuto !== undefined) set.features = { ...a.server.features, aiAuto: b.aiAuto };
  if (b.healthcheck) {
    // 헬스체크는 항상 이 서버를 직접 확인한다. 여기서는 응답 없을 때 다시 켤지만 정한다
    Object.assign(set, { healthcheckType: "SELF", healthcheckTarget: null, healthcheckAutoRestart: b.healthcheck.autoRestart, healthFailCount: 0 });
  }
  if (Object.keys(set).length) await db.update(t.servers).set(set).where(eq(t.servers.id, id));
  if (b.maintenance !== undefined) {
    try { await setMaintenance(a.server, b.maintenance, a.user.id, b.maintenanceMsg); } catch (e) { throw bad(e instanceof Error ? e.message : "바꾸지 못했어요."); }
  }
  await logActivity({ serverId: id, userId: a.user.id, action: "server.settings_updated", meta: Object.keys(set) });
  return { ok: true };
});

export const DELETE = route<{ id: string }>(async (req, { id }) => {
  const a = await requireServer(id, "danger");
  const b = await body(req, z.object({ confirm: z.string() }));
  if (b.confirm !== a.server.name) throw bad("확인을 위해 서버 이름을 정확히 입력하세요.");
  await deleteServer(id, a.user.id);
  return { ok: true };
});
