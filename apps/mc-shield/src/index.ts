// mc-shield 실행: 마인크래프트 접속을 받아 걸러낸 뒤 게임 서버로 넘긴다.
//
// 환경변수
//   MC_SHIELD_BIND            0.0.0.0
//   MC_SHIELD_PORT            25565
//   MC_SHIELD_ROUTES          {"play.example.com":"10.0.0.5:25566"}  (DB 없이 쓰거나 고정 경로를 더할 때)
//   MC_SHIELD_USE_DB          true  (DATABASE_URL 의 도메인 목록으로 목적지를 찾음)
//   MC_SHIELD_PROXY_PROTOCOL  false (true 면 게임 서버로 진짜 접속자 IP 를 PROXY v2 로 전달. 서버 쪽 설정도 켜야 함)
//   MC_SHIELD_ATTACK_CPS      150   (초당 새 연결이 이보다 많으면 공격 모드)
//   MC_SHIELD_STATS_PORT      9105  (상태 JSON. 비우면 끔)
//   MC_SHIELD_STATS_TOKEN     상태 조회 토큰 (Authorization: Bearer ...)
import http from "node:http";
import { createShield } from "./shield";
import { buildResolver } from "./resolver";

const env = process.env;
const bool = (v: string | undefined, d: boolean) => (v === undefined || v === "" ? d : v === "true" || v === "1");

const shield = createShield({
  resolve: buildResolver(env.MC_SHIELD_ROUTES, bool(env.MC_SHIELD_USE_DB, !!env.DATABASE_URL)),
  config: {
    proxyProtocol: bool(env.MC_SHIELD_PROXY_PROTOCOL, false),
    ...(env.MC_SHIELD_ATTACK_CPS ? { attackCps: Number(env.MC_SHIELD_ATTACK_CPS) } : {}),
    ...(env.MC_SHIELD_MAX_PER_IP ? { maxConnPerIp: Number(env.MC_SHIELD_MAX_PER_IP) } : {}),
  },
  log: (m) => console.log(new Date().toISOString(), m),
});

const port = Number(env.MC_SHIELD_PORT ?? 25565);
const bind = env.MC_SHIELD_BIND ?? "0.0.0.0";
shield.server.listen(port, bind, () => console.log(`[mc-shield] ${bind}:${port} 에서 대기 중`));

const statsPort = env.MC_SHIELD_STATS_PORT ?? "9105";
if (statsPort) {
  const token = env.MC_SHIELD_STATS_TOKEN;
  http.createServer((req, res) => {
    if (token && req.headers.authorization !== `Bearer ${token}`) { res.writeHead(401).end(); return; }
    if (req.url === "/health") { res.writeHead(200).end("ok"); return; }
    res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(shield.stats()));
  }).listen(Number(statsPort), env.MC_SHIELD_STATS_BIND ?? "127.0.0.1", () => console.log(`[mc-shield] 상태: http://127.0.0.1:${statsPort}/`));
}

let lastAttack = false;
setInterval(() => {
  const s = shield.stats();
  if (s.attackMode !== lastAttack) {
    lastAttack = s.attackMode;
    console.log(`[mc-shield] 공격 모드 ${s.attackMode ? "켜짐" : "꺼짐"} · 초당 연결 ${s.cps} · 차단 ${JSON.stringify(s.blocked)}`);
  }
}, 2000).unref();

const stop = async () => { await shield.close(); process.exit(0); };
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
