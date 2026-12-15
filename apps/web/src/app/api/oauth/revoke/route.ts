import { revokeToken } from "@aude/core/identity";
import { oidc, oidcJson, preflight, readClient } from "@/lib/oidc";

export const POST = oidc(async (req) => {
  const { app, get } = await readClient(req);
  await revokeToken(app, get("token") ?? "");
  return oidcJson({});
});
export const OPTIONS = preflight;
