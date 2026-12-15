import { z } from "zod";
import { appDetail, updateApp, deleteApp, rotateSecret, setAppUser } from "@aude/core/identity";
import { route, requireUser, body, bad } from "@/lib/http";

const wrap = async <T,>(fn: () => Promise<T>) => { try { return await fn(); } catch (e) { throw bad(e instanceof Error ? e.message : "실패했어요."); } };
const uris = z.array(z.string().max(500)).max(20).optional();
export const GET = route<{ appId: string }>(async (_req, { appId }) => { const u = await requireUser(); return wrap(() => appDetail(appId, u)); });
export const PATCH = route<{ appId: string }>(async (req, { appId }) => {
  const u = await requireUser();
  const b = await body(req, z.object({
    name: z.string().max(60).optional(), logoUrl: z.string().max(500).nullable().optional(), brandColor: z.string().max(7).nullable().optional(), redirectUris: uris, logoutUris: uris,
    backchannelUri: z.string().max(500).nullable().optional(), scopes: z.array(z.string().max(30)).max(10).optional(), accessMode: z.enum(["MEMBERS", "ASSIGNED", "ANYONE"]).optional(),
    accessTtl: z.number().optional(), refreshTtl: z.number().optional(), sandbox: z.boolean().optional(), enabled: z.boolean().optional(),
  }));
  await wrap(() => updateApp(appId, u, b));
  return { ok: true };
});
export const DELETE = route<{ appId: string }>(async (_req, { appId }) => { const u = await requireUser(); await wrap(() => deleteApp(appId, u)); return { ok: true }; });
/** 비밀 키 다시 만들기 · 사람마다 역할 주기 */
export const POST = route<{ appId: string }>(async (req, { appId }) => {
  const u = await requireUser();
  const b = await body(req, z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("secret") }),
    z.object({ kind: z.literal("user"), email: z.string().max(200), role: z.string().max(40), blocked: z.boolean().optional(), remove: z.boolean().optional() }),
  ]));
  return wrap(async () => (b.kind === "secret" ? rotateSecret(appId, u) : (await setAppUser(appId, u, b), { ok: true })));
});
