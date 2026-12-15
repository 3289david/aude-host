import { introspect, OAuthError } from "@aude/core/identity";
import { oidc, oidcJson, readClient } from "@/lib/oidc";

/** 토큰이 아직 쓸 수 있는지 (비밀 키가 있는 앱만) */
export const POST = oidc(async (req) => {
  const { app, get } = await readClient(req);
  if (!app.secretHash) throw new OAuthError("invalid_client", "public clients cannot introspect", undefined, 401);
  return oidcJson(await introspect(app, get("token") ?? ""));
});
