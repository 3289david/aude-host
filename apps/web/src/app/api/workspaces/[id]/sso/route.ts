import { z } from "zod";
import { ssoSettings, saveSso, saveSsoRoles, verifySsoDomain, enableSso } from "@aude/core/sso";
import { route, requireUser, body, bad } from "@/lib/http";

const wrap = async <T,>(fn: () => Promise<T>) => { try { return await fn(); } catch (e) { throw bad(e instanceof Error ? e.message : "실패했어요."); } };

export const GET = route<{ id: string }>(async (_req, { id }) => {
  const u = await requireUser();
  return wrap(() => ssoSettings(id, u));
});

/** 저장 */
export const PUT = route<{ id: string }>(async (req, { id }) => {
  const u = await requireUser();
  const b = await body(req, z.object({
    protocol: z.enum(["oidc", "saml"]).default("oidc"), emailDomain: z.string().max(253),
    issuer: z.string().max(500).optional(), clientId: z.string().max(300).optional(), clientSecret: z.string().max(500).optional(),
    metadata: z.string().max(200_000).optional(), entryPoint: z.string().max(1000).optional(), cert: z.string().max(20_000).optional(),
  }));
  await wrap(() => saveSso(id, u, b));
  return { ok: true };
});

/** 회사 도메인 확인 (DNS TXT) */
export const POST = route<{ id: string }>(async (_req, { id }) => {
  const u = await requireUser();
  await wrap(() => verifySsoDomain(id, u));
  return { ok: true };
});

/** 켜기 · 끄기, 또는 역할 매핑 */
export const PATCH = route<{ id: string }>(async (req, { id }) => {
  const u = await requireUser();
  const b = await body(req, z.union([z.object({ enabled: z.boolean() }), z.object({ defaultRole: z.enum(["ADMIN", "MEMBER", "BILLING", "VIEWER"]), groupRoles: z.record(z.string().max(200), z.enum(["ADMIN", "MEMBER", "BILLING", "VIEWER"])) })]));
  await wrap(() => "enabled" in b ? enableSso(id, u, b.enabled) : saveSsoRoles(id, u, b));
  return { ok: true };
});
