import "server-only";
import { accountsUrl } from "@aude/core/env";

/**
 * 마인크래프트 계정 확인: Microsoft 로그인 → Xbox → 마인크래프트 프로필.
 * 이름과 UUID 만 읽고 토큰은 저장하지 않는다.
 * 켜려면 MICROSOFT_CLIENT_ID · MICROSOFT_CLIENT_SECRET (Azure 앱 등록 + 마인크래프트 API 사용 승인).
 */
const conf = () => ({ id: process.env.MICROSOFT_CLIENT_ID, secret: process.env.MICROSOFT_CLIENT_SECRET });
export const minecraftOn = () => !!conf().id && !!conf().secret;
const callback = () => accountsUrl("/api/auth/minecraft/callback");
const BASE = "https://login.microsoftonline.com/consumers/oauth2/v2.0";

export function authorizeUrl(state: string) {
  return `${BASE}/authorize?${new URLSearchParams({ client_id: conf().id!, response_type: "code", redirect_uri: callback(), scope: "XboxLive.signin", state, prompt: "select_account" })}`;
}

const wait = () => AbortSignal.timeout(10_000);
async function post<T>(url: string, body: unknown): Promise<{ status: number; json: T }> {
  const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json", accept: "application/json" }, body: JSON.stringify(body), signal: wait() });
  return { status: r.status, json: (await r.json().catch(() => ({}))) as T };
}

type Xbl = { Token: string; DisplayClaims: { xui: { uhs: string; gtg?: string }[] }; XErr?: number };

async function userToken(code: string): Promise<string> {
  const r = await fetch(`${BASE}/token`, {
    method: "POST", signal: wait(),
    body: new URLSearchParams({ client_id: conf().id!, client_secret: conf().secret!, code, grant_type: "authorization_code", redirect_uri: callback() }),
  });
  const ms = (await r.json().catch(() => ({}))) as { access_token?: string };
  if (!ms.access_token) throw new Error("로그인을 확인하지 못했어요. 다시 해 주세요.");
  const xbl = await post<Xbl>("https://user.auth.xboxlive.com/user/authenticate", {
    Properties: { AuthMethod: "RPS", SiteName: "user.auth.xboxlive.com", RpsTicket: `d=${ms.access_token}` }, RelyingParty: "http://auth.xboxlive.com", TokenType: "JWT",
  });
  if (!xbl.json.Token) throw new Error("Xbox 계정을 확인하지 못했어요. 다시 해 주세요.");
  return xbl.json.Token;
}

async function xsts(token: string, party: string) {
  const r = await post<Xbl>("https://xsts.auth.xboxlive.com/xsts/authorize", { Properties: { SandboxId: "RETAIL", UserTokens: [token] }, RelyingParty: party, TokenType: "JWT" });
  if (r.json.XErr === 2148916233) throw new Error("이 계정에는 Xbox 프로필이 없어요. 마인크래프트를 하는 계정으로 로그인해 주세요.");
  if (r.json.XErr === 2148916238) throw new Error("미성년자 계정은 보호자의 Microsoft 가족 그룹에 들어 있어야 해요.");
  const me = r.json.DisplayClaims?.xui?.[0];
  if (!r.json.Token || !me) throw new Error("Xbox 계정을 확인하지 못했어요. 다시 해 주세요.");
  return { token: r.json.Token, ...me };
}

/** 자바: 닉네임과 UUID, 베드락: Xbox 게이머태그 */
export async function minecraftProfile(code: string, edition: "java" | "bedrock"): Promise<{ name: string; uuid: string | null }> {
  const user = await userToken(code);
  if (edition === "bedrock") {
    const x = await xsts(user, "http://xboxlive.com");
    if (!x.gtg) throw new Error("게이머태그를 읽지 못했어요. 다시 해 주세요.");
    return { name: x.gtg, uuid: null };
  }
  const x = await xsts(user, "rp://api.minecraftservices.com/");
  const mc = await post<{ access_token?: string }>("https://api.minecraftservices.com/authentication/login_with_xbox", { identityToken: `XBL3.0 x=${x.uhs};${x.token}` });
  if (!mc.json.access_token) { console.error("[minecraft-auth] login_with_xbox", mc.status); throw new Error("마인크래프트 계정을 확인하지 못했어요. 잠시 뒤 다시 해 주세요."); }
  const r = await fetch("https://api.minecraftservices.com/minecraft/profile", { headers: { authorization: `Bearer ${mc.json.access_token}` }, signal: wait() });
  const p = (await r.json().catch(() => ({}))) as { id?: string; name?: string };
  if (!p.id || !p.name) throw new Error("이 계정에는 마인크래프트 자바 에디션이 없어요.");
  return { name: p.name, uuid: p.id.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5") };
}
