import { modrinth, detectLoader } from "@aude/core/minecraft";
import { ops } from "@aude/core/serverOps";
import { route, requireServer } from "@/lib/http";

/** 검색 (?q=) 또는 설치된 목록 (?installed=1) */
export const GET = route<{ id: string }>(async (req, { id }) => {
  const a = await requireServer(id, "plugins");
  const loader = a.server.mcLoader ?? (await detectLoader(a.server));
  const modded = ["fabric", "forge", "neoforge", "quilt"].includes(loader);
  if (req.nextUrl.searchParams.get("installed")) {
    const list = await ops.files.list(a.server, modded ? "/mods" : "/plugins").catch(() => []);
    return { loader, installed: list.filter((f) => f.is_file && f.name.endsWith(".jar")).map((f) => ({ name: f.name, size: f.size })) };
  }
  const type = (req.nextUrl.searchParams.get("type") as "plugin" | "mod" | "datapack" | "modpack" | null) ?? (modded ? "mod" : "plugin");
  const r = await modrinth.search(req.nextUrl.searchParams.get("q") ?? "", { loader: type === "datapack" || type === "modpack" ? undefined : loader === "purpur" || loader === "spigot" ? loader : loader, gameVersion: req.nextUrl.searchParams.get("version") ?? undefined, type, offset: Number(req.nextUrl.searchParams.get("offset") ?? 0) });
  return { loader, ...r };
});
