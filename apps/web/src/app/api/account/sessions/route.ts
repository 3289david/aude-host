import { db, t, eq, and, ne, gt, desc } from "@aude/db";
import { logActivity } from "@aude/core/activity";
import { route, requireUser, notFound } from "@/lib/http";
import { currentSessionHash } from "@/lib/session";
import { device } from "@/lib/device";
import { endSession } from "@aude/core/identity";

/** IP 는 앞부분만 (다른 사람에게 화면을 보여줘도 안전하게) */
const maskIp = (ip: string | null) => !ip ? "-" : ip.includes(":") ? ip.split(":").slice(0, 3).join(":") + ":…" : ip.split(".").slice(0, 2).join(".") + ".*.*";

export const GET = route(async () => {
  const u = await requireUser();
  const cur = await currentSessionHash();
  const rows = await db.select().from(t.sessions).where(and(eq(t.sessions.userId, u.id), gt(t.sessions.expiresAt, new Date()))).orderBy(desc(t.sessions.createdAt)).limit(50);
  return rows
    .map((s) => ({ id: s.id, ...device(s.userAgent), ip: maskIp(s.ip), createdAt: s.createdAt, lastSeenAt: s.lastSeenAt ?? s.createdAt, current: s.tokenHash === cur }))
    .sort((a, b) => Number(b.current) - Number(a.current) || +new Date(b.lastSeenAt) - +new Date(a.lastSeenAt));
});

/** ?id= 하나 로그아웃, 없으면 이 기기 빼고 모두 로그아웃 */
export const DELETE = route(async (req) => {
  const u = await requireUser();
  const cur = await currentSessionHash();
  const id = req.nextUrl.searchParams.get("id");
  if (id) {
    const [s] = await db.delete(t.sessions).where(and(eq(t.sessions.id, id), eq(t.sessions.userId, u.id), ne(t.sessions.tokenHash, cur ?? ""))).returning({ id: t.sessions.id });
    if (s) await endSession([s.id]);
    if (!s) throw notFound("이 기기는 '로그아웃'으로 나가 주세요.");
    await logActivity({ userId: u.id, action: "session.revoke", meta: { id } });
    return { ok: true, n: 1 };
  }
  const gone = await db.delete(t.sessions).where(and(eq(t.sessions.userId, u.id), ne(t.sessions.tokenHash, cur ?? ""))).returning({ id: t.sessions.id });
  await endSession(gone.map((x) => x.id));
  await logActivity({ userId: u.id, action: "session.revoke_all", meta: { n: gone.length } });
  return { ok: true, n: gone.length };
});
