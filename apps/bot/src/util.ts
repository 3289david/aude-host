import { ContainerBuilder, TextDisplayBuilder, SeparatorBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags, type GuildMember, PermissionFlagsBits } from "discord.js";
import { db, t, eq } from "@aude/db";
import { appUrl } from "@aude/core";

export const BRAND = 0x6d5efc;

const cfgCache = new Map<string, { v: string | undefined; at: number }>();
/** discord_config 테이블 값 (30초 캐시) */
export async function cfg(key: string): Promise<string | undefined> {
  const c = cfgCache.get(key);
  if (c && Date.now() - c.at < 30_000) return c.v;
  const row = await db.query.discordConfig.findFirst({ where: eq(t.discordConfig.key, key) });
  cfgCache.set(key, { v: row?.value, at: Date.now() });
  return row?.value;
}
export async function setCfg(key: string, value: string) {
  await db.insert(t.discordConfig).values({ key, value }).onConflictDoUpdate({ target: t.discordConfig.key, set: { value } });
  cfgCache.delete(key);
}

export type Rewards = { chat: number; chatCooldownSec: number; chatDailyCap: number; voicePer10Min: number; boost: number; serverTagDaily: number; verifiedDaily: number; announceReaction: number; invite: number; attendance: number; attendanceStreakBonus: number };
const DEFAULT_REWARDS: Rewards = { chat: 1, chatCooldownSec: 60, chatDailyCap: 100, voicePer10Min: 5, boost: 500, serverTagDaily: 10, verifiedDaily: 5, announceReaction: 5, invite: 50, attendance: 10, attendanceStreakBonus: 2 };
/** 보상 수치는 discord_config 의 rewards 키(JSON)로 덮어쓸 수 있다 */
export async function rewards(): Promise<Rewards> {
  const raw = await cfg("rewards");
  try { return { ...DEFAULT_REWARDS, ...(raw ? (JSON.parse(raw) as Partial<Rewards>) : {}) }; } catch { return DEFAULT_REWARDS; }
}

export async function linkedUser(discordId: string) {
  return db.query.users.findFirst({ where: eq(t.users.discordId, discordId) });
}

export function kstDay(d = new Date()) {
  return new Date(d.getTime() + 9 * 3600_000).toISOString().slice(0, 10);
}

/** 중복 방지 키 선점. 이미 있으면 false */
export async function claimKey(key: string): Promise<boolean> {
  const r = await db.insert(t.discordRewardKeys).values({ key }).onConflictDoNothing().returning();
  return r.length > 0;
}

export async function isStaff(m: GuildMember | null | undefined) {
  if (!m) return false;
  if (m.permissions.has(PermissionFlagsBits.ManageGuild)) return true;
  const role = await cfg("staffRoleId");
  return !!role && m.roles.cache.has(role);
}

/** Components V2 패널 */
export function panel(title: string, body: string, buttons: ButtonBuilder[] = [], footer?: string) {
  const c = new ContainerBuilder().setAccentColor(BRAND)
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(`## ${title}`))
    .addSeparatorComponents(new SeparatorBuilder())
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(body || "-"));
  if (buttons.length) c.addActionRowComponents(new ActionRowBuilder<ButtonBuilder>().addComponents(...buttons.slice(0, 5)));
  if (footer) c.addTextDisplayComponents(new TextDisplayBuilder().setContent(`-# ${footer}`));
  return { components: [c], flags: MessageFlags.IsComponentsV2 as const };
}

export const linkBtn = (label: string, path: string) => new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel(label).setURL(path.startsWith("http") ? path : appUrl(path));
export const btn = (id: string, label: string, style = ButtonStyle.Secondary) => new ButtonBuilder().setCustomId(id).setLabel(label).setStyle(style);
