import { modrinth, detectLoader } from "@aude/core/minecraft";
import { route, requireServer } from "@/lib/http";

export const GET = route<{ id: string }>(async (req, { id }) => {
  const a = await requireServer(id, "plugins");
  const project = req.nextUrl.searchParams.get("project") ?? "";
  const all = req.nextUrl.searchParams.get("all") === "1";
  const loader = all ? undefined : a.server.mcLoader ?? (await detectLoader(a.server));
  const vs = await modrinth.versions(project, loader, req.nextUrl.searchParams.get("version") ?? undefined);
  return vs.slice(0, 50).map((v) => ({ id: v.id, name: v.name, version: v.version_number, gameVersions: v.game_versions, loaders: v.loaders, date: v.date_published }));
});
