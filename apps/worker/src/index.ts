// Audest 백그라운드 워커: 결제 감지, 만료 처리, 모니터링, 선주문, 빌드/배포 큐
import { db, t, eq, and, lt, lte, gt, inArray, isNotNull, sql, desc } from "@aude/db";
import { mapStep, mcAutoStep } from "@aude/core/mcExtras";
import { tuneStep } from "@aude/core/mcStarter";
import { ensurePolicy, syncPorts, endAutoAttacks, gatewaysActive } from "@aude/core/shield";
import { syncWebDns, syncEdgeDns, migrateSubdomains, syncCloudflareBans, proxyCapable, setProxyProtocol } from "@aude/core/shieldEdge";
import { syncTunnel } from "@aude/core/cloudflareShield";
import { facts, koTime, escapeHtml } from "@aude/core/mail";
import {
  scanCryptoPayments, fulfillOrder, EXPIRED_RETENTION_DAYS, deletionDate, suspendServer, deleteServer, clearExpiredExtras, ops, checkServer, bedrockStep, healInstall,
  processPluginJob, runDeployment, logActivity, systemLog, notify, sendMail, button, appUrl, runAutoRenew, explainCrash, wantsMail, runZoneMonitors, dmUser,
} from "@aude/core";

const DAY = 86_400_000;

function every(name: string, ms: number, fn: () => Promise<void>) {
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    const started = Date.now();
    try { await fn(); } catch (e) { console.error(`[${name}]`, e); await systemLog("error", `worker.${name}`, String(e)); }
    finally { running = false; if (Date.now() - started > ms) console.warn(`[${name}] ${Date.now() - started}ms 소요`); }
  };
  setTimeout(tick, 2000 + Math.random() * 3000);
  setInterval(tick, ms);
}

// ── 결제 ──
every("crypto", 60_000, scanCryptoPayments);

every("orders.expire", 10 * 60_000, async () => {
  const rows = await db.update(t.orders).set({ status: "EXPIRED" }).where(and(eq(t.orders.status, "PENDING"), lt(t.orders.expiresAt, new Date()), sql`(${t.orders.method} <> 'CRYPTO' or not exists (select 1 from crypto_payments c where c.order_id = ${t.orders.id} and c.status in ('DETECTED','REVIEW')))`)).returning({ id: t.orders.id });
  if (rows.length) await db.update(t.preorders).set({ status: "CANCELLED" }).where(and(inArray(t.preorders.orderId, rows.map((r) => r.id)), eq(t.preorders.status, "WAITING")));
});

every("preorders", 5 * 60_000, async () => {
  const waiting = await db.select({ orderId: t.preorders.orderId }).from(t.preorders).innerJoin(t.orders, eq(t.orders.id, t.preorders.orderId)).where(and(eq(t.preorders.status, "WAITING"), eq(t.orders.status, "PAID")));
  for (const w of waiting) {
    const o = await fulfillOrder(w.orderId).catch((e) => { console.error("[preorder]", e); return null; });
    if (o?.status === "FULFILLED") {
      await db.insert(t.userMessages).values({ userId: o.userId, title: "선주문 처리 완료", body: "자리가 생겨 서버가 만들어졌습니다." });
    }
  }
  // 이행 실패로 PAID 에 머문 주문(선주문 아님)도 재시도
  const stuck = await db.select({ id: t.orders.id }).from(t.orders).where(and(eq(t.orders.status, "PAID"), lt(t.orders.paidAt, new Date(Date.now() - 5 * 60_000)), sql`not exists (select 1 from preorders p where p.order_id = ${t.orders.id})`)).limit(20);
  for (const s of stuck) await fulfillOrder(s.id).catch(() => undefined);
});

// ── 손님 도메인 상태 확인 (켠 도메인만, 5분마다) ──
every("zoneMonitors", 5 * 60_000, () => runZoneMonitors());

// ── 포인트로 자동 연장 (만료 하루 전부터) ──
every("autoRenew", 30 * 60_000, () => runAutoRenew());
// 업그레이드 · 저장공간 늘리기가 서버에 덜 들어갔으면 다시 맞추기
every("poolSync", 15 * 60_000, async () => { await (await import("@aude/core/pools")).syncPoolServers(); });
// 기업 무료 체험이 끝난 워크스페이스를 팀으로
every("trials", 30 * 60_000, async () => { await (await import("@aude/core/workspaces")).endTrials(); });
// 감사 기록 웹훅 다시 보내기 · 오래 지난 회사 토큰 정리
every("auditHooks", 60_000, async () => { await (await import("@aude/core/workspaces")).runHookDeliveries(); });
every("tokens", DAY, async () => { await (await import("@aude/core/enterprise")).cleanExpiredTokens(); });

// ── 만료 / 갱신 알림 ──
every("domainCare", 60 * 60_000, async () => { await (await import("@aude/core/domainCare")).runDomainCare(); await (await import("@aude/core/domainTools")).runDomainWatch(); });
every("dnsSnapshots", DAY, async () => { await (await import("@aude/core/domainTools")).runSnapshots(); });
// IPv6 (사용자에게는 안 보임): 주소 없는 서버에 자동으로 주고 AAAA 붙이기, 하루에 한 번 설정 백업
every("ip6Aaaa", 60 * 60_000, async () => { const m = await import("@aude/core/ipv6"); await m.assignMissing(); await m.syncAaaa(); });
every("ip6Backups", DAY, async () => { await (await import("@aude/core/ipv6")).runIp6Backups(); });

// ── 만료 ──
every("expiry", 10 * 60_000, async () => {
  const now = new Date();
  const expired = await db.select().from(t.servers).where(and(eq(t.servers.status, "ACTIVE"), lt(t.servers.expiresAt, now)));
  for (const s of expired) {
    await suspendServer(s.id, "EXPIRED", "기간 만료");
    const owner = await db.query.users.findFirst({ where: eq(t.users.id, s.ownerId) });
    if (owner) {
      await db.insert(t.userMessages).values({ userId: owner.id, title: "서버 만료", body: `"${s.name}" 서버가 만료되어 정지되었습니다. 데이터는 ${EXPIRED_RETENTION_DAYS}일 동안 보관되며, ${deletionDate(s.expiresAt).toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul" })} 전에 갱신하면 그대로 복구됩니다.` });
      void dmUser(owner.id, { title: "서버가 만료돼 멈췄어요", body: `"${s.name}" 서버의 기간이 끝났어요. ${EXPIRED_RETENTION_DAYS}일 안에 연장하면 그대로 돌아와요.`, link: `/servers/${s.id}`, linkLabel: "연장하기", tone: "bad" });
      await sendMail(owner.email, "서버 기간이 끝났어요", `<p>"${escapeHtml(s.name)}" 서버의 기간이 끝나서 멈췄어요. ${EXPIRED_RETENTION_DAYS}일 안에 연장하면 쓰던 그대로 돌아와요.</p>${facts([["서버", escapeHtml(s.name)], ["지워지는 날", deletionDate(s.expiresAt).toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul", year: "numeric", month: "long", day: "numeric" })]])}${button(appUrl(`/servers/${s.id}`), "연장하기")}`, { art: "expire" }).catch(() => undefined);
    }
  }
  // 만료 후 유예기간 경과 → 삭제
  const toDelete = await db.select().from(t.servers).where(and(eq(t.servers.status, "EXPIRED"), lt(t.servers.expiresAt, new Date(Date.now() - EXPIRED_RETENTION_DAYS * DAY))));
  for (const s of toDelete) {
    await deleteServer(s.id, null).catch((e) => systemLog("error", "expiry.delete", String(e), { serverId: s.id }));
  }
  // 삭제 3일 전 마지막 경고
  const nearDelete = await db.select().from(t.servers).where(and(eq(t.servers.status, "EXPIRED"), lt(t.servers.expiresAt, new Date(Date.now() - (EXPIRED_RETENTION_DAYS - 3) * DAY))));
  for (const s of nearDelete) {
    if (!(await db.insert(t.discordRewardKeys).values({ key: `delete-notice:${s.id}:${s.expiresAt.toISOString()}` }).onConflictDoNothing().returning()).length) continue;
    const owner = await db.query.users.findFirst({ where: eq(t.users.id, s.ownerId) });
    if (!owner) continue;
    await db.insert(t.userMessages).values({ userId: owner.id, title: "서버 삭제 예정", body: `"${s.name}" 서버가 ${deletionDate(s.expiresAt).toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul" })} 에 삭제됩니다. 지금 갱신하면 복구됩니다.` });
    void dmUser(owner.id, { title: "만료된 서버가 곧 지워져요", body: `"${s.name}" 서버가 3일 뒤 지워져요. 지금 연장하면 그대로 돌아와요.`, link: `/servers/${s.id}`, linkLabel: "연장하기", tone: "bad" });
    await sendMail(owner.email, "서버가 3일 뒤에 지워져요", `<p>"${escapeHtml(s.name)}" 서버를 보관하는 기간이 3일 남았어요. 지금 연장하면 쓰던 그대로 돌아와요. 지워진 뒤에는 되돌릴 수 없어요.</p>${facts([["서버", escapeHtml(s.name)], ["지워지는 날", deletionDate(s.expiresAt).toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul", year: "numeric", month: "long", day: "numeric" })]])}${button(appUrl(`/servers/${s.id}`), "연장하고 되살리기")}`, { art: "expire" }).catch(() => undefined);
  }
  // 만료 2일 전 알림 (하루 한 번)
  const soon = await db.select().from(t.servers).where(and(eq(t.servers.status, "ACTIVE"), lte(t.servers.expiresAt, new Date(Date.now() + 2 * DAY)), gt(t.servers.expiresAt, now)));
  for (const s of soon) {
    const key = `expiry-notice:${s.id}:${s.expiresAt.toISOString().slice(0, 10)}`;
    const [ins] = await db.insert(t.discordRewardKeys).values({ key }).onConflictDoNothing().returning();
    if (!ins) continue;
    const owner = await db.query.users.findFirst({ where: eq(t.users.id, s.ownerId) });
    if (!owner) continue;
    if (owner.deletedAt) continue;
    const pool = s.poolId ? await db.query.resourcePools.findFirst({ where: eq(t.resourcePools.id, s.poolId) }) : null;
    const auto = pool?.autoRenew ? " 자동 연장을 켜 두셔서, 포인트가 충분하면 만료 하루 전에 알아서 연장돼요." : "";
    await db.insert(t.userMessages).values({ userId: owner.id, title: "만료 예정", body: `"${s.name}" 서버가 곧 만료됩니다.${auto}` });
    void dmUser(owner.id, { title: "서버 기간이 곧 끝나요", body: `"${s.name}" 서버가 <t:${Math.floor(s.expiresAt.getTime() / 1000)}:R> 끝나요.${auto}`, link: s.poolId ? `/servers?renew=${s.poolId}` : `/servers/${s.id}`, linkLabel: "연장하기", tone: "warn", kind: "expiry" });
    // 만료 예정 메일은 끌 수 있다 (만료 · 삭제 직전 메일은 데이터가 걸려 있어서 늘 보낸다)
    if (wantsMail(owner, "expiry")) await sendMail(owner.email, "서버 기간이 곧 끝나요", `<p>"${escapeHtml(s.name)}" 서버의 기간이 곧 끝나요.${auto}</p>${facts([["서버", escapeHtml(s.name)], ["끝나는 때", koTime(s.expiresAt)]])}${button(appUrl(s.poolId ? `/servers?renew=${s.poolId}` : `/servers/${s.id}`), auto ? "서버 보기" : "연장하기")}`, { art: "expire", footer: "notice" }).catch(() => undefined);
  }
  // 추가 리소스 만료
  const extras = await db.select().from(t.servers).where(and(isNotNull(t.servers.extraExpiresAt), lt(t.servers.extraExpiresAt, now), inArray(t.servers.status, ["ACTIVE", "SUSPENDED", "EXPIRED"])));
  for (const s of extras) await clearExpiredExtras(s).catch((e) => systemLog("error", "extras", String(e), { serverId: s.id }));
});

// ── 리소스 수집 + 헬스체크(가동률) + 크래시 감지 ──
const lastState = new Map<string, string>();
every("metrics", 60_000, async () => {
  const servers = await db.select().from(t.servers).where(eq(t.servers.status, "ACTIVE"));
  const queue = [...servers];
  const workers = Array.from({ length: 8 }, async () => {
    for (let s = queue.shift(); s; s = queue.shift()) {
      try {
        const r = await ops.resources(s);
        await db.insert(t.resourceSamples).values({ serverId: s.id, cpu: r.cpuPercent, memoryMb: r.memoryMb, diskMb: r.diskMb, netRxKb: r.netRxBytes / 1024, netTxKb: r.netTxBytes / 1024 });
        await checkServer(s, r.state).catch(() => undefined);
        if (r.state === "running") void resourceAlert(s, r).catch(() => undefined);
        const prev = lastState.get(s.id);
        lastState.set(s.id, r.state);
        if (prev === "running" && r.state === "offline" && !s.maintenance) {
          // 최근 2분 안에 사용자가 정지/종료한 기록이 없으면 크래시로 판단
          const recent = await db.select({ a: t.activityLogs.action }).from(t.activityLogs).where(and(eq(t.activityLogs.serverId, s.id), gt(t.activityLogs.createdAt, new Date(Date.now() - 2 * 60_000)), sql`${t.activityLogs.action} in ('power.stop','power.kill','power.restart','server.paused','backup.restore','deploy.queued')`)).limit(1);
          if (recent.length === 0) {
            await logActivity({ serverId: s.id, action: "server.crashed" });
            await notify("server", "서버 크래시 감지", `${s.name} (${s.id})`);
            if (s.autoRestartCrash) {
              await ops.power(s, "start");
              await logActivity({ serverId: s.id, action: "server.auto_restarted" });
            }
            // AI 가 로그를 읽고 왜 멈췄는지 메일로 (기다리지 않는다)
            void explainCrash(s, s.autoRestartCrash).catch((e) => systemLog("warn", "crash-explain", String(e), { serverId: s.id }));
          }
        }
      } catch { /* 노드 연결 실패는 건너뜀 */ }
    }
  });
  await Promise.all(workers);
});

// ── 리소스 알림: CPU · RAM · 디스크가 10분 넘게 거의 다 차면 주인에게 (종류마다 6시간에 한 번) ──
const hot = new Map<string, number>();
async function resourceAlert(s: typeof t.servers.$inferSelect, r: { cpuPercent: number; memoryMb: number; memoryLimitMb: number; diskMb: number; diskLimitMb: number }) {
  const plan = await db.query.plans.findFirst({ where: eq(t.plans.id, s.planId), columns: { cpuPercent: true } });
  const cpuMax = (s.poolId ? 0 : plan?.cpuPercent ?? 0) + s.extraCpuPercent;
  const checks: [string, boolean, string][] = [
    ["cpu", cpuMax > 0 && r.cpuPercent >= cpuMax * 0.95, `CPU 를 거의 다 쓰고 있어요 (${Math.round(r.cpuPercent)}%). 렉이 생길 수 있어요.`],
    ["ram", r.memoryLimitMb > 0 && r.memoryMb >= r.memoryLimitMb * 0.95, `RAM 이 거의 찼어요 (${Math.round(r.memoryMb)} / ${r.memoryLimitMb}MB). 서버가 꺼질 수 있어요.`],
    ["disk", r.diskLimitMb > 0 && r.diskMb >= r.diskLimitMb * 0.9, `저장공간이 거의 찼어요 (${(r.diskMb / 1024).toFixed(1)} / ${(r.diskLimitMb / 1024).toFixed(0)}GB). ${s.category === "DATABASE" ? "꽉 차면 새로 저장할 수 없어요." : "내 서버 화면에서 무료로 늘릴 수 있어요."}`],
  ];
  for (const [kind, over, text] of checks) {
    const k = `${s.id}:${kind}`;
    if (!over) { hot.delete(k); continue; }
    const n = (hot.get(k) ?? 0) + 1; hot.set(k, n);
    // 디스크는 바로, CPU · RAM 은 10분 이어질 때
    if (kind !== "disk" && n < 10) continue;
    const slot = Math.floor(Date.now() / (6 * 3600_000));
    if (!(await db.insert(t.discordRewardKeys).values({ key: `res-alert:${k}:${slot}` }).onConflictDoNothing().returning()).length) continue;
    await logActivity({ serverId: s.id, action: `resource.${kind}_high` });
    void dmUser(s.ownerId, { title: `${s.name} · ${kind === "cpu" ? "CPU" : kind === "ram" ? "RAM" : "저장공간"} 부족`, body: `${text}\n자주 그러면 더 큰 요금제로 올려 보세요.`, link: `/servers/${s.id}`, linkLabel: "서버 열기", tone: "warn", kind: "server" });
  }
}

// ── 새 서버 설치 확인: 실패했으면 알아서 다시 설치한다 ──
const installed = new Set<string>();
every("install", 60_000, async () => {
  const list = await db.select().from(t.servers).where(and(eq(t.servers.status, "ACTIVE"), eq(t.servers.backend, "PTERODACTYL"), gt(t.servers.createdAt, new Date(Date.now() - DAY))));
  for (const s of list) {
    if (installed.has(s.id)) continue;
    const st = await healInstall(s).catch((e) => { void systemLog("warn", "install", String(e), { serverId: s.id }); return "unknown"; });
    if (st === "ready") installed.add(s.id);
  }
});

// ── Bedrock 접속(Geyser) 준비: 설치 끝 → 플러그인 받기 → 첫 실행 뒤 설정 고치기 ──
every("bedrock", 60_000, async () => {
  const list = await db.select().from(t.servers).where(and(eq(t.servers.status, "ACTIVE"), inArray(t.servers.bedrock, ["PENDING", "INSTALLED"])));
  for (const s of list) {
    const next = await bedrockStep(s).catch((e) => { systemLog("warn", "bedrock", String(e), { serverId: s.id }); return s.bedrock; });
    if (next !== s.bedrock) {
      await db.update(t.servers).set({ bedrock: next }).where(eq(t.servers.id, s.id));
      if (next === "ON") await logActivity({ serverId: s.id, action: "bedrock.ready" });
    }
  }
});

// ── 새 마크 서버 자동 세팅: Bedrock · 지도 · 음성 채팅 · spark · 한국어 ──
every("mcAuto", 60_000, async () => {
  const list = await db.select().from(t.servers).where(and(eq(t.servers.status, "ACTIVE"), sql`${t.servers.features}->'auto'->>'state' in ('PENDING','INSTALLED')`));
  for (const s of list) await mcAutoStep(s).catch((e) => systemLog("warn", "mcAuto", String(e), { serverId: s.id }));
});

// ── 추천 플러그인 마무리: 서버가 켜지면 한국어 · 권한을 맞춘다 ──
every("mcTune", 60_000, async () => {
  const list = await db.select().from(t.servers).where(and(eq(t.servers.status, "ACTIVE"), sql`jsonb_array_length(coalesce(${t.servers.features}->'tune'->'slugs', '[]'::jsonb)) > 0`));
  for (const s of list) await tuneStep(s).catch((e) => systemLog("warn", "mcTune", String(e), { serverId: s.id }));
});

// ── 실시간 지도(BlueMap) 마무리: 첫 실행으로 설정 파일이 생기면 포트 · 다운로드 동의를 넣는다 ──
every("map", 60_000, async () => {
  const list = await db.select().from(t.servers).where(and(eq(t.servers.status, "ACTIVE"), sql`${t.servers.features}->'map'->>'state' = 'INSTALLED'`, sql`coalesce(${t.servers.features}->'auto'->>'state', 'DONE') = 'DONE'`));
  for (const s of list) await mapStep(s).catch((e) => systemLog("warn", "map", String(e), { serverId: s.id }));
});

// ── Audefend: 모든 서비스에 보호 정책 · 포트 맞추기 · 게이트웨이 장애 시 옮기기 ──
every("shield", 5 * 60_000, async () => {
  const servers = await db.select().from(t.servers).where(eq(t.servers.status, "ACTIVE"));
  for (const s of servers) {
    const p = await ensurePolicy(s).catch(() => null);
    if (p && p.mode !== "AGENT") await syncPorts(s).catch(() => undefined);
  }
  // 정리
  await endAutoAttacks();
  await db.delete(t.shieldIpRules).where(lt(t.shieldIpRules.expiresAt, new Date()));
  await db.delete(t.shieldEvents).where(lt(t.shieldEvents.createdAt, new Date(Date.now() - 30 * DAY)));
});
every("shieldTunnel", 10 * 60_000, async () => {
  if (process.env.CF_API_TOKEN && process.env.CF_ACCOUNT_ID && process.env.CF_TUNNEL_ID) await syncTunnel();
  // 예전 주소(집 IP 를 가리키는 A 레코드)를 엣지 · 터널로 옮기고, 웹 자동 차단을 Cloudflare 에도 건다
  await migrateSubdomains().catch((e) => systemLog("warn", "shield", String(e)));
  await syncCloudflareBans().catch((e) => systemLog("warn", "shield", String(e)));
});
// 엣지 DNS: 살아 있는 게이트웨이만 (게이트웨이가 죽으면 1~2분 안에 빠짐, TTL 60초)
// 포트포워딩으로 직접 받을 때: IP 가 바뀌면 DNS 도 따라간다
every("webDns", 2 * 60_000, async () => { await syncWebDns(); });
every("shieldEdge", 60_000, async () => { await syncEdgeDns(); });
// 마크 PROXY protocol: 꺼져 있는 서버만 게이트웨이 유무에 맞춰 바꾼다 (켜진 서버는 다음 켜기 때 power 가 맞춤)
every("shieldProxy", 5 * 60_000, async () => {
  const want = await gatewaysActive();
  const list = await db.select().from(t.servers).where(and(eq(t.servers.status, "ACTIVE"), eq(t.servers.category, "MINECRAFT"), eq(t.servers.backend, "PTERODACTYL")));
  for (const s of list) {
    if ((s.features?.proxyProtocol === true) === want || !(await proxyCapable(s))) continue;
    const state = await ops.resources(s).then((r) => r.state).catch(() => null);
    if (state === "offline") await setProxyProtocol(s, want).catch(() => undefined);
  }
});

// ── 작업 큐 ──
every("plugin-jobs", 20_000, async () => {
  const job = await db.query.pluginBuildJobs.findFirst({ where: eq(t.pluginBuildJobs.status, "QUEUED"), orderBy: t.pluginBuildJobs.createdAt });
  if (job) await processPluginJob(job.id);
});

every("deploy-recovery", 60_000, async () => {
  // 웹 프로세스가 재시작되어 멈춘 배포 처리
  const stale = await db.select().from(t.deployments).where(and(eq(t.deployments.status, "QUEUED"), lt(t.deployments.createdAt, new Date(Date.now() - 60_000)))).orderBy(desc(t.deployments.createdAt)).limit(5);
  for (const d of stale) await runDeployment(d.id);
  await db.update(t.deployments).set({ status: "FAILED", log: sql`${t.deployments.log} || '[worker] 30분 동안 끝나지 않아 실패 처리\n'` }).where(and(eq(t.deployments.status, "RUNNING"), lt(t.deployments.startedAt, new Date(Date.now() - 30 * 60_000))));
});

// ── 저장소 요금 ──
every("storage.bill", 3600_000, async () => { await (await import("@aude/core/s3/billing")).billStorage(); });
// ── 손님 서버 자동 백업: 5분마다, 정한 시각이 지난 서버를 15개씩 ──
every("server.autoBackup", 5 * 60_000, async () => { await (await import("@aude/core/autoBackup")).runAutoBackups(); });
// ── 다른 곳에 백업 (Storage Box): 1분마다 누른 것 · 정한 시각을 본다 ──
every("offsite.backup", 60_000, async () => { const o = await import("@aude/core/offsite"); await o.sweepStuckBackups(); await o.runDueBackup(); });
every("broadcast.send", 30_000, async () => { await (await import("@aude/core/broadcast")).runBroadcasts(); });

// ── 정리 ──
every("cleanup", 6 * 3600_000, async () => {
  await db.delete(t.resourceSamples).where(lt(t.resourceSamples.createdAt, new Date(Date.now() - 8 * DAY)));
  await db.delete(t.uptimeChecks).where(lt(t.uptimeChecks.createdAt, new Date(Date.now() - 95 * DAY)));
  await db.delete(t.sessions).where(lt(t.sessions.expiresAt, new Date()));
  await db.delete(t.rateLimitBuckets).where(lt(t.rateLimitBuckets.resetAt, new Date()));
  await db.delete(t.sshLoginCodes).where(lt(t.sshLoginCodes.expiresAt, new Date(Date.now() - DAY)));
  await db.delete(t.systemLogs).where(lt(t.systemLogs.createdAt, new Date(Date.now() - 60 * DAY)));
  await (await import("@aude/core/identity")).cleanIdentity();
  await (await import("@aude/core/s3/store")).cleanStorage();
  await (await import("@aude/core/mailbox")).cleanMail();
  await db.delete(t.discordRewardKeys).where(lt(t.discordRewardKeys.createdAt, new Date(Date.now() - 40 * DAY)));
});

console.log("[worker] Audest 워커 시작");
process.on("unhandledRejection", (e) => console.error("[worker] unhandled", e));

// ── 예약 재시작 · 끄기 1분 전 디스코드 알림 ──
// 예약 작업은 게임 패널이 실행해서, "1분 전 알림"(첫 작업이 say 1분 뒤…)이 켜진 예약만 여기서 디스코드로 알린다
const warnedSchedules = new Set<string>();
every("schedule-warning", 30_000, async () => {
  const { pteroClient } = await import("@aude/core/pterodactyl");
  const { dispatchServerWebhooks } = await import("@aude/core/activity");
  const hooks = await db.select({ serverId: t.serverWebhooks.serverId, events: t.serverWebhooks.events }).from(t.serverWebhooks);
  const ids = [...new Set(hooks.filter((h) => h.events.includes("*") || h.events.includes("power.warning")).map((h) => h.serverId))];
  if (!ids.length) return;
  const list = await db.select().from(t.servers).where(and(inArray(t.servers.id, ids), eq(t.servers.status, "ACTIVE"), eq(t.servers.backend, "PTERODACTYL")));
  const now = Date.now();
  for (const s of list) {
    if (!s.pteroIdentifier) continue;
    const schedules = await pteroClient.listSchedules(s.pteroIdentifier).catch(() => []);
    for (const sc of schedules) {
      if (!sc.is_active || !sc.next_run_at) continue;
      const at = new Date(sc.next_run_at).getTime();
      if (at <= now || at > now + 40_000) continue; // 곧 시작하는 것만 (시작 후 1분 뒤에 재시작 · 끄기)
      const tasks = (sc.relationships?.tasks?.data ?? []).map((x) => x.attributes).sort((a, b) => a.sequence_id - b.sequence_id);
      const power = tasks.find((x) => x.action === "power" && (x.payload === "restart" || x.payload === "stop"));
      if (!power || !(tasks[0]?.action === "command" && tasks[0].payload.startsWith("say 1분 뒤"))) continue;
      const key = `${s.id}:${sc.id}:${sc.next_run_at}`;
      if (warnedSchedules.has(key)) continue;
      warnedSchedules.add(key);
      await dispatchServerWebhooks(s.id, "power.warning", { action: power.payload, inSeconds: 60, scheduled: true }).catch(() => undefined);
    }
  }
  if (warnedSchedules.size > 5000) warnedSchedules.clear();
});
