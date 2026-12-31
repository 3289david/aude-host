// `ssh <12자리코드>@ssh.audest.kr` 1회용 코드 SSH 게이트웨이.
// LXC: 노드 에이전트의 pty 웹소켓에 연결 / Pterodactyl: Wings 콘솔 웹소켓에 연결(줄 단위 명령)
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";
import ssh2 from "ssh2";
import WebSocket from "ws";
import { db, t, eq, and, gt, isNull } from "@aude/db";
import { sha256, ops, logActivity, getServerAccess, can, env } from "@aude/core";

const { Server } = ssh2;
const PORT = Number(process.env.SSH_GATEWAY_LISTEN_PORT ?? 2222);

/** 호스트 키가 없으면 처음 켤 때 만들어 둔다 (예전에는 파일이 없으면 바로 꺼졌다) */
function loadHostKey(): Buffer {
  const path = process.env.SSH_HOST_KEY_PATH?.trim() || join(tmpdir(), "aude-ssh-host-key");
  if (!existsSync(path)) {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, ssh2.utils.generateKeyPairSync("ed25519").private, { mode: 0o600 });
    console.log(`[ssh-gateway] 호스트 키를 만들었어요: ${path}`);
  }
  return readFileSync(path);
}
const hostKey = loadHostKey();

type Session = { userId: string; serverId: string };

async function consume(code: string): Promise<Session | null> {
  if (!/^[a-z0-9]{12}$/.test(code)) return null;
  const [row] = await db.update(t.sshLoginCodes).set({ usedAt: new Date() })
    .where(and(eq(t.sshLoginCodes.codeHash, sha256(code)), isNull(t.sshLoginCodes.usedAt), gt(t.sshLoginCodes.expiresAt, new Date()))).returning();
  return row ? { userId: row.userId, serverId: row.serverId } : null;
}

new Server({ hostKeys: [hostKey], banner: "Audest SSH Gateway\r\n" }, (client) => {
  let sess: Session | null = null, tries = 0;
  client.on("authentication", async (ctx) => {
    // 사용자 이름 자리에 1회용 코드를 넣는다. 비밀번호/키보드 입력은 묻지 않는다.
    if (!sess && ++tries > 3) return client.end();
    if (!sess) sess = await consume(ctx.username).catch(() => null);
    if (sess) ctx.accept(); else ctx.reject(["none"]);
  });
  client.on("ready", () => {
    client.on("session", (accept) => {
      const s = accept();
      let size = { cols: 120, rows: 32 };
      s.on("pty", (acc, _rej, info) => { size = { cols: info.cols, rows: info.rows }; acc?.(); });
      s.on("window-change", (acc, _rej, info) => { size = { cols: info.cols, rows: info.rows }; acc?.(); });
      s.on("shell", async (acc) => {
        const stream = acc();
        const close = (msg?: string) => { if (msg) stream.write(`\r\n${msg}\r\n`); stream.exit(0); stream.end(); };
        try {
          const user = await db.query.users.findFirst({ where: eq(t.users.id, sess!.userId) });
          const access = user ? await getServerAccess(sess!.serverId, user) : null;
          if (!user || !access || !can(access.role, "console.write")) return close("권한이 없습니다.");
          await logActivity({ serverId: access.server.id, userId: user.id, action: "ssh.gateway_login" });
          stream.write(`\x1b[35m${access.server.name}\x1b[0m 에 연결합니다. 종료: Ctrl+D (Pterodactyl 콘솔은 'exit' 대신 Ctrl+D)\r\n`);
          const conn = await ops.consoleConnection(access.server);
          if (conn.kind === "lxc") {
            const ws = new WebSocket(conn.url);
            ws.on("open", () => ws.send(JSON.stringify({ type: "resize", ...size })));
            ws.on("message", (d) => stream.write(d as Buffer));
            ws.on("close", () => close());
            ws.on("error", (e) => close(String(e)));
            stream.on("data", (d: Buffer) => ws.readyState === ws.OPEN && ws.send(JSON.stringify({ type: "input", data: d.toString("utf8") })));
            s.on("window-change", (_a, _r, info) => ws.readyState === ws.OPEN && ws.send(JSON.stringify({ type: "resize", cols: info.cols, rows: info.rows })));
            stream.on("close", () => ws.close());
          } else {
            const ws = new WebSocket(conn.socket, { headers: { Origin: env("PTERO_URL").replace(/\/$/, "") } });
            let line = "";
            ws.on("open", () => ws.send(JSON.stringify({ event: "auth", args: [conn.token] })));
            ws.on("message", async (raw) => {
              const m = JSON.parse(raw.toString()) as { event: string; args?: string[] };
              if (m.event === "auth success") ws.send(JSON.stringify({ event: "send logs", args: [null] }));
              else if (m.event === "console output") stream.write(`\r\x1b[K${(m.args?.[0] ?? "").replace(/\n/g, "\r\n")}\r\n> ${line}`);
              else if (m.event === "token expiring") { const n = await ops.consoleConnection(access.server); if (n.kind === "ptero") ws.send(JSON.stringify({ event: "auth", args: [n.token] })); }
            });
            ws.on("close", () => close("콘솔 연결이 끊겼습니다."));
            ws.on("error", (e) => close(String(e)));
            stream.on("data", (d: Buffer) => {
              for (const ch of d.toString("utf8")) {
                if (ch === "\x04") return ws.close();
                if (ch === "\r" || ch === "\n") {
                  if (line.trim()) ws.send(JSON.stringify({ event: "send command", args: [line] }));
                  stream.write("\r\n> ");
                  line = "";
                } else if (ch === "\x7f" || ch === "\b") { if (line) { line = line.slice(0, -1); stream.write("\b \b"); } }
                else if (ch >= " ") { line += ch; stream.write(ch); }
              }
            });
            stream.on("close", () => ws.close());
          }
        } catch (e) {
          close(`연결 실패: ${e instanceof Error ? e.message : String(e)}`);
        }
      });
    });
  });
  client.on("error", () => undefined);
}).listen(PORT, "0.0.0.0", () => console.log(`[ssh-gateway] :${PORT}`));
