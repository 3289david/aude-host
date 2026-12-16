import { NextResponse } from "next/server";
import { db, t, eq } from "@aude/db";
import { certLogin, ssoRequiredFor } from "@aude/core/sso";
import { appUrl, accountsUrl } from "@aude/core/env";
import { safeEqual } from "@aude/core/security";
import { route, rateLimit } from "@/lib/http";
import { createSession, clientIp, SSO_ONLY } from "@/lib/session";
import { recordLogin } from "@/lib/auth";

/**
 * 인증서 로그인. 인증서 전용 주소(CERT_HOST, 예: cert.audest.kr)에서만 받는다.
 *  - Cloudflare mTLS: 관리형 변환 "TLS 클라이언트 인증 헤더 추가" 를 켜면 cf-cert-presented · cf-cert-fingerprint-sha256 이 온다 (CERT_VIA=cloudflare)
 *  - Caddy: tls client_auth 로 받고 X-Aude-Cert-Fingerprint 와 비밀 헤더 X-Aude-Cert-Secret 을 붙인다 (CERT_VIA=caddy)
 * 헤더는 이 주소로 들어온 요청에서만 믿는다.
 */
export const GET = route(async (req) => {
  await rateLimit(`cert-login:${await clientIp()}`, 30, 600);
  const host = (req.headers.get("host") ?? "").split(":")[0]!.toLowerCase();
  const fail = (m: string) => NextResponse.redirect(accountsUrl(`/login?error=${encodeURIComponent(m)}`));
  if (!process.env.CERT_HOST || host !== process.env.CERT_HOST.toLowerCase()) return fail("인증서 로그인 주소가 아니에요.");
  let fp = "";
  if (process.env.CERT_VIA === "caddy") {
    const secret = process.env.CERT_PROXY_SECRET ?? "";
    if (!secret || !safeEqual(req.headers.get("x-aude-cert-secret") ?? "", secret)) return fail("인증서를 확인하지 못했어요.");
    fp = req.headers.get("x-aude-cert-fingerprint") ?? "";
  } else {
    if (req.headers.get("cf-cert-presented") !== "true") return fail("브라우저가 인증서를 보내지 않았어요. 인증서를 설치했는지 확인해 주세요.");
    fp = req.headers.get("cf-cert-fingerprint-sha256") ?? "";
  }
  const userId = await certLogin(fp);
  if (!userId) return fail("등록되지 않은 인증서예요. 계정 › 보안에서 만든 인증서인지 확인해 주세요.");
  const u = await db.query.users.findFirst({ where: eq(t.users.id, userId) });
  if (!u || u.banned || u.deletedAt) return fail("이용할 수 없는 계정이에요.");
  if (await ssoRequiredFor(u.email)) return fail(SSO_ONLY);
  await createSession(userId);
  await recordLogin(userId, null, "cert");
  return NextResponse.redirect(appUrl("/workspaces"));
});
