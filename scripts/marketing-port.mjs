// 로컬에서 audest.kr(로그인 없이 보는 곳)을 따로 보려고 3001 → 3000 으로 넘겨준다.
// Host 헤더(localhost:3001)는 그대로 둬서, 앱이 "랜딩 쪽 요청" 으로 알아본다.
import http from "node:http";
import net from "node:net";

const FROM = Number(process.env.MARKETING_PORT ?? 3001), TO = Number(process.env.PORT ?? 3000);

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
  const up = net.connect(TO, "127.0.0.1", () => {
    up.write(`${req.method} ${req.url} HTTP/1.1\r\n` + Object.entries(req.headers).map(([k, v]) => `${k}: ${v}`).join("\r\n") + "\r\n\r\n");
    if (head.length) up.write(head);
    up.pipe(socket); socket.pipe(up);
  });
  up.on("error", () => socket.destroy()); socket.on("error", () => up.destroy());
});
server.listen(FROM, () => console.log(`[dev] audest.kr (랜딩) http://localhost:${FROM}  ·  dash http://localhost:${TO}`));
