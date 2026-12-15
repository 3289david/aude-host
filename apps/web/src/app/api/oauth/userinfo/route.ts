import { userinfo } from "@aude/core/identity";
import { oidc, oidcJson, preflight } from "@/lib/oidc";

const handler = oidc(async (req) => oidcJson(await userinfo(/^Bearer (.+)$/i.exec(req.headers.get("authorization") ?? "")?.[1] ?? "")));
export const GET = handler;
export const POST = handler;
export const OPTIONS = preflight;
