import { z } from "zod";
import { db, t, eq, desc, gte } from "@aude/db";
import { logActivity } from "@aude/core/activity";
import { route, requireAdminArea, rateLimit } from "@/lib/http";

const day = (d: Date | null) => (d ? d.toLocaleString("sv-SE", { timeZone: "Asia/Seoul" }) : "");
/** 엑셀이 수식으로 읽는 글자로 시작하면 ' 를 붙인다 */
const cell = (v: unknown) => { let s = v === null || v === undefined ? "" : v instanceof Date ? day(v) : String(v); if (typeof v === "string" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`; return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
const AREA = { users: "users", orders: "billing", servers: "servers" } as const;

/** 엑셀로 여는 CSV (한글이 깨지지 않게 BOM 을 붙인다) */
export const GET = route(async (req) => {
  const kind = z.enum(["users", "orders", "servers"]).parse(req.nextUrl.searchParams.get("kind"));
  const days = Math.max(0, Math.min(3650, Number(req.nextUrl.searchParams.get("days")) || 0));
  const u = await requireAdminArea(AREA[kind]);
  await rateLimit(`export:${u.id}`, 20, 3600);
  const since = new Date(days ? Date.now() - days * 86400_000 : 0), MAX = 50_000;
  const [head, rows]: [string[], unknown[][]] = kind === "users"
    ? [["이메일", "이름", "포인트", "디스코드", "휴대폰 인증", "제재", "가입"], (await db.select().from(t.users).where(gte(t.users.createdAt, since)).orderBy(desc(t.users.createdAt)).limit(MAX)).map((x) => [x.email, x.name, x.points, x.discordUsername, x.phoneVerifiedAt ? "O" : "", x.banned ? "O" : "", x.createdAt])]
    : kind === "orders"
      ? [["주문번호", "회원", "종류", "금액", "방법", "입금자", "상태", "일시"], (await db.select({ o: t.orders, email: t.users.email }).from(t.orders).innerJoin(t.users, eq(t.users.id, t.orders.userId)).where(gte(t.orders.createdAt, since)).orderBy(desc(t.orders.createdAt)).limit(MAX)).map(({ o, email }) => [o.id, email, o.type, o.amountKrw, o.method, o.depositorName, o.status, o.createdAt])]
      : [["이름", "소유자", "종류", "플랜", "노드", "상태", "만료", "만든 날"], (await db.select({ s: t.servers, email: t.users.email, plan: t.plans.name, node: t.nodes.name }).from(t.servers).innerJoin(t.users, eq(t.users.id, t.servers.ownerId)).innerJoin(t.plans, eq(t.plans.id, t.servers.planId)).leftJoin(t.nodes, eq(t.nodes.id, t.servers.nodeId)).where(gte(t.servers.createdAt, since)).orderBy(desc(t.servers.createdAt)).limit(MAX)).map(({ s, email, plan, node }) => [s.name, email, s.category, plan, node, s.status, s.expiresAt, s.createdAt])];
  await logActivity({ userId: u.id, action: "admin.export", meta: { kind, days, rows: rows.length } });
  return new Response("\ufeff" + [head, ...rows].map((r) => r.map(cell).join(",")).join("\r\n"), { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="audest-${kind}-${day(new Date()).slice(0, 10)}.csv"`, "cache-control": "no-store" } });
});
