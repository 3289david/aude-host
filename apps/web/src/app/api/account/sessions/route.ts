import { db, t, eq, and, ne, gt, desc } from "@aude/db";
import { logActivity } from "@aude/core/activity";
import { route, requireUser, notFound } from "@/lib/http";
import { currentSessionHash } from "@/lib/session";

/** 브라우저 이름 · 기기 (User-Agent 를 사람이 읽는 말로) */
function device(ua: string | null): { browser: string; os: string; mobile: boolean } {
  const s = ua ?? "";
  const browser = /Edg\//.test(s) ? "Edge" : /Whale\//.test(s) ? "웨일" : /SamsungBrowser/.test(s) ? "삼성 인터넷" : /OPR\/|Opera/.test(s) ? "Opera" : /Firefox\//.test(s) ? "Firefox" : /Chrome\//.test(s) ? "Chrome" : /Safari\//.test(s) ? "Safari" : /Discordbot|bot/i.test(s) ? "봇" : "알 수 없는 브라우저";
  const os = /iPhone/.test(s) ? "iPhone" : /iPad/.test(s) ? "iPad" : /Android/.test(s) ? "Android" : /Windows/.test(s) ? "Windows" : /Mac OS X|Macintosh/.test(s) ? "Mac" : /Linux/.test(s) ? "Linux" : "알 수 없는 기기";
  return { browser, os, mobile: /Mobile|iPhone|Android/.test(s) };
}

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
    if (!s) throw notFound("이 기기는 '로그아웃'으로 나가 주세요.");
    await logActivity({ userId: u.id, action: "session.revoke", meta: { id } });
    return { ok: true, n: 1 };
  }
  const gone = await db.delete(t.sessions).where(and(eq(t.sessions.userId, u.id), ne(t.sessions.tokenHash, cur ?? ""))).returning({ id: t.sessions.id });
  await logActivity({ userId: u.id, action: "session.revoke_all", meta: { n: gone.length } });
  return { ok: true, n: gone.length };
});
