import { NextResponse, type NextRequest } from "next/server";

/**
 * 호스트 나누기. 원칙: 한 서비스를 쓰는 동안에는 주소가 바뀌지 않는다.
 *  - audest.kr (MARKETING_URL): 로그인 없이 보는 곳. 랜딩, Audefend 소개, 블로그, 약관, 상태
 *  - dash.audest.kr (APP_URL): 서버와 저장소 관리 (S3 API 는 s3.audest.kr 의 다른 서버)
 *  - accounts.audest.kr (ACCOUNTS_URL): 로그인 · 계정 · 다른 서비스의 로그인(Audest Identity)
 *  - domain.audest.kr (DOMAIN_URL): 도메인 (소개와 관리)
 *  - business.audest.kr (BUSINESS_URL): Audest Business 소개와 도입 문의
 *  - business-dash.audest.kr (BUSINESS_DASH_URL): 문의해서 계약한 회사의 관리 화면. 보통 팀의 워크스페이스는 dash 에서
 *  - status.audest.kr (STATUS_URL): 서비스 상태와 서버마다의 상태 페이지
 *  - docs.audest.kr (DOCS_URL): 사용 가이드 · 자주 묻는 질문 · API 문서. 글 주소는 docs.audest.kr/글이름
 *  - api.audest.kr (API_URL): 공개 API 와 밖에서 부르는 웹훅만
 *  - 그 밖의 호스트: 사용자 웹사이트 (/serve)
 * 주문 · 포인트 · 고객지원 · 약관은 어느 서비스에서든 그 주소 그대로 열린다.
 * MARKETING_URL 이 없으면 한 호스트에서 전부 보여준다.
 */
const hostOf = (u: string | undefined) => { try { return u ? new URL(u).hostname.toLowerCase() : ""; } catch { return ""; } };
// 포트까지 포함한 호스트 (로컬에서 3000 ~ 3007 으로 나눠 볼 때)
const hostPortOf = (u: string | undefined) => { try { return u ? new URL(u).host.toLowerCase() : ""; } catch { return ""; } };

// 개발 중에는 같은 와이파이의 다른 기기가 이 PC 의 IP(예: 192.168.0.5:3001)로 들어와도 보이게 한다
const DEV = process.env.NODE_ENV !== "production";
const isIp = (h: string) => /^\d{1,3}(\.\d{1,3}){3}$/.test(h);
const portOf = (u: string | undefined) => { try { return u ? new URL(u).port : ""; } catch { return ""; } };

/** map.audest.kr/이름 → 지도, link.audest.kr/코드 → 화이트리스트 등록 */
const mapBase = () => process.env.MAP_URL || (process.env.NODE_ENV === "production" ? "https://map.audest.kr" : "");
const linkBase = () => process.env.LINK_URL || (process.env.NODE_ENV === "production" ? "https://link.audest.kr" : "");

const appUrlOf = () => process.env.APP_URL ?? "https://dash.audest.kr";

function ownHosts(): Set<string> {
  const set = new Set<string>();
  const e = process.env;
  for (const u of [e.APP_URL ?? "https://dash.audest.kr", e.MARKETING_URL, e.ACCOUNTS_URL, e.DOMAIN_URL, e.BUSINESS_URL, e.BUSINESS_DASH_URL, e.API_URL, e.DOCS_URL, e.STATUS_URL, mapBase(), linkBase()]) { const h = hostOf(u); if (h) set.add(h); }
  for (const h of (e.APP_HOSTS ?? "").split(",")) if (h.trim()) set.add(h.trim().toLowerCase());
  return set;
}

// 로그인 없이 보는 페이지 (audest.kr 에서 보여준다)
const PUBLIC = [/^\/$/, /^\/blog(\/|$)/, /^\/notice(\/|$)/, /^\/legal(\/|$)/, /^\/status(\/|$)/, /^\/about(\/|$)/, /^\/pricing$/, /^\/shield$/, /^\/faq$/, /^\/reviews$/, /^\/showcase$/, /^\/trial$/, /^\/brand$/, /^\/docs(\/|$)/, /^\/advisor$/, /^\/ai$/];
// 모든 호스트에서 쓰는 것 (화면이 부르는 API, 이미지, 아이콘 등)
const SHARED = [/^\/api\//, /^\/r\//, /^\/tools(\/|$)/, /^\/og\//, /^\/img\//, /^\/audio\//, /^\/video\//, /^\/models\//, /^\/download\//, /^\/serve\//, /^\/[^/]+\.(ico|svg|png|jpg|webp|txt|xml|webmanifest)$/];
/** 어느 서비스에서든 주소를 바꾸지 않고 여는 화면 */
const COMMON = /^\/(orders|points|support|legal)(\/|$)/;

/** docs 주소에서 열면 안 되는 관리 화면 (글 이름과 겹치는 points · order 는 글로 본다) */
const APP_PAGE = /^\/(dashboard|servers|support|admin|event|sites|phone)$/;

type Product = { id: string; url: () => string | undefined; own: RegExp; more?: RegExp; home?: string; start?: string; /** 같은 화면이 dash 에도 있어서, 다른 주소에서 이쪽으로 보내지 않는다 */ only?: boolean };
const WS = /^\/workspaces(\/|$)/, NONE = /^$/;
const products = (): Product[] => [
  { id: "account", url: () => process.env.ACCOUNTS_URL, own: /^\/(login|register|forgot-password|reset-password|account|oauth|qr|\.well-known)(\/|$)/, start: "/account" },
  { id: "domains", url: () => process.env.DOMAIN_URL, own: /^\/domains(\/|$)/, home: "/about/domains" },
  { id: "business", url: () => process.env.BUSINESS_URL, own: NONE, home: "/about/business" },
  { id: "docs", url: () => process.env.DOCS_URL, own: /^\/(docs|faq)(\/|$)/, home: "/docs" },
  // 첫 화면이 전체 상태, /status/이름 은 서버 하나의 상태 페이지
  { id: "status", url: () => process.env.STATUS_URL, own: /^\/status\/[^/]+/, home: "/status" },
  // 워크스페이스의 서버와 도메인도 기업 화면 안에서 연다
  { id: "business", url: () => process.env.BUSINESS_DASH_URL, own: WS, more: /^\/(servers|domains)\/[^/]+/, start: "/workspaces", only: true },
];
/** 소셜 로그인은 쿠키를 심은 주소로 돌아와야 해서 늘 accounts 에서 한다 */
const SOCIAL = /^\/api\/auth\/(discord|google|github|kakao|naver|minecraft|sso\/callback|sso\/saml)(\/|$)/;

export function proxy(req: NextRequest) {
  const full = (req.headers.get("host") ?? "").toLowerCase();
  const host = full.split(":")[0]!;
  const path = req.nextUrl.pathname;
  const lan = DEV && isIp(host);
  if (!host || (!ownHosts().has(host) && !lan)) return site(req, host);
  const is = (u: string | undefined) => { const h = hostPortOf(u); return !!h && (full === h || host === h); };
  if (!lan && is(process.env.API_URL)) return apiHost(req, path);
  // 짧은 공유 주소: 화면이 부르는 API · 이미지는 그대로, 나머지 /이름 은 지도 · 등록 화면으로
  for (const [base, to] of [[mapBase(), "/map"], [linkBase(), "/join"]] as const) {
    if (!base || !is(base)) continue;
    if (SHARED.some((r) => r.test(path)) || path.startsWith("/_next/")) return NextResponse.next();
    const name = path.replace(/^\/+|\/+$/g, "");
    if (!name || name.includes("/")) return NextResponse.redirect(process.env.MARKETING_URL || appUrlOf());
    const u = req.nextUrl.clone(); u.pathname = `${to}/${name}`;
    return NextResponse.rewrite(u);
  }
  // 손님 웹사이트 파일을 우리 도메인(audest.kr) 이름으로 보여주지 않는다 (/serve 는 손님 도메인에서만)
  if (path.startsWith("/serve/") || path === "/serve") return new NextResponse("Not found", { status: 404 });

  // 화면이 지금 주소를 알 수 있게 (밖에서 보낸 같은 이름의 헤더는 덮어쓴다)
  const pass = (from?: string, pub = false, to?: URL) => {
    const h = new Headers(req.headers); h.set("x-aude-at", path); if (pub) h.set("x-aude-pub", "1"); else h.delete("x-aude-pub");
    const r = to ? NextResponse.rewrite(to, { request: { headers: h } }) : NextResponse.next({ request: { headers: h } });
    // 계정 화면의 "돌아가기" 가 쓴다
    if (from && req.cookies.get("aude_from")?.value !== from) r.cookies.set("aude_from", from, { path: "/", sameSite: "lax", maxAge: 86400, domain: parentDomain() });
    return r;
  };
  const mkUrl = process.env.MARKETING_URL, appUrl = process.env.APP_URL;
  const mk = hostPortOf(mkUrl);
  if (!mk || !appUrl) return pass();
  const all = products();
  const here = lan ? undefined : all.find((p) => is(p.url()));
  const acc = process.env.ACCOUNTS_URL;
  if (acc && !lan && req.method === "GET" && SOCIAL.test(path) && here?.id !== "account") return go(new URL(path + req.nextUrl.search, acc), 307);
  if (SHARED.some((r) => r.test(path))) return NextResponse.next();

  if (here?.id === "docs") {
    // docs.audest.kr/글이름 으로 짧게 보여 준다. 예전 주소(/docs/글이름)는 짧은 주소로
    if (/^\/docs(\/|$)/.test(path)) return go(new URL((path.slice(5) || "/") + req.nextUrl.search, here.url()), 307);
    if (path === "/faq" || /^\/legal(\/|$)/.test(path)) return pass(undefined, true);
    if (path === "/" || /^\/[a-z0-9-]+$/.test(path) && (/^\/(storage|domains)$/.test(path) || !all.some((p) => p.own.test(path))) && !PUBLIC.some((r) => r.test(path)) && !APP_PAGE.test(path)) {
      const u = req.nextUrl.clone(); u.pathname = path === "/" ? "/docs" : `/docs${path}`;
      return pass(undefined, true, u);
    }
  } else if (here) {
    const from = here.id === "account" ? undefined : here.id;
    if (here.own.test(path) || here.more?.test(path) || COMMON.test(path)) return pass(from);
    if (path === "/") {
      if (here.start) return go(new URL(here.start, here.url()), 307);
      const u = req.nextUrl.clone(); u.pathname = here.home!;
      return pass(from, true, u);
    }
  }
  const owner = lan ? undefined : all.find((p) => p.url() && !p.only && p.own.test(path));
  if (owner) return go(new URL((owner.id === "docs" ? path.replace(/^\/docs(?=\/|$)/, "") || "/" : path) + req.nextUrl.search, owner.url()), 307);
  // 서비스 소개는 그 서비스의 첫 화면에서만 보여 준다 (/about/domains → domain.audest.kr/)
  const intro = lan ? undefined : all.find((p) => p.url() && p.home === path);
  if (intro) return go(new URL("/" + req.nextUrl.search, intro.url()), 307);
  const isPublic = PUBLIC.some((r) => r.test(path));
  if (here) return go(new URL(path + req.nextUrl.search, isPublic ? mkUrl : appUrl), 307);

  // IP 로 들어오면 주소도 그 IP 로 보낸다
  const to = (u: URL) => { if (lan) u.hostname = host; return u; };
  if (full === mk || host === mk || (lan && full.split(":")[1] === portOf(mkUrl))) {
    // audest.kr/shield 는 Audefend 소개 페이지
    if (path === "/shield") { const u = req.nextUrl.clone(); u.pathname = `/about${path}`; return pass(undefined, false, u); }
    if (isPublic) return pass();
    return go(to(new URL(path + req.nextUrl.search, appUrl)), 307);
  }
  // dash: 첫 화면은 대시보드(AI 채팅), 소개 페이지(Audefend 포함)는 audest.kr 로
  if (path === "/") return go(to(new URL("/dashboard", appUrl)), 307);
  if (isPublic && !COMMON.test(path)) return go(to(new URL(path + req.nextUrl.search, mkUrl)), 307);
  return pass(lan ? undefined : "servers");
}

/** 로그인 쿠키처럼 서비스끼리 나눠 쓰는 쿠키의 도메인 */
function parentDomain(): string | undefined {
  const mk = hostOf(process.env.MARKETING_URL);
  return mk && hostOf(process.env.APP_URL).endsWith(`.${mk}`) ? mk : undefined;
}

/** api.audest.kr: 토큰으로 부르는 공개 API(/v1) · SCIM · 밖에서 오는 웹훅만. 로그인 쿠키를 쓰는 화면용 API 는 열지 않는다 */
function apiHost(req: NextRequest, path: string) {
  const p = path.replace(/^\/api(?=\/)/, "");
  if (/^\/(v1|webhooks|scim)\//.test(p) || /^\/(phone\/(voice|sms|kat)|mail\/inbound|ddns\/update|mcp|telegram\/manage)$/.test(p)) {
    const u = req.nextUrl.clone(); u.pathname = `/api${p}`;
    const h = new Headers(req.headers); h.delete("cookie");
    return NextResponse.rewrite(u, { request: { headers: h } });
  }
  if (path === "/" && process.env.MARKETING_URL) return go(new URL(process.env.DOCS_URL ? "/api" : "/docs/api", process.env.DOCS_URL || process.env.MARKETING_URL), 307);
  return NextResponse.json({ error: "없는 API 주소예요. docs.audest.kr/api 에서 주소를 확인해 주세요." }, { status: 404 });
}

// 다른 호스트로 보낸다. 한 호스트에 포트만 다르면 Next 가 주소를 상대 경로로 바꿔서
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
