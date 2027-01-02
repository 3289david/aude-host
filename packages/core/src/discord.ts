// Discord REST (봇 토큰) 헬퍼: 웹/워커에서 알림 전송, 역할 부여, 멤버 확인
import { createHash } from "node:crypto";
import { env, envOpt, appUrl } from "./env";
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

/** 회원에게 디스코드 DM 알림 (연동했고 DM 알림을 켜 둔 사람만). 실패해도 하던 일은 그대로 */
export type DmKind = "expiry" | "support" | "events" | "server" | "login" | "pay";
export async function dmUser(userId: string, msg: { title: string; body: string; link?: string; linkLabel?: string; tone?: "ok" | "warn" | "bad" | "info"; /** 계정 설정에서 끌 수 있는 종류 */ kind?: DmKind }) {
  try {
    if (!process.env.DISCORD_BOT_TOKEN) return;
    const u = await db.query.users.findFirst({ where: eq(t.users.id, userId), columns: { discordId: true, discordNotify: true, deletedAt: true, mailPrefs: true } });
    if (!u?.discordId || !u.discordNotify || u.deletedAt || (msg.kind && u.mailPrefs?.[`${msg.kind}_dm`] === false)) return;
    const color = { ok: 0x22c55e, warn: 0xf59e0b, bad: 0xef4444, info: 0x8b6bff }[msg.tone ?? "info"];
    const url = msg.link ? (/^https?:\/\//.test(msg.link) ? msg.link : appUrl(msg.link)) : null;
    const ch = await dc<{ id: string }>("POST", "/users/@me/channels", { recipient_id: u.discordId });
    await dc("POST", `/channels/${ch.id}/messages`, {
      embeds: [{ title: msg.title.slice(0, 250), description: msg.body.slice(0, 3500), color, footer: { text: "알림은 /알림설정 이나 계정 설정에서 끌 수 있어요" } }],
      ...(url ? { components: [{ type: 1, components: [{ type: 2, style: 5, label: msg.linkLabel ?? "열기", url }] }] } : {}),
    });
  } catch (e) { console.error("[dm]", e instanceof Error ? e.message : e); }
}

/** 디스코드 봇 → 웹 AI 호출용 비밀 값. 봇 토큰에서 만들어서 따로 설정할 것이 없다 (토큰을 아는 쪽만 만들 수 있다) */
export function botSecret(): string | null {
  const tok = process.env.BOT_INTERNAL_SECRET || process.env.DISCORD_BOT_TOKEN;
  return tok ? createHash("sha256").update(`aude-bot-ai:${tok}`).digest("hex") : null;
}
