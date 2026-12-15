import { NextResponse, type NextRequest } from "next/server";

/**
 * 호스트 나누기
 *  - audest.kr (MARKETING_URL): 로그인 없이 보는 곳. 랜딩, Audefend 소개, 블로그, 약관, 상태
 *  - dash.audest.kr (APP_URL): 로그인해서 관리하는 곳
 *  - accounts.audest.kr (ACCOUNTS_URL): 로그인 · 계정 · 다른 서비스의 로그인(Audest Identity)
 *  - domain.audest.kr (DOMAIN_URL): Audest Domains
 *  - business.audest.kr (BUSINESS_URL): 워크스페이스 · 기업 기능
 *  - 그 밖의 호스트: 사용자 웹사이트 (/serve)
 * MARKETING_URL 이 없으면 (로컬 개발) 한 호스트에서 전부 보여준다.
 */
const hostOf = (u: string | undefined) => { try { return u ? new URL(u).hostname.toLowerCase() : ""; } catch { return ""; } };
// 포트까지 포함한 호스트 (로컬에서 3000 / 3001 로 나눠 볼 때)
const hostPortOf = (u: string | undefined) => { try { return u ? new URL(u).host.toLowerCase() : ""; } catch { return ""; } };

// 개발 중에는 같은 와이파이의 다른 기기가 이 PC 의 IP(예: 192.168.0.5:3001)로 들어와도 보이게 한다
const DEV = process.env.NODE_ENV !== "production";
const isIp = (h: string) => /^\d{1,3}(\.\d{1,3}){3}$/.test(h);
const portOf = (u: string | undefined) => { try { return u ? new URL(u).port : ""; } catch { return ""; } };

function ownHosts(): Set<string> {
  const set = new Set(["localhost", "127.0.0.1", "[::1]"]);
  const app = hostOf(process.env.APP_URL ?? "http://localhost:3000"); if (app) set.add(app);
  const mk = hostOf(process.env.MARKETING_URL); if (mk) set.add(mk);
  for (const u of [process.env.ACCOUNTS_URL, process.env.DOMAIN_URL, process.env.BUSINESS_URL]) { const h = hostOf(u); if (h) set.add(h); }
  for (const h of (process.env.APP_HOSTS ?? "").split(",")) if (h.trim()) set.add(h.trim().toLowerCase());
  return set;
}

// 로그인 없이 보는 페이지 (audest.kr 에서 보여준다)
const PUBLIC = [/^\/$/, /^\/blog(\/|$)/, /^\/legal(\/|$)/, /^\/status(\/|$)/, /^\/about(\/|$)/, /^\/pricing$/, /^\/shield$/, /^\/faq$/, /^\/reviews$/, /^\/showcase$/, /^\/docs(\/|$)/, /^\/advisor$/];
// 두 호스트 모두에서 쓰는 것 (API, 이미지, 아이콘 등)
const SHARED = [/^\/api\//, /^\/r\//, /^\/tools(\/|$)/, /^\/og\//, /^\/img\//, /^\/video\//, /^\/models\//, /^\/download\//, /^\/serve\//, /^\/[^/]+\.(ico|svg|png|jpg|webp|txt|xml|webmanifest)$/];

// 주소마다 맡은 화면. 다른 주소로 들어오면 맡은 주소로 보낸다
const PRODUCTS = [
  { url: () => process.env.ACCOUNTS_URL, own: /^\/(login|register|forgot-password|reset-password|account|oauth|qr|\.well-known)(\/|$)/, home: null },
  { url: () => process.env.DOMAIN_URL, own: /^\/domains(\/|$)/, home: "/about/domains" },
  { url: () => process.env.BUSINESS_URL, own: /^\/workspaces(\/|$)/, home: "/about/business" },
];
/** 소셜 로그인은 쿠키를 심은 주소로 돌아와야 해서 늘 accounts 에서 한다 */
const SOCIAL = /^\/api\/auth\/(discord|google|github|kakao|naver|sso\/callback)(\/|$)/;

export function proxy(req: NextRequest) {
  const full = (req.headers.get("host") ?? "").toLowerCase();
  const host = full.split(":")[0]!;
  const path = req.nextUrl.pathname;
  const lan = DEV && isIp(host);
  if (!host || (!ownHosts().has(host) && !lan)) return site(req, host);
  // 손님 웹사이트 파일을 우리 도메인(audest.kr) 이름으로 보여주지 않는다 (/serve 는 손님 도메인에서만)
  if (path.startsWith("/serve/") || path === "/serve") return new NextResponse("Not found", { status: 404 });

  const mkUrl = process.env.MARKETING_URL, appUrl = process.env.APP_URL;
  const mk = hostPortOf(mkUrl);
  if (!mk || !appUrl) return NextResponse.next();
  const here = lan ? undefined : PRODUCTS.find((p) => p.url() && (full === hostPortOf(p.url()) || host === hostPortOf(p.url())));
  const acc = process.env.ACCOUNTS_URL;
  if (acc && !lan && req.method === "GET" && SOCIAL.test(path) && here !== PRODUCTS[0]) return go(new URL(path + req.nextUrl.search, acc), 307);
  if (SHARED.some((r) => r.test(path))) return NextResponse.next();
  const owner = lan ? undefined : PRODUCTS.find((p) => p.url() && p.own.test(path));
  if (owner && owner !== here) return go(new URL(path + req.nextUrl.search, owner.url()), 307);
  if (owner) return NextResponse.next();
  // 서비스 소개는 그 서비스의 첫 화면에서만 보여 준다 (/about/domains → domain.audest.kr/)
  const intro = lan ? undefined : PRODUCTS.find((p) => p.url() && p.home === path);
  if (intro) return go(new URL("/" + req.nextUrl.search, intro.url()), 307);
  if (here && path === "/") {
    if (!here.home) return go(new URL("/account", here.url()), 307);
    const u = req.nextUrl.clone(); u.pathname = here.home;
    const h = new Headers(req.headers); h.set("x-aude-pub", "1");
    return NextResponse.rewrite(u, { request: { headers: h } });
  }
  const isPublic = PUBLIC.some((r) => r.test(path));
  if (here) return go(new URL(path + req.nextUrl.search, isPublic ? mkUrl : appUrl), 307);

  // IP 로 들어오면 주소도 그 IP 로 보낸다
  const to = (u: URL) => { if (lan) u.hostname = host; return u; };
  if (full === mk || host === mk || (lan && full.split(":")[1] === portOf(mkUrl))) {
    // audest.kr/shield 는 Audefend 소개 페이지
    if (path === "/shield") { const u = req.nextUrl.clone(); u.pathname = `/about${path}`; return NextResponse.rewrite(u); }
    if (isPublic) return NextResponse.next();
    return go(to(new URL(path + req.nextUrl.search, appUrl)), 307);
  }
  // dash: 첫 화면은 대시보드, 소개 페이지(Audefend 포함)는 audest.kr 로
  if (path === "/") return go(to(new URL("/dashboard", appUrl)), 307);
  if (isPublic) return go(to(new URL(path + req.nextUrl.search, mkUrl)), 307);
  return NextResponse.next();
}

// 다른 호스트로 보낸다. 로컬(같은 localhost, 다른 포트)에선 Next 가 주소를 상대 경로로 바꿔서
// scripts/marketing-port.mjs 가 x-aude-location 으로 되돌린다
const go = (u: URL, status: number) => new NextResponse(null, { status, headers: { Location: u.toString(), "x-aude-location": u.toString() } });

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
