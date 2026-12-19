// Local dev runner: embedded Postgres + local SMTP + migrate + Next dev server.
import { spawn } from "node:child_process";
import { existsSync, writeFileSync, mkdirSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { resolve, join } from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { homedir } from "node:os";

const root = resolve(import.meta.dirname, "..");
const PG_PORT = 5433, SMTP_PORT = 2525;
const dbUrl = `postgresql://aude:audedev@localhost:${PG_PORT}/aude`;
const run = (cmd, env = {}) => new Promise((ok, no) => {
  const p = spawn(cmd, { cwd: root, shell: true, stdio: "inherit", env: { ...process.env, ...env } });
  p.on("exit", (c) => (c === 0 ? ok() : no(new Error(`${cmd} exit ${c}`))));
});

// Postgres binaries and data must live on an ASCII-only path (initdb breaks on non-ASCII paths).
const tools = process.env.AUDE_DEV_DIR || join(process.env.LOCALAPPDATA || homedir(), "aude-dev");
const req = createRequire(join(tools, "package.json"));
const { default: EmbeddedPostgres } = await import(pathToFileURL(join(tools, "node_modules/embedded-postgres/dist/index.js")).href);
const dir = join(tools, "pgdata");
const pg = new EmbeddedPostgres({ databaseDir: dir, user: "aude", password: "audedev", port: PG_PORT, persistent: true, initdbFlags: ["--encoding=UTF8", "--locale=C"] });
if (!existsSync(resolve(dir, "PG_VERSION"))) await pg.initialise();
await pg.start();
try { await pg.createDatabase("aude"); } catch { /* already exists */ }
console.log("[dev] postgres up on", PG_PORT);

const { SMTPServer } = req("smtp-server");
const { simpleParser } = req("mailparser");
new SMTPServer({
  authOptional: true, disabledCommands: ["STARTTLS"],
  onAuth: (_a, _s, cb) => cb(null, { user: "dev" }),
  onData(stream, _s, cb) {
    simpleParser(stream).then((m) => { console.log(`\n[mail] to=${m.to?.text} subject=${m.subject}\n${m.text}\n`); cb(); }).catch(cb);
  },
}).listen(SMTP_PORT, "127.0.0.1");
console.log("[dev] smtp up on", SMTP_PORT, "(mails print here)");

const envFile = resolve(root, "apps/web/.env.local");
if (!existsSync(envFile)) {
  const sites = resolve(root, ".sites"); mkdirSync(sites, { recursive: true });
  writeFileSync(envFile, [
    `DATABASE_URL=${dbUrl}`, "APP_URL=http://localhost:3000", "MARKETING_URL=http://localhost:3001",
    "ACCOUNTS_URL=http://localhost:3002", "DOMAIN_URL=http://localhost:3003", "BUSINESS_URL=http://localhost:3004", "BUSINESS_DASH_URL=http://localhost:3005", "API_URL=http://localhost:3006", "DOCS_URL=http://localhost:3007", "STATUS_URL=http://localhost:3008", "S3_URL=http://localhost:3011", `STORAGE_DIR=${resolve(root, ".sites/storage")}`,
    `ENCRYPTION_KEY=${randomBytes(32).toString("hex")}`,
    "SUBDOMAIN_BASES=krl.kr,mine.pub", `SITES_DIR=${sites}`, "SITES_CNAME_TARGET=sites.audest.kr",
    "SMTP_HOST=127.0.0.1", `SMTP_PORT=${SMTP_PORT}`, "SMTP_SECURE=false", "SMTP_USER=dev", "SMTP_PASS=dev",
    "MAIL_FROM=Audest <noreply@audest.kr>", "",
  ].join("\n"));
  console.log("[dev] wrote apps/web/.env.local");
}

await run("npm run db:migrate", { DATABASE_URL: dbUrl });
console.log("[dev] open http://localhost:3000 (dash) · http://localhost:3001 (audest.kr)");
const web = spawn("npm run dev:web", { cwd: root, shell: true, stdio: "inherit" });
// 3001: 로그인 없이 보는 쪽 (MARKETING_URL=http://localhost:3001 일 때 나뉜다)
const mk = spawn("node scripts/marketing-port.mjs", { cwd: root, shell: true, stdio: "inherit" });
// 3011: S3 호환 저장소
const s3 = spawn("npx tsx --env-file=../web/.env.local src/s3.ts", { cwd: resolve(root, "apps/worker"), shell: true, stdio: "inherit" });
// 2222: SSH 게이트웨이 (ssh -p 2222 코드@localhost)
const sshd = spawn("npx tsx --env-file=../web/.env.local src/index.ts", { cwd: resolve(root, "apps/ssh-gateway"), shell: true, stdio: "inherit", env: { ...process.env, SSH_GATEWAY_LISTEN_PORT: "2222", SSH_HOST_KEY_PATH: join(tools, "ssh_host_key") } });
const stop = async () => { web.kill(); mk.kill(); s3.kill(); sshd.kill(); await pg.stop(); process.exit(0); };
process.on("SIGINT", stop); process.on("SIGTERM", stop);
web.on("exit", stop);
