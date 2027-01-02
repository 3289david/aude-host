// 손님 서버 자동 백업: 모든 서버를 매일 한 번 백업한다 (기본 켜짐, 게임 서버 · VPS 모두).
// 자동 백업은 이름이 "자동 " 으로 시작한다. 정한 개수(autoBackupKeep)를 넘으면 오래된 자동 백업부터 지운다.
// 손님이 직접 만든 백업과 잠근 백업은 지우지 않는다. 칸이 모자라면 그날은 건너뛰고 이유를 남긴다.
import { db, t, eq, and, or, isNull, lt } from "@aude/db";
import { ops, effectiveLimits, type ServerRow } from "./serverOps";

export const AUTO_PREFIX = "자동 ";
export const isAutoBackup = (name: string) => name.startsWith(AUTO_PREFIX);
const KST = 9 * 3600_000;
/** 시각을 정하지 않았으면 서버마다 새벽 3~6시 중 하나 (한꺼번에 몰리지 않게) */
export function autoBackupHour(s: { id: string; autoBackupHour: number | null }) {
  if (s.autoBackupHour !== null) return s.autoBackupHour;
  let h = 0; for (const c of s.id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return 3 + (h % 4);
}
const label = (now: Date) => { const k = new Date(now.getTime() + KST); return `${AUTO_PREFIX}${k.toISOString().slice(0, 16).replace("T", " ")}`; };

/** 서버 하나를 지금 자동 백업한다 */
export async function autoBackupOne(s: ServerRow, now = new Date()) {
  try {
    const limit = (await effectiveLimits(s)).plan.backups;
    const keep = Math.max(1, Math.min(s.autoBackupKeep, limit));
    const list = await ops.backups.list(s);
    // 아직 만드는 중인 백업이 있으면 다음에 한다
    if (list.some((b) => !b.completed)) return { skipped: "busy" as const };
    const autos = list.filter((b) => isAutoBackup(b.name) && !b.locked).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    // 칸이 꽉 찼을 때만 먼저 하나 비운다. 아니면 새 백업을 만든 뒤에 지운다 (만들다 실패해도 예전 백업이 남게)
    let total = list.length;
    while (total >= limit && autos.length) { await ops.backups.remove(s, autos.shift()!.id); total--; }
    if (total >= limit) throw new Error("백업 칸이 가득 차서 자동 백업을 못 했어요. 직접 만든 백업이나 잠근 백업을 하나 지워 주세요.");
    await ops.backups.create(s, label(now));
    for (let extra = autos.length + 1 - keep; extra > 0 && autos.length; extra--) await ops.backups.remove(s, autos.shift()!.id);
    await db.update(t.servers).set({ autoBackupAt: now, autoBackupError: null }).where(eq(t.servers.id, s.id));
    // 실패했다가 다시 된 때만 알린다 (매일 성공 알림은 시끄러워서)
    if (s.autoBackupError) void import("./discord").then((m) => m.dmUser(s.ownerId, { title: `${s.name} 자동 백업이 다시 됐어요`, body: "오늘 자동 백업을 잘 만들었어요.", link: `/servers/${s.id}?tab=backups`, linkLabel: "백업 보기", tone: "ok", kind: "server" })).catch(() => undefined);
    return { ok: true as const };
  } catch (e) {
    const msg = e instanceof Error ? e.message.slice(0, 300) : String(e);
    // 실패해도 오늘은 다시 두드리지 않는다
    await db.update(t.servers).set({ autoBackupAt: now, autoBackupError: msg }).where(eq(t.servers.id, s.id));
    void import("./discord").then((m) => m.dmUser(s.ownerId, { title: `${s.name} 자동 백업을 못 했어요`, body: msg, link: `/servers/${s.id}?tab=backups`, linkLabel: "백업 보기", tone: "bad", kind: "server" })).catch(() => undefined);
    return { error: msg };
  }
}

/** 워커가 5분마다: 정한 시각이 지났고 오늘 아직 안 한 서버를 몇 개씩 */
export async function runAutoBackups(now = new Date(), max = 15) {
  const k = new Date(now.getTime() + KST), hour = k.getUTCHours();
  const dayStart = new Date(Date.UTC(k.getUTCFullYear(), k.getUTCMonth(), k.getUTCDate()) - KST);
  const rows = await db.select().from(t.servers).where(and(eq(t.servers.status, "ACTIVE"), eq(t.servers.autoBackup, true), or(isNull(t.servers.autoBackupAt), lt(t.servers.autoBackupAt, dayStart))));
  const due = rows.filter((s) => autoBackupHour(s) <= hour).slice(0, max);
  let ok = 0, fail = 0;
  for (const s of due) { const r = await autoBackupOne(s as ServerRow, now); if ("ok" in r) ok++; else if ("error" in r) fail++; }
  return { due: due.length, ok, fail };
}

export async function setAutoBackup(s: ServerRow, p: { on?: boolean; hour?: number | null; keep?: number }) {
  const limit = (await effectiveLimits(s)).plan.backups;
  await db.update(t.servers).set({
    ...(p.on !== undefined ? { autoBackup: p.on } : {}),
    ...(p.hour !== undefined ? { autoBackupHour: p.hour === null ? null : Math.max(0, Math.min(23, Math.round(p.hour))) } : {}),
    ...(p.keep !== undefined ? { autoBackupKeep: Math.max(1, Math.min(limit, Math.round(p.keep))) } : {}),
  }).where(eq(t.servers.id, s.id));
}
export async function autoBackupInfo(s: ServerRow) {
  const limit = (await effectiveLimits(s)).plan.backups;
  return { on: s.autoBackup, hour: autoBackupHour(s), keep: Math.min(s.autoBackupKeep, limit), limit, lastAt: s.autoBackupAt, error: s.autoBackupError };
}
