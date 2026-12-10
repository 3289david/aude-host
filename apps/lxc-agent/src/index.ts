// Audest Hosting LXC 노드 에이전트
import http from "node:http";
import { createHmac, timingSafeEqual, randomBytes } from "node:crypto";
import { mkdir, stat, unlink, rename as fsRename } from "node:fs/promises";
import { createReadStream } from "node:fs";
import path from "node:path";
import { WebSocketServer, type WebSocket } from "ws";
import Busboy from "busboy";
import { ok, run, query, imageRef, exec, execOk, spawnRaw } from "./incus";

const SECRET = process.env.AGENT_SECRET ?? "";
const PORT = Number(process.env.AGENT_PORT ?? 8443);
const BACKUP_DIR = process.env.BACKUP_DIR ?? "/var/lib/aude/backups";
const ALLOWED_ORIGIN = process.env.ALLOWED_ORIGIN ?? "*";
const NAME_RE = /^aude-[a-z0-9]{1,40}$/;
if (SECRET.length < 32) { console.error("AGENT_SECRET(32자 이상)을 설정하세요."); process.exit(1); }

class HttpErr extends Error { constructor(public status: number, msg: string) { super(msg); } }
const hmac = (s: string) => createHmac("sha256", SECRET).update(s).digest("hex");
const eq = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };

function verifyHeaderSig(req: http.IncomingMessage, rawBody: string) {
  const ts = String(req.headers["x-aude-ts"] ?? ""), sig = String(req.headers["x-aude-sig"] ?? "");
  if (!ts || Math.abs(Date.now() / 1000 - Number(ts)) > 60) throw new HttpErr(401, "stale request");
  if (!eq(sig, hmac(`${ts}.${req.method}.${req.url}.${rawBody}`))) throw new HttpErr(401, "bad signature");
}

/** 브라우저용 서명 URL: sig = HMAC(exp + "." + path(서명 파라미터 제외)) */
function verifyUrlSig(url: string) {
  const m = /[?&]exp=(\d+)&sig=([a-f0-9]{64})$/.exec(url);
  if (!m) throw new HttpErr(401, "unsigned");
  const base = url.slice(0, m.index);
  if (Number(m[1]) < Date.now() / 1000) throw new HttpErr(401, "expired");
  if (!eq(m[2]!, hmac(`${m[1]}.${base}`))) throw new HttpErr(401, "bad signature");
}

function cname(n: string) { if (!NAME_RE.test(n)) throw new HttpErr(400, "invalid container name"); return n; }
function cpath(p: string | null | undefined): string {
  const n = path.posix.normalize("/" + (p ?? "/"));
  if (n.includes("\0")) throw new HttpErr(400, "invalid path");
  return n;
}
const readBody = (req: http.IncomingMessage, limit = 20 * 1024 * 1024) => new Promise<Buffer>((res, rej) => {
  const chunks: Buffer[] = []; let n = 0;
  req.on("data", (c: Buffer) => { n += c.length; if (n > limit) { rej(new HttpErr(413, "too large")); req.destroy(); } else chunks.push(c); });
  req.on("end", () => res(Buffer.concat(chunks))); req.on("error", rej);
});
const json = (res: http.ServerResponse, status: number, data: unknown) => { res.writeHead(status, { "Content-Type": "application/json", "Access-Control-Allow-Origin": ALLOWED_ORIGIN }); res.end(JSON.stringify(data)); };

// ── CPU% (cgroup 사용량 차분) ──
const cpuPrev = new Map<string, { ns: number; at: number }>();
type State = { status: string; cpu: { usage: number }; memory: { usage: number }; disk: Record<string, { usage: number }>; network: Record<string, { addresses: { family: string; address: string; scope: string }[]; counters: { bytes_received: number; bytes_sent: number } }> | null };

async function stats(name: string) {
  const st = await query<State>(`/1.0/instances/${name}/state`);
  const cfg = await query<{ config: Record<string, string> }>(`/1.0/instances/${name}`);
  const now = Date.now();
  const prev = cpuPrev.get(name);
  cpuPrev.set(name, { ns: st.cpu.usage, at: now });
  const cpuPercent = prev && now > prev.at ? Math.max(0, ((st.cpu.usage - prev.ns) / 1e6 / (now - prev.at)) * 100) : 0;
  const net = Object.entries(st.network ?? {}).filter(([k]) => k !== "lo");
  const ipv4 = net.flatMap(([, v]) => v.addresses.filter((a) => a.family === "inet" && a.scope === "global").map((a) => a.address));
  return {
    state: st.status.toUpperCase(), cpuPercent,
    memoryBytes: st.memory.usage, memoryLimitBytes: parseSize(cfg.config["limits.memory"]),
    diskBytes: st.disk?.root?.usage ?? 0,
    netRxBytes: net.reduce((s, [, v]) => s + v.counters.bytes_received, 0), netTxBytes: net.reduce((s, [, v]) => s + v.counters.bytes_sent, 0),
    ipv4,
  };
}
function parseSize(s?: string) { if (!s) return 0; const m = /^(\d+)\s*(MiB|MB|GiB|GB)?$/i.exec(s); if (!m) return 0; const n = Number(m[1]); return /g/i.test(m[2] ?? "") ? n * 1024 ** 3 : n * 1024 ** 2; }

async function applyLimits(name: string, l: { memoryMb: number; cpuPercent: number; diskMb: number }) {
  await ok(["config", "set", name, "limits.memory", `${l.memoryMb}MiB`, "limits.cpu.allowance", `${Math.max(1, l.cpuPercent)}%`]);
  await ok(["config", "device", "set", name, "root", "size", `${l.diskMb}MiB`]).catch(() => ok(["config", "device", "override", name, "root", `size=${l.diskMb}MiB`]));
}

// ── 파일 ──
async function listFiles(name: string, dir: string) {
  const out = await execOk(name, ["find", dir, "-maxdepth", "1", "-mindepth", "1", "-printf", "%f\\t%y\\t%s\\t%T@\\t%m\\n"]);
  return out.split("\n").filter(Boolean).map((l) => {
    const [n, y, s, tm, mode] = l.split("\t");
    const iso = new Date(Number(tm) * 1000).toISOString();
    return { name: n!, is_file: y !== "d", is_symlink: y === "l", size: Number(s), modified_at: iso, created_at: iso, mode: mode!, mimetype: y === "d" ? "inode/directory" : "application/octet-stream" };
  });
}

async function backupPath(name: string, id: string) {
  if (!/^[\w-]{1,80}$/.test(id)) throw new HttpErr(400, "invalid backup id");
  const dir = path.join(BACKUP_DIR, name);
  await mkdir(dir, { recursive: true });
  return path.join(dir, `${id}.tar.gz`);
}

async function handle(req: http.IncomingMessage, res: http.ServerResponse) {
  const url = new URL(req.url ?? "/", "http://agent");
  const parts = url.pathname.split("/").filter(Boolean).map(decodeURIComponent);
  if (req.method === "OPTIONS") { res.writeHead(204, { "Access-Control-Allow-Origin": ALLOWED_ORIGIN, "Access-Control-Allow-Methods": "GET,POST", "Access-Control-Allow-Headers": "*" }); return res.end(); }
  if (url.pathname === "/health") return json(res, 200, { ok: true, bin: (await run(["version"]).catch(() => null))?.stdout.toString().trim() });

  // 브라우저 직접 접근 (서명 URL)
  if (parts[0] === "containers" && parts[1] && ((parts[2] === "files" && (parts[3] === "download" || parts[3] === "upload")) || (parts[2] === "backups" && parts[4] === "download"))) {
    verifyUrlSig(req.url!);
    const name = cname(parts[1]);
    if (parts[3] === "download") {
      const file = cpath(url.searchParams.get("file"));
      res.writeHead(200, { "Content-Type": "application/octet-stream", "Content-Disposition": `attachment; filename="${encodeURIComponent(path.posix.basename(file))}"` });
      const p = spawnRaw(["file", "pull", `${name}${file}`, "-"]);
      p.stdout.pipe(res);
      return;
    }
    if (parts[3] === "upload") {
      const dir = cpath(url.searchParams.get("dir"));
      const bb = Busboy({ headers: req.headers, limits: { fileSize: 2 * 1024 ** 3 } });
      const jobs: Promise<unknown>[] = [];
      bb.on("file", (_f, stream, info) => {
        const target: string = path.posix.join(dir, path.posix.basename(info.filename ?? "upload.bin"));
        const p = spawnRaw(["file", "push", "-", `${name}${target}`]);
        stream.pipe(p.stdin);
        jobs.push(new Promise((r, j) => p.on("close", (c) => (c === 0 ? r(null) : j(new Error(`push ${c}`))))));
      });
      bb.on("close", async () => { try { await Promise.all(jobs); json(res, 200, { ok: true }); } catch (e) { json(res, 500, { error: String(e) }); } });
      req.pipe(bb);
      return;
    }
    const file = await backupPath(name, parts[3]!);
    const st = await stat(file).catch(() => null);
    if (!st) throw new HttpErr(404, "backup not found");
    res.writeHead(200, { "Content-Type": "application/gzip", "Content-Length": st.size, "Content-Disposition": `attachment; filename="${parts[3]}.tar.gz"` });
    createReadStream(file).pipe(res);
    return;
  }

  const raw = await readBody(req);
  const isRaw = req.headers["content-type"] === "application/octet-stream";
  verifyHeaderSig(req, isRaw ? "" : raw.toString("utf8"));
  const body = !isRaw && raw.length ? (JSON.parse(raw.toString("utf8")) as Record<string, unknown>) : {};

  if (parts[0] !== "containers") throw new HttpErr(404, "not found");
  if (parts.length === 1 && req.method === "POST") {
    const name = cname(String(body.name));
    const lim = { memoryMb: Number(body.memoryMb), cpuPercent: Number(body.cpuPercent), diskMb: Number(body.diskMb) };
    await ok(["init", imageRef(String(body.image)), name, "-c", `limits.memory=${lim.memoryMb}MiB`, "-c", `limits.cpu.allowance=${Math.max(1, lim.cpuPercent)}%`, "-c", "security.nesting=true", "-d", `root,size=${lim.diskMb}MiB`], { timeoutMs: 600_000 });
    if (body.ip) await ok(["config", "device", "override", name, "eth0", `ipv4.address=${String(body.ip)}`]);
    // 포트 포워딩: 호스트 start~end → 컨테이너 같은 포트 (TCP · UDP)
    const ports = body.ports as { start?: number; count?: number } | undefined;
    if (ports?.start && ports.count) {
      const a = Math.floor(Number(ports.start)), b = a + Math.floor(Number(ports.count)) - 1;
      if (a < 1024 || b > 65535 || b < a) throw new HttpErr(400, "bad port range");
      for (const proto of ["tcp", "udp"]) {
        await ok(["config", "device", "add", name, `fwd-${proto}`, "proxy", `listen=${proto}:0.0.0.0:${a}-${b}`, `connect=${proto}:127.0.0.1:${a}-${b}`]);
      }
    }
    await ok(["start", name]);
    let ipv4: string | null = null;
    for (let i = 0; i < 20 && !ipv4; i++) { await new Promise((r) => setTimeout(r, 1500)); ipv4 = (await stats(name).catch(() => null))?.ipv4[0] ?? null; }
    return json(res, 200, { ok: true, ipv4 });
  }
  const name = cname(parts[1] ?? "");
  const sub = parts[2];

  if (!sub && req.method === "DELETE") { await ok(["delete", name, "--force"]); return json(res, 200, { ok: true }); }
  if (sub === "power") {
    const a = String(body.action);
    if (a === "start") await ok(["start", name]);
    else if (a === "stop") await ok(["stop", name, "--timeout", "30"]).catch(() => ok(["stop", name, "--force"]));
    else if (a === "restart") await ok(["restart", name, "--timeout", "30"]).catch(() => ok(["restart", name, "--force"]));
    else if (a === "kill") await ok(["stop", name, "--force"]);
    else throw new HttpErr(400, "bad action");
    return json(res, 200, { ok: true });
  }
  if (sub === "limits" && req.method === "PUT") { await applyLimits(name, body as never); return json(res, 200, { ok: true }); }
  if (sub === "stats") return json(res, 200, await stats(name));
  if (sub === "exec") {
    const r = await exec(name, ["bash", "-lc", String(body.command)], { timeoutMs: Math.min(1800, Number(body.timeoutSec ?? 60)) * 1000, maxBuffer: 2 * 1024 * 1024 });
    return json(res, 200, { code: r.code, stdout: r.stdout.toString("utf8").slice(-200_000), stderr: r.stderr.slice(-50_000) });
  }
  if (sub === "ssh") {
    const user = String(body.user ?? "aude");
    if (!/^[a-z_][a-z0-9_-]{0,30}$/.test(user)) throw new HttpErr(400, "bad user");
    const password = randomBytes(12).toString("base64url");
    await execOk(name, ["bash", "-lc", "command -v sshd >/dev/null || (export DEBIAN_FRONTEND=noninteractive; (apt-get update && apt-get install -y openssh-server) || (apk add --no-cache openssh && ssh-keygen -A) || dnf install -y openssh-server)"], { timeoutMs: 600_000 });
    await exec(name, ["useradd", "-m", "-s", "/bin/bash", "-G", "sudo", user]).catch(() => undefined);
    await exec(name, ["useradd", "-m", "-s", "/bin/bash", user]);
    await execOk(name, ["chpasswd"], { input: `${user}:${password}\n` });
    await execOk(name, ["bash", "-lc", "sed -i 's/^#\\?PasswordAuthentication.*/PasswordAuthentication yes/' /etc/ssh/sshd_config; (systemctl enable --now ssh || systemctl enable --now sshd || rc-update add sshd && rc-service sshd start) 2>/dev/null; true"]);
    return json(res, 200, { user, password, port: 22 });
  }
  if (sub === "reinstall") {
    await ok(["rebuild", imageRef(String(body.image)), name, "--force"], { timeoutMs: 600_000 });
    await ok(["start", name]).catch(() => undefined);
    return json(res, 200, { ok: true });
  }

  if (sub === "files") {
    const action = parts[3];
    if (!action && req.method === "GET") return json(res, 200, await listFiles(name, cpath(url.searchParams.get("dir"))));
    if (action === "content" && req.method === "GET") {
      const r = await run(["file", "pull", `${name}${cpath(url.searchParams.get("file"))}`, "-"], { maxBuffer: 8 * 1024 * 1024 });
      if (r.code !== 0) throw new HttpErr(400, r.stderr.trim());
      return json(res, 200, { content: r.stdout.toString("utf8") });
    }
    if (action === "content" && req.method === "PUT") { await ok(["file", "push", "-", `${name}${cpath(String(body.file))}`], { input: String(body.content) }); return json(res, 200, { ok: true }); }
    if (action === "raw" && req.method === "PUT") { await ok(["file", "push", "-", `${name}${cpath(url.searchParams.get("file"))}`], { input: raw }); return json(res, 200, { ok: true }); }
    const root = cpath(String(body.root ?? "/"));
    const at = (f: string) => cpath(path.posix.join(root, f));
    switch (action) {
      case "mkdir": await execOk(name, ["mkdir", "-p", "--", at(String(body.name))]); break;
      case "rename": await execOk(name, ["mv", "--", at(String(body.from)), at(String(body.to))]); break;
      case "copy": { const src = cpath(String(body.location)); const ext = path.posix.extname(src); await execOk(name, ["cp", "-a", "--", src, `${src.slice(0, src.length - ext.length)} copy${ext}`]); break; }
      case "delete": await execOk(name, ["rm", "-rf", "--", ...(body.files as string[]).map(at)]); break;
      case "compress": {
        const out = `archive-${new Date().toISOString().replace(/[:.]/g, "-")}.tar.gz`;
        await execOk(name, ["tar", "-czf", at(out), "-C", root, "--", ...(body.files as string[]).map((f) => path.posix.normalize(f).replace(/^\/+/, ""))], { timeoutMs: 600_000 });
        return json(res, 200, { name: out });
      }
      case "decompress": {
        const f = at(String(body.file));
        if (/\.zip$/i.test(f)) await execOk(name, ["unzip", "-o", f, "-d", root], { timeoutMs: 600_000 });
        else await execOk(name, ["tar", "-xf", f, "-C", root], { timeoutMs: 600_000 });
        break;
      }
      case "pull": {
        const u = String(body.url);
        if (!/^https:\/\//.test(u)) throw new HttpErr(400, "https only");
        const dir = cpath(String(body.directory));
        await execOk(name, ["bash", "-c", 'cd "$1" && (curl -fsSLOJ "$2" || wget -q --content-disposition "$2")', "pull", dir, u], { timeoutMs: 900_000 });
        break;
      }
      default: throw new HttpErr(404, "unknown file action");
    }
    return json(res, 200, { ok: true });
  }

  if (sub === "backups") {
    const id = parts[3];
    if (!id && req.method === "POST") {
      const file = await backupPath(name, String(body.name));
      await ok(["export", name, file, "--instance-only", "--compression", "gzip"], { timeoutMs: 3_600_000 });
      return json(res, 200, { name: body.name, sizeBytes: (await stat(file)).size });
    }
    if (id && parts[4] === "restore") {
      const file = await backupPath(name, id);
      await stat(file).catch(() => { throw new HttpErr(404, "backup not found"); });
      const old = `${name}-old${Date.now().toString(36)}`.slice(0, 60);
      await ok(["stop", name, "--force"]).catch(() => undefined);
      await ok(["rename", name, old]);
      try {
        await ok(["import", file, name], { timeoutMs: 3_600_000 });
        await ok(["start", name]);
        await ok(["delete", old, "--force"]);
      } catch (e) {
        await ok(["delete", name, "--force"]).catch(() => undefined);
        await ok(["rename", old, name]);
        await ok(["start", name]).catch(() => undefined);
        throw e;
      }
      return json(res, 200, { ok: true });
    }
    if (id && req.method === "DELETE") { await unlink(await backupPath(name, id)).catch(() => undefined); return json(res, 200, { ok: true }); }
  }
  throw new HttpErr(404, "not found");
}

const server = http.createServer((req, res) => {
  handle(req, res).catch((e: unknown) => {
    const status = e instanceof HttpErr ? e.status : 500;
    if (!res.headersSent) json(res, status, { error: e instanceof Error ? e.message : String(e) });
    else res.end();
  });
});

// ── 콘솔 (pty) 웹소켓 ──
const wss = new WebSocketServer({ noServer: true });
server.on("upgrade", async (req, socket, head) => {
  try {
    verifyUrlSig(req.url ?? "");
    const m = /^\/containers\/([^/?]+)\/console/.exec(req.url ?? "");
    if (!m) throw new Error("bad path");
    const name = cname(decodeURIComponent(m[1]!));
    wss.handleUpgrade(req, socket, head, (ws) => void attachPty(ws, name));
  } catch {
    socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
    socket.destroy();
  }
});

async function attachPty(ws: WebSocket, name: string) {
  const pty = await import("node-pty");
  const { BIN } = await import("./incus");
  const term = pty.spawn(BIN, ["exec", name, "-t", "--env", "TERM=xterm-256color", "--", "bash", "-l"], { name: "xterm-256color", cols: 120, rows: 32 });
  term.onData((d) => { if (ws.readyState === ws.OPEN) ws.send(d); });
  term.onExit(() => ws.close());
  ws.on("message", (m) => {
    try {
      const msg = JSON.parse(m.toString()) as { type: string; data?: string; cols?: number; rows?: number };
      if (msg.type === "input" && msg.data) term.write(msg.data);
      else if (msg.type === "resize" && msg.cols && msg.rows) term.resize(Math.min(500, msg.cols), Math.min(200, msg.rows));
    } catch { /* ignore */ }
  });
  ws.on("close", () => term.kill());
}

await mkdir(BACKUP_DIR, { recursive: true });
server.listen(PORT, () => console.log(`[lxc-agent] :${PORT} (${process.env.LXC_BIN ?? "incus"})`));
void fsRename;
