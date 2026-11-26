// 텔레그램 봇 호스팅: 토큰 검증/저장(스타트업 변수), Webhook/Polling 전환
import { db, t, eq } from "@aude/db";
import { pteroClient } from "./pterodactyl";
import { ops, type ServerRow } from "./serverOps";
import { lxc } from "./lxc";
import { logActivity } from "./activity";

const TOKEN_RE = /^\d{5,15}:[A-Za-z0-9_-]{30,50}$/;
export const TOKEN_VAR = process.env.TELEGRAM_TOKEN_VAR ?? "BOT_TOKEN";

async function tg<T>(token: string, method: string, params?: Record<string, unknown>): Promise<T> {
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params ?? {}),
  });
  const data = (await res.json()) as { ok: boolean; result: T; description?: string };
  if (!data.ok) throw new Error(`Telegram ${method} 실패: ${data.description}`);
  return data.result;
}

export async function validateBotToken(token: string) {
  if (!TOKEN_RE.test(token)) throw new Error("봇 토큰 형식이 올바르지 않습니다.");
  return tg<{ id: number; username: string; first_name: string }>(token, "getMe");
}

async function readToken(server: ServerRow): Promise<string> {
  if (server.backend === "PTERODACTYL") {
    const st = await pteroClient.startup(server.pteroIdentifier!);
    const v = st.variables.find((x) => x.env_variable === TOKEN_VAR);
    if (!v?.server_value) throw new Error("봇 토큰이 설정되지 않았습니다.");
    return v.server_value;
  }
  const env = await ops.files.read(server, "/etc/aude-bot.env").catch(() => "");
  const m = env.match(new RegExp(`^${TOKEN_VAR}=(.+)$`, "m"));
  if (!m) throw new Error("봇 토큰이 설정되지 않았습니다.");
  return m[1]!.trim();
}

/** 토큰 저장: Pterodactyl 은 에그 변수(BOT_TOKEN), LXC 는 /etc/aude-bot.env */
export async function setBotToken(server: ServerRow, token: string, actorId: string) {
  const me = await validateBotToken(token);
  if (server.backend === "PTERODACTYL") {
    await pteroClient.setVariable(server.pteroIdentifier!, TOKEN_VAR, token);
  } else {
    const node = await db.query.nodes.findFirst({ where: eq(t.nodes.id, server.nodeId!) });
    await lxc.writeFile(node!, server.lxcName!, "/etc/aude-bot.env", `${TOKEN_VAR}=${token}\n`);
  }
  await logActivity({ serverId: server.id, userId: actorId, action: "telegram.token_set", meta: { bot: me.username } });
  return { username: me.username };
}

export async function botInfo(server: ServerRow) {
  const token = await readToken(server);
  const [me, wh] = await Promise.all([
    tg<{ username: string; first_name: string }>(token, "getMe"),
    tg<{ url: string; pending_update_count: number; last_error_message?: string; last_error_date?: number }>(token, "getWebhookInfo"),
  ]);
  return { bot: me, webhook: wh, mode: server.botMode ?? (wh.url ? "WEBHOOK" : "POLLING") };
}

/**
 * 모드 전환. WEBHOOK 은 서버에 연결된 HTTPS 도메인(서브도메인/커스텀) 이 필요하다.
 * 봇 코드는 WEBHOOK_URL / WEBHOOK_SECRET 환경변수를 읽어 동작하도록 안내한다.
 */
export async function setBotMode(server: ServerRow, mode: "POLLING" | "WEBHOOK", actorId: string, path = "/telegram") {
  const token = await readToken(server);
  if (mode === "WEBHOOK") {
    const dom = await db.query.domains.findFirst({ where: eq(t.domains.serverId, server.id) });
    if (!dom || dom.sslStatus !== "active") throw new Error("Webhook 모드는 SSL 이 활성화된 도메인이 필요합니다. 네트워크 탭에서 먼저 도메인을 연결하세요.");
    const secret = crypto.randomUUID().replace(/-/g, "");
    const url = `https://${dom.hostname}${path}`;
    await tg(token, "setWebhook", { url, secret_token: secret, drop_pending_updates: false });
    if (server.backend === "PTERODACTYL") {
      await pteroClient.setVariable(server.pteroIdentifier!, "WEBHOOK_URL", url).catch(() => undefined);
      await pteroClient.setVariable(server.pteroIdentifier!, "WEBHOOK_SECRET", secret).catch(() => undefined);
    }
  } else {
    await tg(token, "deleteWebhook", { drop_pending_updates: false });
  }
  await db.update(t.servers).set({ botMode: mode }).where(eq(t.servers.id, server.id));
  await logActivity({ serverId: server.id, userId: actorId, action: "telegram.mode", meta: { mode } });
  await ops.power(server, "restart").catch(() => undefined);
}
