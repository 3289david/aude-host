// 로컬에서 서비스마다 다른 주소를 흉내 낸다: 3001 랜딩 · 3002 계정 · 3003 도메인 · 3004 기업 소개 · 3005 기업 관리 · 3006 API · 3007 가이드 · 3008 클라우드 → 모두 3000 으로 넘겨준다.
// Host 헤더(localhost:3002 등)는 그대로 둬서, 앱이 어느 서비스 요청인지 알아본다.
import http from "node:http";
import net from "node:net";

const TO = Number(process.env.PORT ?? 3000);

function open(FROM, name) {
const server = http.createServer((req, res) => {
  const up = http.request({ host: "127.0.0.1", port: TO, method: req.method, path: req.url, headers: { ...req.headers, "x-forwarded-host": `localhost:${FROM}`, "x-forwarded-port": String(FROM), "x-forwarded-proto": "http" } }, (r) => {
    const h = { ...r.headers };
    // 다른 포트로 보내는 주소는 Next 가 상대 경로로 바꿔 버려서 원래 주소로 되돌린다
    if (h["x-aude-location"]) { h.location = h["x-aude-location"]; delete h["x-aude-location"]; }
    res.writeHead(r.statusCode ?? 502, h);
    r.pipe(res);
  });
  up.on("error", () => { res.writeHead(502); res.end("dev server not ready"); });
  req.pipe(up);
});
// 개발 서버 새로고침(웹소켓)도 넘긴다
server.on("upgrade", (req, socket, head) => {
  // 실시간 통화는 통화 서버(npm -w @aude/worker run voice)로
  const up = net.connect(FROM === 3006 && /^\/phone\/stream/.test(req.url ?? "") ? 3010 : TO, "127.0.0.1", () => {
    up.write(`${req.method} ${req.url} HTTP/1.1\r\n` + Object.entries(req.headers).map(([k, v]) => `${k}: ${v}`).join("\r\n") + "\r\n\r\n");
    if (head.length) up.write(head);
    up.pipe(socket); socket.pipe(up);
  });
  up.on("error", () => socket.destroy()); socket.on("error", () => up.destroy());
});
server.listen(FROM, () => console.log(`[dev] ${name} http://localhost:${FROM}`));
}
open(Number(process.env.MARKETING_PORT ?? 3001), "audest.kr (랜딩)");
open(3002, "accounts.audest.kr");
open(3003, "domain.audest.kr");
open(3004, "business.audest.kr (소개)");
open(3005, "business-dash.audest.kr");
open(3006, "api.audest.kr");
open(3007, "docs.audest.kr");
open(3008, "cloud.audest.kr");
