import { NextResponse, type NextRequest } from "next/server";

/**
 * 호스트 나누기
 *  - aude.kr (MARKETING_URL): 로그인 없이 보는 곳. 랜딩, Aude Shield 소개, 블로그, 약관, 상태
 *  - dash.aude.kr (APP_URL): 로그인해서 관리하는 곳
 *  - 그 밖의 호스트: 사용자 웹사이트 (/serve)
 * MARKETING_URL 이 없으면 (로컬 개발) 한 호스트에서 전부 보여준다.
 */
const hostOf = (u: string | undefined) => { try { return u ? new URL(u).hostname.toLowerCase() : ""; } catch { return ""; } };

function ownHosts(): Set<string> {
  const set = new Set(["localhost", "127.0.0.1", "[::1]"]);
  const app = hostOf(process.env.APP_URL ?? "http://localhost:3000"); if (app) set.add(app);
  const mk = hostOf(process.env.MARKETING_URL); if (mk) set.add(mk);
  for (const h of (process.env.APP_HOSTS ?? "").split(",")) if (h.trim()) set.add(h.trim().toLowerCase());
  return set;
}

// 로그인 없이 보는 페이지 (aude.kr 에서 보여준다)
const PUBLIC = [/^\/$/, /^\/blog(\/|$)/, /^\/legal(\/|$)/, /^\/status(\/|$)/, /^\/about(\/|$)/, /^\/shield$/];
// 두 호스트 모두에서 쓰는 것 (API, 이미지, 아이콘 등)
const SHARED = [/^\/api\//, /^\/img\//, /^\/video\//, /^\/serve\//, /^\/[^/]+\.(ico|svg|png|jpg|webp|txt|xml|webmanifest)$/];

export function proxy(req: NextRequest) {
  const host = (req.headers.get("host") ?? "").split(":")[0]!.toLowerCase();
  const path = req.nextUrl.pathname;
  if (!host || !ownHosts().has(host)) return site(req, host);

  const mkUrl = process.env.MARKETING_URL, appUrl = process.env.APP_URL;
  const mk = hostOf(mkUrl);
  if (!mk || !appUrl || SHARED.some((r) => r.test(path))) return NextResponse.next();
  const isPublic = PUBLIC.some((r) => r.test(path));

  if (host === mk) {
    // aude.kr/shield 는 Aude Shield 소개 페이지
    if (path === "/shield") { const u = req.nextUrl.clone(); u.pathname = "/about/shield"; return NextResponse.rewrite(u); }
    if (isPublic) return NextResponse.next();
    return NextResponse.redirect(new URL(path + req.nextUrl.search, appUrl), 308);
  }
  // dash: 첫 화면은 대시보드, 소개 페이지는 aude.kr 로
  if (path === "/") return NextResponse.redirect(new URL("/dashboard", appUrl), 307);
  if (isPublic && path !== "/shield") return NextResponse.redirect(new URL(path + req.nextUrl.search, mkUrl), 308);
  return NextResponse.next();
}

function site(req: NextRequest, host: string) {
  if (!host) return NextResponse.next();
  const url = req.nextUrl.clone();
  url.pathname = `/serve/${host}${req.nextUrl.pathname}`;
  const headers = new Headers(req.headers);
  headers.set("x-aude-site", "1");
  headers.set("x-aude-path", req.nextUrl.pathname);
  return NextResponse.rewrite(url, { request: { headers } });
}

export const config = { matcher: ["/((?!_next/).*)"] };
