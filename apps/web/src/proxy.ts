import { NextResponse, type NextRequest } from "next/server";

// 우리 사이트(대시보드)가 아닌 호스트로 들어온 요청은 사용자 웹사이트로 넘긴다
function ownHosts(): Set<string> {
  const set = new Set(["localhost", "127.0.0.1", "[::1]"]);
  try { set.add(new URL(process.env.APP_URL ?? "http://localhost:3000").hostname); } catch { /* 잘못된 APP_URL */ }
  for (const h of (process.env.APP_HOSTS ?? "").split(",")) if (h.trim()) set.add(h.trim().toLowerCase());
  return set;
}

export function proxy(req: NextRequest) {
  const host = (req.headers.get("host") ?? "").split(":")[0]!.toLowerCase();
  if (!host || ownHosts().has(host)) return NextResponse.next();
  const url = req.nextUrl.clone();
  url.pathname = `/serve/${host}${req.nextUrl.pathname}`;
  const headers = new Headers(req.headers);
  headers.set("x-aude-site", "1");
  headers.set("x-aude-path", req.nextUrl.pathname);
  return NextResponse.rewrite(url, { request: { headers } });
}

export const config = { matcher: ["/((?!_next/).*)"] };
