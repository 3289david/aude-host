import { z } from "zod";
import * as F from "@aude/core/freeSites";
import { route, requireVerifiedUser, requireUser, body, rateLimit } from "@/lib/http";
import { run } from "@/lib/run";

/** 무료 웹사이트 목록. ?id= 는 그 사이트의 파일, ?id=&key= 는 글 파일 내용 */
export const GET = route(async (req) => {
  const u = await requireUser(), id = req.nextUrl.searchParams.get("id"), key = req.nextUrl.searchParams.get("key");
  if (id && key) return run(async () => ({ text: await F.readFreeSiteFile(u.id, id, key) }));
  if (id) return run(() => F.freeSiteFiles(u.id, id));
  return { bases: F.freeSiteBases(), max: F.FREE_SITES_PER_USER, sites: (await F.listFreeSites(u.id)).map(({ recordId: _, ...s }) => s) };
});
export const POST = route(async (req) => {
  const u = await requireVerifiedUser();
  await rateLimit(`web-site:${u.id}`, 10, 3600);
  const b = await body(req, z.object({ name: z.string().max(40), base: z.string().max(60).optional(), spa: z.boolean().optional() }));
  return run(() => F.createFreeSite(u.id, b));
});
const id = z.string().max(60), key = z.string().min(1).max(1024);
const Act = z.discriminatedUnion("do", [
  z.object({ do: z.literal("upload"), id, keys: z.array(key).min(1).max(100) }),
  z.object({ do: z.literal("write"), id, key, text: z.string().max(600_000) }),
  z.object({ do: z.literal("remove"), id, keys: z.array(key).min(1).max(1000) }),
  z.object({ do: z.literal("home"), id, key }),
  z.object({ do: z.literal("spa"), id, on: z.boolean() }),
]);
/** 사이트 안의 일: 올릴 주소 받기 · 고치기 · 지우기 · 첫 화면 정하기 */
export const PATCH = route(async (req) => {
  const u = (await requireVerifiedUser()).id;
  await rateLimit(`web-site-act:${u}`, 600, 600);
  const b = await body(req, Act);
  return run(async () => {
    switch (b.do) {
      case "upload": return { urls: await F.freeSiteUploadUrls(u, b.id, b.keys) };
      case "write": await F.writeFreeSiteFile(u, b.id, b.key, b.text); break;
      case "remove": await F.removeFreeSiteFiles(u, b.id, b.keys); break;
      case "home": await F.makeFreeSiteHome(u, b.id, b.key); break;
      case "spa": await F.setFreeSiteSpa(u, b.id, b.on); break;
    }
    return { ok: true };
  });
});
export const DELETE = route(async (req) => {
  const u = await requireUser();
  const b = await body(req, z.object({ id: z.string() }));
  await run(() => F.deleteFreeSite(u.id, b.id));
  return { ok: true };
});
