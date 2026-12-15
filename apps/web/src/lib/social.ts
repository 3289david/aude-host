import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { accountsUrl } from "@aude/core/env";
import { startOAuth, checkOAuthState, finishOAuthLogin } from "./oauth";

type Me = { id?: string; email?: string; verified: boolean; name?: string; avatar?: string };
type Conf = { env: string; authorize: string; token: string; me: string; scope?: string; read: (j: never) => Me };
/** 키를 넣으면 로그인 화면에 버튼이 나온다 */
const CONF: Record<"kakao" | "naver", Conf> = {
  kakao: {
    env: "KAKAO", authorize: "https://kauth.kakao.com/oauth/authorize", token: "https://kauth.kakao.com/oauth/token", me: "https://kapi.kakao.com/v2/user/me",
    read: (j: { id?: number; kakao_account?: { email?: string; is_email_valid?: boolean; is_email_verified?: boolean; profile?: { nickname?: string; profile_image_url?: string } } }) => ({
      id: j.id ? String(j.id) : undefined, email: j.kakao_account?.email, verified: !!j.kakao_account?.is_email_valid && !!j.kakao_account.is_email_verified,
      name: j.kakao_account?.profile?.nickname, avatar: j.kakao_account?.profile?.profile_image_url?.replace(/^http:/, "https:"),
    }),
  },
  naver: {
    env: "NAVER", authorize: "https://nid.naver.com/oauth2.0/authorize", token: "https://nid.naver.com/oauth2.0/token", me: "https://openapi.naver.com/v1/nid/me",
    // 네이버 계정에는 확인하지 않은 다른 메일을 적어 둘 수 있어서 @naver.com 만 본인 메일로 본다
    read: (j: { response?: { id?: string; email?: string; name?: string; nickname?: string; profile_image?: string } }) => ({
      id: j.response?.id, email: j.response?.email, verified: !!j.response?.email?.toLowerCase().endsWith("@naver.com"), name: j.response?.nickname ?? j.response?.name, avatar: j.response?.profile_image,
    }),
  },
};
export type Social = keyof typeof CONF;
const keys = (p: Social) => ({ id: process.env[`${CONF[p].env}_CLIENT_ID`], secret: process.env[`${CONF[p].env}_CLIENT_SECRET`] });
export const socialOn = (p: Social) => !!keys(p).id && !!keys(p).secret;
const cb = (p: Social) => accountsUrl(`/api/auth/${p}/callback`);

export async function socialStart(p: Social, req: NextRequest) {
  if (!socialOn(p)) return NextResponse.redirect(accountsUrl("/login?error=oauth_disabled"));
  return startOAuth(p, req.nextUrl.searchParams.get("next"), (state) => `${CONF[p].authorize}?${new URLSearchParams({ client_id: keys(p).id!, redirect_uri: cb(p), response_type: "code", state })}`);
}
export async function socialFinish(p: Social, req: NextRequest) {
  const sp = req.nextUrl.searchParams, code = sp.get("code"), state = sp.get("state") ?? "";
  const next = await checkOAuthState(p, state);
  if (!next || !code || !socialOn(p)) return NextResponse.redirect(accountsUrl("/login?error=oauth_state"));
  const tok = await fetch(CONF[p].token, {
    method: "POST", signal: AbortSignal.timeout(10_000),
    body: new URLSearchParams({ grant_type: "authorization_code", client_id: keys(p).id!, client_secret: keys(p).secret!, code, state, redirect_uri: cb(p) }),
  }).then((r) => r.json() as Promise<{ access_token?: string }>).catch(() => ({ access_token: undefined }));
  if (!tok.access_token) return NextResponse.redirect(accountsUrl("/login?error=oauth_token"));
  const me = CONF[p].read((await fetch(CONF[p].me, { headers: { Authorization: `Bearer ${tok.access_token}` }, signal: AbortSignal.timeout(10_000) }).then((r) => r.json()).catch(() => ({}))) as never);
  if (!me.id) return NextResponse.redirect(accountsUrl("/login?error=oauth_token"));
  return finishOAuthLogin({ provider: p, providerId: me.id, email: me.email ?? null, emailVerified: me.verified, name: me.name ?? me.email?.split("@")[0] ?? "", avatar: me.avatar }, next);
}
