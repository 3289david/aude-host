import {
  ContainerBuilder, TextDisplayBuilder, SeparatorBuilder, SeparatorSpacingSize, SectionBuilder, ThumbnailBuilder,
  MediaGalleryBuilder, MediaGalleryItemBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags,
  type GuildMember, type MessageActionRowComponentBuilder, PermissionFlagsBits,
} from "discord.js";
import { db, t, eq } from "@aude/db";
import { appUrl } from "@aude/core";

/** 사이트와 같은 보라색 */
export const BRAND = 0x8b6bff;
const TONE = { brand: BRAND, ok: 0x34d399, warn: 0xf59e0b, bad: 0xef4444 } as const;
export type Tone = keyof typeof TONE;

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

// ───────── Components V2 ─────────

/** 사이트의 복셀 이미지 (디스코드가 가져갈 수 있게 전체 주소) */
export const voxel = (name: string) => appUrl(`/img/thumb/${name}.webp`);
const KIND_IMG: Record<string, string> = {
  MINECRAFT: "minecraft", DISCORD_BOT: "discord-bot", TELEGRAM_BOT: "telegram-bot", DATABASE: "database", APP: "apps",
  GAME: "games", GENERAL: "vps", LAVALINK: "lavalink", VOICE: "teamspeak",
};
export const kindImg = (category: string) => voxel(KIND_IMG[category] ?? "sites");
export const KIND_NAME: Record<string, string> = {
  MINECRAFT: "마인크래프트", DISCORD_BOT: "디스코드 봇", TELEGRAM_BOT: "텔레그램 봇", DATABASE: "데이터베이스", APP: "Node.js · Python 앱",
  GAME: "다른 게임", GENERAL: "VPS", LAVALINK: "음악 봇 노드", VOICE: "TeamSpeak",
};
export const STATE_KO: Record<string, string> = {
  running: "🟢 켜져 있어요", starting: "🟡 켜는 중", stopping: "🟡 끄는 중", offline: "⚫ 꺼져 있어요",
  ACTIVE: "🟢 사용 중", PROVISIONING: "🟡 만드는 중", SUSPENDED: "🔴 정지됨", EXPIRED: "🔴 만료됨", INSTALL_FAILED: "🔴 설치 실패",
};

type Row = ActionRowBuilder<MessageActionRowComponentBuilder>;
export type V2 = { components: ContainerBuilder[]; flags: number };

/** 카드 한 줄: 썸네일이 있으면 오른쪽에 붙인다 */
export type Item = { text: string; thumb?: string; button?: ButtonBuilder };

export type CardOpts = {
  title: string;
  body?: string;
  /** 오른쪽 작은 그림 (제목·본문 옆) */
  thumb?: string;
  /** 위쪽 큰 그림 여러 장 */
  gallery?: string[];
  /** 목록 (항목마다 썸네일 · 버튼) */
  items?: Item[];
  buttons?: ButtonBuilder[];
  rows?: Row[];
  footer?: string;
  tone?: Tone;
};

const text = (s: string) => new TextDisplayBuilder().setContent(s.slice(0, 4000));
const line = (big = false) => new SeparatorBuilder().setDivider(true).setSpacing(big ? SeparatorSpacingSize.Large : SeparatorSpacingSize.Small);

/** 하나의 Components V2 카드 (Container) */
export function card(o: CardOpts): V2 {
  const c = new ContainerBuilder().setAccentColor(TONE[o.tone ?? "brand"]);
  if (o.gallery?.length) c.addMediaGalleryComponents(new MediaGalleryBuilder().addItems(...o.gallery.slice(0, 10).map((u) => new MediaGalleryItemBuilder().setURL(u))));
  const head = `## ${o.title}${o.body ? `\n${o.body}` : ""}`;
  if (o.thumb) c.addSectionComponents(new SectionBuilder().addTextDisplayComponents(text(head)).setThumbnailAccessory(new ThumbnailBuilder().setURL(o.thumb)));
  else c.addTextDisplayComponents(text(head));
  if (o.items?.length) {
    c.addSeparatorComponents(line());
    for (const it of o.items.slice(0, 10)) {
      if (it.button) c.addSectionComponents(new SectionBuilder().addTextDisplayComponents(text(it.text)).setButtonAccessory(it.button));
      else if (it.thumb) c.addSectionComponents(new SectionBuilder().addTextDisplayComponents(text(it.text)).setThumbnailAccessory(new ThumbnailBuilder().setURL(it.thumb)));
      else c.addTextDisplayComponents(text(it.text));
    }
  }
  if (o.buttons?.length || o.rows?.length) c.addSeparatorComponents(line());
  if (o.buttons?.length) c.addActionRowComponents(new ActionRowBuilder<ButtonBuilder>().addComponents(...o.buttons.slice(0, 5)));
  for (const r of o.rows ?? []) c.addActionRowComponents(r);
  if (o.footer) c.addTextDisplayComponents(text(`-# ${o.footer}`));
  return { components: [c], flags: MessageFlags.IsComponentsV2 };
}

/** 짧은 한 줄 알림 (성공 · 경고 · 오류) */
export function note(msg: string, tone: Tone = "brand"): V2 {
  const c = new ContainerBuilder().setAccentColor(TONE[tone]).addTextDisplayComponents(text(msg));
  return { components: [c], flags: MessageFlags.IsComponentsV2 };
}

/** 나만 보이게 */
export const eph = <T extends { flags: number }>(p: T): T => ({ ...p, flags: p.flags | MessageFlags.Ephemeral });

/** 예전 이름 호환: 제목 · 본문 · 버튼 · 꼬리말 */
export function panel(title: string, body: string, buttons: ButtonBuilder[] = [], footer?: string) {
  return card({ title, body, buttons, footer });
}

export const linkBtn = (label: string, path: string) => new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel(label).setURL(path.startsWith("http") ? path : appUrl(path));
export const btn = (id: string, label: string, style = ButtonStyle.Secondary) => new ButtonBuilder().setCustomId(id).setLabel(label).setStyle(style);
export const ago = (d: Date) => `<t:${Math.floor(d.getTime() / 1000)}:R>`;
export const date = (d: Date) => `<t:${Math.floor(d.getTime() / 1000)}:D>`;
