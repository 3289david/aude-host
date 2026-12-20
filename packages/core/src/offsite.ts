// 우리 백업을 다른 곳(Hetzner Storage Box)에 둔다. 서버 디스크가 고장 나도 되살릴 수 있게.
//  - DB: 매일 pg_dump 해서 올리고, KEEP_DAYS 지난 것은 지운다.
//  - 파일: S3 저장소 · 메일 · 플러그인 · DKIM 키 폴더를 rsync 로 맞춘다 (바뀐 것만 보낸다). 지난 모습은 Storage Box 스냅샷이 맡는다.
// Storage Box 는 SSH(포트 23)로 rsync 와 몇 가지 명령(ls · mkdir · rm)만 된다. 키 로그인만 쓴다.
// 워커가 1분마다 runDueBackup() 을 부른다: 관리자가 누른 것(QUEUED)이 있거나, 정한 시각이 지났는데 오늘 백업이 없으면 돈다.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { db, t, eq, desc, and, gte, lt, inArray } from "@aude/db";
import type { BackupStep } from "@aude/db/schema";

const conf = () => ({
  host: process.env.STORAGEBOX_HOST ?? "", user: process.env.STORAGEBOX_USER ?? "", port: process.env.STORAGEBOX_PORT ?? "23",
  key: process.env.STORAGEBOX_KEY ?? "/etc/aude/storagebox_key", dir: (process.env.STORAGEBOX_DIR ?? "audest").replace(/^\/+|\/+$/g, ""),
  keepDays: Number(process.env.BACKUP_KEEP_DAYS ?? 14), hour: Number(process.env.BACKUP_HOUR ?? 4),
  /** 맞출 폴더들 (이름=경로). 없으면 기본 세 곳 */
  folders: (process.env.BACKUP_FOLDERS ?? "storage=/var/lib/aude/storage,plugins=/var/lib/aude/plugins,dkim=/var/lib/aude/dkim").split(",").map((x) => x.split("=")).filter((x) => x.length === 2) as [string, string][],
});
export const offsiteReady = () => { const c = conf(); return !!(c.host && c.user && existsSync(c.key)); };

/** 명령을 돌리고 stdout 을 돌려준다. 실패하면 stderr 끝부분을 담아 던진다 */
function sh(cmd: string, args: string[], timeoutMs = 6 * 3600_000): Promise<string> {
  return new Promise((ok, no) => {
    const p = spawn(cmd, args, { stdio: ["ignore", "pipe", "pipe"] }); let out = "", err = "";
    const timer = setTimeout(() => p.kill("SIGKILL"), timeoutMs);
    p.stdout.on("data", (d) => { out += d; if (out.length > 1_000_000) out = out.slice(-500_000); });
    p.stderr.on("data", (d) => { err += d; if (err.length > 20_000) err = err.slice(-10_000); });
    p.on("error", (e) => { clearTimeout(timer); no(e); });
    p.on("close", (code) => { clearTimeout(timer); code === 0 ? ok(out) : no(new Error(`${cmd} 실패 (${code}): ${err.trim().split("\n").slice(-3).join(" ")}`)); });
  });
}
const sshOpts = () => { const c = conf(); return ["-p", c.port, "-i", c.key, "-o", "BatchMode=yes", "-o", "StrictHostKeyChecking=accept-new", "-o", `UserKnownHostsFile=${path.join(path.dirname(c.key), "storagebox_known_hosts")}`, "-o", "ConnectTimeout=20"]; };
const remote = (p: string) => { const c = conf(); return `${c.user}@${c.host}:${c.dir}/${p}`; };
const boxCmd = (command: string) => { const c = conf(); return sh("ssh", [...sshOpts(), `${c.user}@${c.host}`, command], 120_000); };
const rsync = (src: string, dest: string, extra: string[] = []) => sh("rsync", ["-a", "--partial", "--stats", "-e", `ssh ${sshOpts().join(" ")}`, ...extra, src, remote(dest)]);
const sentBytes = (stats: string) => Number(/Total transferred file size: ([\d,.]+)/.exec(stats)?.[1]?.replace(/[,.]/g, "") ?? 0);

async function step(steps: BackupStep[], name: string, fn: () => Promise<{ bytes?: number; detail?: string } | void>) {
  const at = Date.now();
  try { const r = (await fn()) ?? {}; steps.push({ name, ok: true, ms: Date.now() - at, ...r }); }
  catch (e) { steps.push({ name, ok: false, ms: Date.now() - at, detail: e instanceof Error ? e.message.slice(0, 500) : String(e) }); }
}

/** DB 덤프를 올리고 오래된 것을 지운다 */
async function backupDb(): Promise<{ bytes: number; detail: string }> {
  const c = conf(), url = process.env.DATABASE_URL; if (!url) throw new Error("DATABASE_URL 이 없어요.");
  const dir = await mkdtemp(path.join(tmpdir(), "aude-db-")), stamp = new Date().toISOString().replace(/[-:]/g, "").slice(0, 13).replace("T", "-"), file = path.join(dir, `aude-${stamp}.dump`);
  try {
    await sh("pg_dump", ["--format=custom", "--no-owner", "--compress=6", "-f", file, url], 3 * 3600_000);
    const size = (await stat(file)).size; if (size < 10_000) throw new Error(`덤프가 너무 작아요 (${size}B).`);
    await boxCmd(`mkdir -p ${c.dir}/db`);
    await rsync(file, "db/");
    // 오래된 덤프 지우기 (이름에 날짜가 있다)
    const cut = new Date(Date.now() - c.keepDays * 86_400_000).toISOString().slice(0, 10).replace(/-/g, "");
    const old = (await boxCmd(`ls ${c.dir}/db`)).split(/\s+/).filter((n) => /^aude-\d{8}-\d{4}\.dump$/.test(n) && n.slice(5, 13) < cut);
    for (const n of old) await boxCmd(`rm ${c.dir}/db/${n}`);
    return { bytes: size, detail: `aude-${stamp}.dump${old.length ? ` · 오래된 ${old.length}개 지움` : ""}` };
  } finally { await rm(dir, { recursive: true, force: true }); }
}

/** 한 번 돌린다 (이미 RUNNING 이면 건너뛴다) */
export async function runOffsiteBackup(runId: string) {
  const [run] = await db.update(t.backupRuns).set({ status: "RUNNING", startedAt: new Date() }).where(and(eq(t.backupRuns.id, runId), eq(t.backupRuns.status, "QUEUED"))).returning();
  if (!run) return;
  const steps: BackupStep[] = [];
  try {
    if (!offsiteReady()) throw new Error("Storage Box 설정(STORAGEBOX_HOST · STORAGEBOX_USER · 키 파일)이 없어요.");
    await step(steps, "DB", backupDb);
    for (const [name, dir] of conf().folders) {
      if (!existsSync(dir)) { steps.push({ name, ok: true, ms: 0, detail: "폴더가 없어서 건너뜀" }); continue; }
      await step(steps, name, async () => { await boxCmd(`mkdir -p ${conf().dir}/files/${name}`); const s = await rsync(`${dir.replace(/\/+$/, "")}/`, `files/${name}/`, ["--delete", "--exclude", "tmp/", "--exclude", "*.part"]); return { bytes: sentBytes(s) }; });
    }
  } catch (e) { steps.push({ name: "준비", ok: false, ms: 0, detail: e instanceof Error ? e.message : String(e) }); }
  const bad = steps.filter((s) => !s.ok);
  await db.update(t.backupRuns).set({ status: bad.length ? "FAIL" : "OK", steps, bytes: steps.reduce((n, s) => n + (s.bytes ?? 0), 0), error: bad.map((s) => `${s.name}: ${s.detail}`).join(" / ").slice(0, 2000) || null, finishedAt: new Date() }).where(eq(t.backupRuns.id, runId));
  if (bad.length) await (await import("./discord")).notify("error", "백업 실패", bad.map((s) => `${s.name}: ${s.detail}`).join("\n").slice(0, 1500)).catch(() => undefined);
}

/** 워커가 1분마다: 누른 것이 있으면 바로, 아니면 정한 시각(한국 시간)이 지났고 오늘 것이 없을 때 */
export async function runDueBackup(now = new Date()) {
  const queued = await db.query.backupRuns.findFirst({ where: eq(t.backupRuns.status, "QUEUED"), orderBy: t.backupRuns.createdAt });
  if (queued) return runOffsiteBackup(queued.id);
  if (!offsiteReady()) return;
  const kst = new Date(now.getTime() + 9 * 3600_000); if (kst.getUTCHours() < conf().hour) return;
  const dayStart = new Date(Date.UTC(kst.getUTCFullYear(), kst.getUTCMonth(), kst.getUTCDate()) - 9 * 3600_000);
  if (await db.query.backupRuns.findFirst({ where: and(eq(t.backupRuns.trigger, "auto"), gte(t.backupRuns.createdAt, dayStart)) })) return;
  const [r] = await db.insert(t.backupRuns).values({ trigger: "auto" }).returning();
  await runOffsiteBackup(r!.id);
}

/** 워커가 멈춰서 RUNNING 으로 남은 것은 실패로 (6시간) */
export async function sweepStuckBackups() {
  await db.update(t.backupRuns).set({ status: "FAIL", error: "끝나지 않고 멈췄어요.", finishedAt: new Date() })
    .where(and(eq(t.backupRuns.status, "RUNNING"), lt(t.backupRuns.startedAt, new Date(Date.now() - 6 * 3600_000))));
}

// ───── 관리자 ─────
export async function backupStatus() {
  const c = conf(), runs = await db.select().from(t.backupRuns).orderBy(desc(t.backupRuns.createdAt)).limit(30);
  return { ready: offsiteReady(), target: c.host ? `${c.user}@${c.host}:${c.dir}` : null, hour: c.hour, keepDays: c.keepDays, folders: c.folders.map(([n]) => n), runs };
}
export async function queueBackup(adminId: string) {
  if (await db.query.backupRuns.findFirst({ where: inArray(t.backupRuns.status, ["QUEUED", "RUNNING"]) })) throw new Error("이미 백업하는 중이에요.");
  const [r] = await db.insert(t.backupRuns).values({ trigger: "manual", requestedBy: adminId }).returning(); return r!;
}
