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
        ping = setInterval(() => line(s, { t: "ping" }), 20_000);
      } else if (m.t === "err") {
        fatal = true;
        say(c.bad(`연결할 수 없어요: ${m.msg}`));
        if (/키가 맞지/.test(m.msg)) { const cfg = loadConfig(); delete cfg.token; saveConfig(cfg); say(c.dim("다음에 실행하면 키를 다시 물어볼게요.")); }
      } else if (m.t === "warn") {
        say(`${c.dim(time())} ${m.msg}`);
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
  connect(await getToken());
})();
process.on("uncaughtException", (e) => say(c.bad(`문제가 생겼어요: ${e.message}`)));
