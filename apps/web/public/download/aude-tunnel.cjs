// Aude Link: 내 컴퓨터에서 돌리는 서버를 친구들이 접속할 수 있게 열어 줘요.
// 처음 한 번 대시보드의 키를 붙여 넣으면, 다음부터는 실행만 하면 돼요.
// 공유기 포트 열기는 필요 없어요. 이 창을 닫으면 서버 주소도 닫혀요.
const net = require("node:net");
const dgram = require("node:dgram");
const fs = require("node:fs");
const path = require("node:path");
const readline = require("node:readline");

const VERSION = "1.0.0";
const RELAY = process.env.AUDE_TUNNEL_RELAY || "tunnel.krl.kr:7700";
// 설정 파일은 프로그램 옆에 둔다 (exe 로 만들면 exe 옆)
let isSea = false; try { isSea = require("node:sea").isSea(); } catch { /* 옛 Node */ }
const here = isSea ? path.dirname(process.execPath) : __dirname;
const CONFIG = path.join(here, "aude-tunnel.json");

const c = { dim: (s) => `\x1b[2m${s}\x1b[0m`, ok: (s) => `\x1b[32m${s}\x1b[0m`, bad: (s) => `\x1b[31m${s}\x1b[0m`, accent: (s) => `\x1b[35m${s}\x1b[0m`, bold: (s) => `\x1b[1m${s}\x1b[0m` };
const say = (s = "") => console.log(s);
const time = () => new Date().toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" });

function loadConfig() { try { return JSON.parse(fs.readFileSync(CONFIG, "utf8")); } catch { return {}; } }
function saveConfig(cfg) { try { fs.writeFileSync(CONFIG, JSON.stringify(cfg, null, 2)); } catch { /* 저장 못 해도 이번 실행은 된다 */ } }

async function ask(q) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((ok) => rl.question(q, (a) => { rl.close(); ok(a.trim()); }));
}

async function getToken() {
  const arg = process.argv.slice(2).find((a) => a.startsWith("audt_"));
  if (arg) return arg;
  if (process.env.AUDE_TUNNEL_TOKEN) return process.env.AUDE_TUNNEL_TOKEN;
  const cfg = loadConfig();
  if (cfg.token) return cfg.token;
  say(c.dim("대시보드 › Link 에서 [키 복사] 를 누른 뒤 여기에 붙여 넣으세요."));
  for (;;) {
    const t = await ask(c.bold("키: "));
    if (t.startsWith("audt_")) { saveConfig({ ...cfg, token: t }); return t; }
    say(c.bad("키는 audt_ 로 시작해요. 다시 붙여 넣어 주세요."));
  }
}

const [RELAY_HOST, RELAY_PORT] = (() => { const i = RELAY.lastIndexOf(":"); return [RELAY.slice(0, i), Number(RELAY.slice(i + 1))]; })();
const line = (s, m) => s.write(JSON.stringify(m) + "\n");

let info = null;        // 연결되면 받는 정보 (주소, 내 서버 포트)
let localDownSince = 0; // 내 서버가 꺼져 있다고 알린 시각

function warnLocalDown() {
  if (Date.now() - localDownSince < 30_000) return;
  localDownSince = Date.now();
  say(`${c.dim(time())} ${c.bad("친구가 들어오려 했는데 내 서버가 꺼져 있어요.")} ${c.dim(`(이 컴퓨터의 ${info.localPort} 포트)`)}`);
}

/** 데이터 연결 하나를 연다 */
function dataConn(token, id, onReady) {
  const s = net.connect(RELAY_PORT, RELAY_HOST, () => { line(s, { t: "data", token, id }); onReady(s); });
  s.setNoDelay(true);
  s.on("error", () => s.destroy());
  return s;
}

function openTcp(token, id) {
  const local = net.connect(info.localPort, "127.0.0.1");
  local.setNoDelay(true);
  local.once("error", () => { warnLocalDown(); local.destroy(); });
  local.once("connect", () => {
    dataConn(token, id, (s) => {
      local.pipe(s); s.pipe(local);
      const end = () => { s.destroy(); local.destroy(); };
      s.on("close", end); local.on("close", end); local.on("error", end);
    });
  });
}

function openUdp(token, id) {
  const u = dgram.createSocket("udp4");
  let idle = setTimeout(() => close(), 60_000);
  const close = () => { clearTimeout(idle); try { u.close(); } catch { /* 이미 닫힘 */ } s?.destroy(); };
  let s;
  u.on("error", close);
  u.bind(0, "127.0.0.1", () => {
    s = dataConn(token, id, () => {});
    let buf = Buffer.alloc(0);
    s.on("data", (c) => {
      buf = Buffer.concat([buf, c]);
      while (buf.length >= 2) {
        const n = buf.readUInt16BE(0);
        if (buf.length < 2 + n) break;
        u.send(buf.subarray(2, 2 + n), info.localPort, "127.0.0.1");
        buf = buf.subarray(2 + n);
      }
      clearTimeout(idle); idle = setTimeout(close, 60_000);
    });
    s.on("close", close);
    u.on("message", (m) => { const h = Buffer.alloc(2); h.writeUInt16BE(m.length); s.write(Buffer.concat([h, m])); });
  });
}

// ── 웹 관리창: 서버 폴더(server.properties 가 있는 곳)에서 실행하면 콘솔 · 명령어 · 접속자를 웹에서 본다
function findServerDir() {
  const cfg = loadConfig();
  for (const d of [cfg.serverDir, process.cwd(), here].filter(Boolean)) {
    if (fs.existsSync(path.join(d, "server.properties"))) return d;
  }
  return null;
}
const SERVER_DIR = findServerDir();

function readProps(dir) {
  const out = {};
  try {
    for (const l of fs.readFileSync(path.join(dir, "server.properties"), "utf8").split(/\r?\n/)) {
      const i = l.indexOf("=");
      if (i > 0 && !l.startsWith("#")) out[l.slice(0, i).trim()] = l.slice(i + 1).trim();
    }
  } catch { /* 없음 */ }
  return out;
}

/** RCON 을 켠다 (사용자가 허락했을 때만). 서버를 다시 켜야 적용된다 */
function enableRcon(dir) {
  const file = path.join(dir, "server.properties");
  let txt = fs.readFileSync(file, "utf8");
  const pw = require("node:crypto").randomBytes(12).toString("hex");
  const set = (k, v) => { const re = new RegExp(`^${k.replace(".", "\\.")}=.*$`, "m"); txt = re.test(txt) ? txt.replace(re, `${k}=${v}`) : `${txt.trimEnd()}\n${k}=${v}\n`; };
  set("enable-rcon", "true");
  if (!/^rcon\.port=\d+/m.test(txt)) set("rcon.port", "25575");
  if (!/^rcon\.password=.+$/m.test(txt)) set("rcon.password", pw);
  fs.writeFileSync(file, txt);
}

/** 아주 작은 RCON 클라이언트 */
function rcon(port, password, command) {
  return new Promise((ok, no) => {
    const sock = net.connect(port, "127.0.0.1");
    let buf = Buffer.alloc(0), authed = false, out = "";
    const pkt = (id, type, body) => { const b = Buffer.from(body, "utf8"); const p = Buffer.alloc(14 + b.length); p.writeInt32LE(10 + b.length, 0); p.writeInt32LE(id, 4); p.writeInt32LE(type, 8); b.copy(p, 12); return p; };
    const done = (e, v) => { clearTimeout(timer); sock.destroy(); e ? no(e) : ok(v); };
    const timer = setTimeout(() => done(null, out), 4000);
    sock.on("connect", () => sock.write(pkt(1, 3, password)));
    sock.on("error", () => done(new Error("서버에 명령을 보낼 수 없어요. 서버가 켜져 있는지 확인해 주세요.")));
    sock.on("data", (c) => {
      buf = Buffer.concat([buf, c]);
      while (buf.length >= 4) {
        const len = buf.readInt32LE(0);
        if (buf.length < 4 + len) break;
        const id = buf.readInt32LE(4), body = buf.subarray(12, 4 + len - 2).toString("utf8");
        buf = buf.subarray(4 + len);
        if (!authed) {
          if (id === -1) return done(new Error("RCON 비밀번호가 맞지 않아요."));
          authed = true; sock.write(pkt(2, 2, command));
          setTimeout(() => done(null, out), 400);
        } else out += body;
      }
    });
  });
}

const mgmt = { dir: SERVER_DIR, rcon: null, logPos: -1, players: null, serverUp: false };
function rconInfo() {
  if (!mgmt.dir) return null;
  const p = readProps(mgmt.dir);
  return p["enable-rcon"] === "true" && p["rcon.password"] ? { port: Number(p["rcon.port"] || 25575), password: p["rcon.password"] } : null;
}

/** 새로 생긴 로그 줄 */
function newLogLines() {
  if (!mgmt.dir) return [];
  const f = path.join(mgmt.dir, "logs", "latest.log");
  let st; try { st = fs.statSync(f); } catch { return []; }
  if (mgmt.logPos < 0 || st.size < mgmt.logPos) mgmt.logPos = Math.max(0, st.size - 16 * 1024); // 처음엔 끝부분만
  if (st.size === mgmt.logPos) return [];
  const fd = fs.openSync(f, "r");
  const len = Math.min(st.size - mgmt.logPos, 256 * 1024);
  const b = Buffer.alloc(len); fs.readSync(fd, b, 0, len, mgmt.logPos); fs.closeSync(fd);
  const txt = b.toString("utf8"); const cut = txt.lastIndexOf("\n");
  if (cut < 0) return [];
  mgmt.logPos += Buffer.byteLength(txt.slice(0, cut + 1));
  return txt.slice(0, cut).split(/\r?\n/).filter(Boolean).slice(-300);
}

function portOpen(port) {
  return new Promise((ok) => { const s = net.connect(port, "127.0.0.1"); s.once("connect", () => { s.destroy(); ok(true); }); s.once("error", () => ok(false)); setTimeout(() => { s.destroy(); ok(false); }, 1500); });
}

/** 관리창용: 주기적으로 상태 · 로그를 중계 서버로 */
function startMgmt(s) {
  const tick = async () => {
    if (s.destroyed || !info) return;
    const lines = newLogLines();
    if (lines.length) line(s, { t: "log", lines });
  };
  const status = async () => {
    if (s.destroyed || !info) return;
    mgmt.serverUp = info.udp ? true : await portOpen(info.localPort);
    const r = rconInfo();
    if (r && mgmt.serverUp) {
      try {
        const out = await rcon(r.port, r.password, "list");
        const m = out.match(/:\s*(.*)$/s);
        mgmt.players = m && m[1].trim() ? m[1].split(",").map((x) => x.trim()).filter(Boolean) : [];
      } catch { mgmt.players = null; }
    } else mgmt.players = null;
    line(s, { t: "status", server: mgmt.serverUp, players: mgmt.players, log: !!mgmt.dir, rcon: !!r });
  };
  const a = setInterval(() => void tick(), 1000);
  const b = setInterval(() => void status(), 10_000);
  void status();
  s.once("close", () => { clearInterval(a); clearInterval(b); });
}

async function runCommand(s, id, command) {
  const r = rconInfo();
  if (!r) return line(s, { t: "cmdres", id, error: mgmt.dir ? "RCON 이 꺼져 있어요. Aude Link 를 다시 실행하면 켤지 물어봐요." : "Aude Link 를 서버 폴더에서 실행해야 명령어를 쓸 수 있어요." });
  try { line(s, { t: "cmdres", id, out: await rcon(r.port, r.password, command) }); }
  catch (e) { line(s, { t: "cmdres", id, error: e.message }); }
}

function connect(token, attempt = 0) {
  const s = net.connect(RELAY_PORT, RELAY_HOST, () => line(s, { t: "hello", token, v: VERSION }));
  let ping;
  let buf = "";
  let fatal = false;
  s.setNoDelay(true);
  s.on("data", (chunk) => {
    buf += chunk.toString("utf8");
    let i;
    while ((i = buf.indexOf("\n")) >= 0) {
      const raw = buf.slice(0, i); buf = buf.slice(i + 1);
      let m; try { m = JSON.parse(raw); } catch { continue; }
      if (m.t === "ok") {
        info = m; attempt = 0;
        say();
        say(`${c.ok("●")} ${c.bold("연결됐어요")} ${c.dim(`· ${m.name} · ${m.plan} 플랜`)}`);
        say();
        say(`  친구에게 이 주소를 알려주세요`);
        say(`  ${c.accent(c.bold(m.address))}`);
        say();
        say(c.dim(`  내 서버: 이 컴퓨터의 ${m.localPort} 포트 · 동시 접속 ${m.players ? `${m.players}명` : "무제한"}${m.speedKBps ? "" : " · 속도 제한 없음"}`));
        say(c.dim("  이 창을 닫으면 주소도 닫혀요."));
        say();
        say(mgmt.dir ? c.dim(`  웹 관리창: 켜짐 (${mgmt.dir})`) : c.dim("  웹 관리창: 이 프로그램을 서버 폴더에 넣고 실행하면 웹에서 콘솔을 볼 수 있어요."));
        say();
        ping = setInterval(() => line(s, { t: "ping" }), 20_000);
        startMgmt(s);
      } else if (m.t === "err") {
        fatal = true;
        say(c.bad(`연결할 수 없어요: ${m.msg}`));
        if (/키가 맞지/.test(m.msg)) { const cfg = loadConfig(); delete cfg.token; saveConfig(cfg); say(c.dim("다음에 실행하면 키를 다시 물어볼게요.")); }
      } else if (m.t === "warn") {
        say(`${c.dim(time())} ${m.msg}`);
      } else if (m.t === "cmd") {
        void runCommand(s, m.id, String(m.command || ""));
      } else if (m.t === "open") {
        if (m.udp) openUdp(token, m.id); else openTcp(token, m.id);
      }
    }
  });
  s.on("error", () => { /* close 에서 다시 연결 */ });
  s.on("close", () => {
    clearInterval(ping);
    if (fatal) { void ask(c.dim("Enter 를 누르면 닫혀요.")).then(() => process.exit(1)); return; }
    const wait = Math.min(30, 2 ** Math.min(attempt, 5));
    say(`${c.dim(time())} ${info ? "연결이 끊겼어요." : "중계 서버에 연결하지 못했어요."} ${wait}초 뒤 다시 연결할게요.`);
    setTimeout(() => connect(token, attempt + 1), wait * 1000);
  });
}

(async () => {
  say(c.bold("Aude Link") + c.dim(` v${VERSION}`));
  const token = await getToken();
  // 웹에서 명령어를 쓰려면 RCON 이 필요하다. 꺼져 있으면 한 번 물어본다
  if (mgmt.dir && !rconInfo() && !loadConfig().rconAsked && process.stdin.isTTY) {
    const a = await ask("웹 관리창에서 명령어를 쓰려면 서버 설정을 하나 바꿔야 해요(RCON 켜기). 바꿀까요? [Y/n] ");
    const cfg = loadConfig(); cfg.rconAsked = true; saveConfig(cfg);
    if (!/^n/i.test(a)) { try { enableRcon(mgmt.dir); say(c.ok("바꿨어요. 서버를 한 번 다시 켜면 적용돼요.")); } catch (e) { say(c.bad(`바꾸지 못했어요: ${e.message}`)); } }
  }
  connect(token);
})();
process.on("uncaughtException", (e) => say(c.bad(`문제가 생겼어요: ${e.message}`)));
