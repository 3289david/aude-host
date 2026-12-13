import { z } from "zod";
import { ssoSettings, saveSso, verifySsoDomain, enableSso } from "@aude/core/sso";
import { route, requireUser, body, bad } from "@/lib/http";

const wrap = async <T,>(fn: () => Promise<T>) => { try { return await fn(); } catch (e) { throw bad(e instanceof Error ? e.message : "실패했어요."); } };

export const GET = route<{ id: string }>(async (_req, { id }) => {
  const u = await requireUser();
  return wrap(() => ssoSettings(id, u));
});

/** 저장 */
export const PUT = route<{ id: string }>(async (req, { id }) => {
  const u = await requireUser();
  const b = await body(req, z.object({ issuer: z.string().url().max(300), clientId: z.string().min(1).max(300), clientSecret: z.string().max(500).optional(), emailDomain: z.string().max(253) }));
  await wrap(() => saveSso(id, u, b));
  return { ok: true };
});

/** 회사 도메인 확인 (DNS TXT) */
export const POST = route<{ id: string }>(async (_req, { id }) => {
  const u = await requireUser();
  await wrap(() => verifySsoDomain(id, u));
  return { ok: true };
});

/** 켜기 · 끄기 */
export const PATCH = route<{ id: string }>(async (req, { id }) => {
  const u = await requireUser();
  const b = await body(req, z.object({ enabled: z.boolean() }));
  await wrap(() => enableSso(id, u, b.enabled));
  return { ok: true };
});
