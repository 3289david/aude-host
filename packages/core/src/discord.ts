// Discord REST (봇 토큰) 헬퍼: 웹/워커에서 알림 전송, 역할 부여, 멤버 확인
import { env, envOpt } from "./env";
import { db, t, eq } from "@aude/db";

const API = "https://discord.com/api/v10";

async function dc<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(API + path, {
    method,
    headers: { Authorization: `Bot ${env("DISCORD_BOT_TOKEN")}`, "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => undefined);
  if (!res.ok) throw new Error(`Discord ${method} ${path} 실패: ${res.status} ${JSON.stringify(data)}`);
  return data as T;
}

export async function getDiscordConfig(key: string): Promise<string | undefined> {
  const row = await db.query.discordConfig.findFirst({ where: eq(t.discordConfig.key, key) });
  return row?.value ?? envOpt(`DISCORD_${key.replace(/[A-Z]/g, (c) => "_" + c).toUpperCase()}`);
}

export const discord = {
  guildId: () => env("DISCORD_GUILD_ID"),

  sendMessage: (channelId: string, payload: Record<string, unknown>) => dc<{ id: string }>("POST", `/channels/${channelId}/messages`, payload),
  editMessage: (channelId: string, messageId: string, payload: Record<string, unknown>) => dc("PATCH", `/channels/${channelId}/messages/${messageId}`, payload),

  async getMember(userId: string): Promise<{ roles: string[]; user: { id: string; username: string } } | null> {
    try {
      return await dc("GET", `/guilds/${env("DISCORD_GUILD_ID")}/members/${userId}`);
    } catch {
      return null;
    }
  },
  addRole: (userId: string, roleId: string) => dc("PUT", `/guilds/${env("DISCORD_GUILD_ID")}/members/${userId}/roles/${roleId}`),
  removeRole: (userId: string, roleId: string) => dc("DELETE", `/guilds/${env("DISCORD_GUILD_ID")}/members/${userId}/roles/${roleId}`),

  async dm(userId: string, content: string) {
    const ch = await dc<{ id: string }>("POST", "/users/@me/channels", { recipient_id: userId });
    return dc("POST", `/channels/${ch.id}/messages`, { content });
  },
};

export type NotifyKind = "server" | "error" | "payment" | "admin";

// 운영 알림 채널로 임베드 전송. 채널 미설정 시 조용히 건너뛴다.
export async function notify(kind: NotifyKind, title: string, description: string, fields: { name: string; value: string }[] = []) {
  try {
    const channelId = await getDiscordConfig(`${kind}LogChannelId`);
    if (!channelId || !process.env.DISCORD_BOT_TOKEN) return;
    const color = { server: 0x4f46e5, error: 0xef4444, payment: 0x22c55e, admin: 0xf59e0b }[kind];
    await discord.sendMessage(channelId, {
      embeds: [{ title, description, color, fields: fields.map((f) => ({ ...f, inline: true })), timestamp: new Date().toISOString() }],
    });
  } catch (e) {
    console.error("[notify] 디스코드 알림 실패", e);
  }
}
