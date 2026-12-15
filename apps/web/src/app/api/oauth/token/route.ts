import { exchangeCode, refreshTokens, OAuthError } from "@aude/core/identity";
import { oidc, oidcJson, preflight, readClient } from "@/lib/oidc";

export const POST = oidc(async (req) => {
  const { app, get } = await readClient(req);
  const type = get("grant_type");
  if (type === "authorization_code") return oidcJson(await exchangeCode(app, get("code") ?? "", get("redirect_uri") ?? "", get("code_verifier")));
  if (type === "refresh_token") return oidcJson(await refreshTokens(app, get("refresh_token") ?? ""));
  throw new OAuthError("unsupported_grant_type", "use authorization_code or refresh_token");
});
export const OPTIONS = preflight;
