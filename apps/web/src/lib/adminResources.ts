import "server-only";
import { z, type ZodTypeAny } from "zod";
import { t } from "@aude/db";
import type { AdminArea } from "@aude/core/permissions";

const cat = z.enum(["MINECRAFT", "DISCORD_BOT", "TELEGRAM_BOT", "GAME", "APP", "DATABASE", "LAVALINK", "VOICE", "GENERAL"]);
const backend = z.enum(["PTERODACTYL", "LXC"]);
const optStr = z.string().nullable().optional().transform((v) => (v === "" ? null : v));
const optInt = z.coerce.number().int().nullable().optional();
const date = z.coerce.date();
const optDate = z.union([z.literal(""), z.null(), z.coerce.date()]).optional().transform((v) => (v === "" ? null : v));
const json = z.union([z.string(), z.record(z.any())]).transform((v) => (typeof v === "string" ? (v.trim() ? JSON.parse(v) : {}) : v));

type Res = { table: (typeof t)[keyof typeof t]; area: AdminArea; schema: z.ZodObject<Record<string, ZodTypeAny>>; pk?: string; order?: string };

/** 관리자 화면에서 단순 CRUD 로 다루는 테이블 */
export const RESOURCES: Record<string, Res> = {
  plans: { table: t.plans, area: "billing", schema: z.object({ slug: z.string().regex(/^[a-z0-9-]+$/), name: z.string(), category: cat, backend, memoryMb: z.coerce.number().int(), diskMb: z.coerce.number().int(), cpuPercent: z.coerce.number().int(), databases: z.coerce.number().int(), backups: z.coerce.number().int(), allocations: z.coerce.number().int(), priceKrw: z.coerce.number().int().min(0), isFree: z.coerce.boolean(), sortOrder: z.coerce.number().int(), active: z.coerce.boolean(), eggId: optStr }) },
  eggs: { table: t.eggs, area: "nodes", schema: z.object({ name: z.string(), description: optStr, category: cat, variant: optStr, pteroNestId: optInt, pteroEggId: optInt, lxcImage: optStr, dockerImage: optStr, startup: optStr, environment: json.optional(), allowCustomImage: z.coerce.boolean(), enabled: z.coerce.boolean() }) },
  nodes: { table: t.nodes, area: "nodes", schema: z.object({ name: z.string(), location: z.string(), backend, pteroNodeId: optInt, pteroLocationId: optInt, agentUrl: optStr, agentSecret: optStr, publicHost: optStr, publicIp: optStr, memoryMb: z.coerce.number().int(), diskMb: z.coerce.number().int(), cpuPercent: z.coerce.number().int(), maintenance: z.coerce.boolean() }) },
  lxcIps: { table: t.lxcIps, area: "nodes", schema: z.object({ nodeId: z.string(), address: z.string().ip() }) },
  coupons: { table: t.coupons, area: "billing", schema: z.object({ code: z.string().transform((s) => s.toUpperCase()), percentOff: optInt, amountOff: optInt, maxUses: optInt, perUser: z.coerce.number().int().min(1), minAmount: z.coerce.number().int().min(0), appliesTo: z.union([z.string(), z.array(z.string())]).transform((v) => (Array.isArray(v) ? v : v.split(",").map((s) => s.trim()).filter(Boolean))), expiresAt: optDate }) },
  bankAccounts: { table: t.bankAccounts, area: "billing", schema: z.object({ bankName: z.string(), accountNo: z.string(), holder: z.string(), active: z.coerce.boolean() }) },
  cryptoWallets: { table: t.cryptoWallets, area: "billing", schema: z.object({ asset: z.enum(["USDT_TRC20", "USDT_SOL", "BTC", "LTC", "TRX", "SOL"]), address: z.string().min(20), active: z.coerce.boolean() }) },
  announcements: { table: t.announcements, area: "content", schema: z.object({ message: z.string(), level: z.enum(["info", "warning", "danger"]), active: z.coerce.boolean(), startsAt: date, endsAt: optDate }) },
  blogPosts: { table: t.blogPosts, area: "content", schema: z.object({ slug: z.string().regex(/^[a-z0-9-]+$/), title: z.string(), excerpt: z.string(), content: z.string(), published: z.coerce.boolean(), publishedAt: optDate }) },
  events: { table: t.events, area: "content", schema: z.object({ title: z.string(), description: z.string(), startsAt: date, endsAt: date, active: z.coerce.boolean() }) },
  linktreeLinks: { table: t.linktreeLinks, area: "discord", schema: z.object({ label: z.string(), url: z.string().url(), sortOrder: z.coerce.number().int() }) },
  discordConfig: { table: t.discordConfig, area: "discord", pk: "key", schema: z.object({ key: z.string(), value: z.string() }) },
  siteSettings: { table: t.siteSettings, area: "settings", pk: "key", schema: z.object({ key: z.string(), value: json }) },
  surveys: { table: t.surveys, area: "content", schema: z.object({ title: z.string(), question: z.string(), options: z.union([z.string(), z.array(z.string())]).transform((v) => (Array.isArray(v) ? v : v.split("\n").map((s) => s.trim()).filter(Boolean))), multi: z.coerce.boolean(), channelId: optStr, closesAt: optDate, reward: z.coerce.number().int(), active: z.coerce.boolean() }) },
  adminRoles: { table: t.adminRoleAssignments, area: "settings", schema: z.object({ userId: z.string(), area: z.enum(["all", "billing", "servers", "support", "discord", "content", "users", "nodes", "promo", "settings"]) }) },
};
