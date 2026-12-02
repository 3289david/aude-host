import { z } from "zod";
import { modrinth } from "@aude/core/minecraft";
import { tunnelInstallPlugin } from "@aude/core/tunnels";
import { route, requireUser, body, rateLimit } from "@/lib/http";

/** 플러그인 검색 (Modrinth) */
export const GET = route<{ tid: string }>(async (req) => {
  await requireUser();
  const q = req.nextUrl.searchParams.get("q") ?? "";
  const r = await modrinth.search(q, { type: "plugin" });
  return r.hits.map((h) => ({ id: h.project_id, title: h.title, description: h.description, icon: h.icon_url, downloads: h.downloads }));
});

/** 플러그인 설치: 앱이 내 PC 의 plugins 폴더로 받는다 */
export const POST = route<{ tid: string }>(async (req, { tid }) => {
  const u = await requireUser();
  await rateLimit(`tunnel:plugin:${u.id}`, 30, 600);
  const b = await body(req, z.object({ projectId: z.string().max(64) }));
  return { result: await tunnelInstallPlugin(u.id, tid, b.projectId) };
});
