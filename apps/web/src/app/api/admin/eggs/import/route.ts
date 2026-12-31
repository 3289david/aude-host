import { z } from "zod";
import { db, t } from "@aude/db";
import { ptero } from "@aude/core/pterodactyl";
import { route, requireAdminArea, body } from "@/lib/http";

/** Pterodactyl 패널의 nest/egg 목록 */
export const GET = route(async () => {
  await requireAdminArea("nodes");
  const nests = await ptero.listNests();
  const out = [];
  for (const n of nests) {
    const eggs = await ptero.listEggs(n.id);
    out.push({ nestId: n.id, nest: n.name, eggs: eggs.map((e) => ({ id: e.id, name: e.name, description: e.description, dockerImages: e.docker_images })) });
  }
  return out;
});

/** "nodejs generic" → "Node.js" */
const NICE: Record<string, string> = { nodejs: "Node.js", "node.js": "Node.js", node: "Node.js", python: "Python", bun: "Bun", java: "Java", rust: "Rust" };
const eggName = (n: string) => { const v = n.replace(/[\s_(-]+generic\)?\s*$/i, "").trim() || n; return NICE[v.toLowerCase()] ?? v; };

/** egg 를 상품 템플릿으로 가져오기 */
export const POST = route(async (req) => {
  await requireAdminArea("nodes");
  const b = await body(req, z.object({ nestId: z.number().int(), eggId: z.number().int(), category: z.enum(["MINECRAFT", "DISCORD_BOT", "TELEGRAM_BOT", "GAME", "APP", "DATABASE", "LAVALINK", "VOICE", "GENERAL"]), variant: z.string().max(40), allowCustomImage: z.boolean().default(false) }));
  const e = await ptero.getEgg(b.nestId, b.eggId);
  const environment: Record<string, string> = {};
  for (const v of e.relationships?.variables?.data ?? []) environment[v.attributes.env_variable] = v.attributes.default_value ?? "";
  const [row] = await db.insert(t.eggs).values({ name: eggName(e.name), description: e.description, category: b.category, variant: b.variant, pteroNestId: b.nestId || null, pteroEggId: b.eggId, dockerImage: e.docker_image || Object.values(e.docker_images)[0] || null, startup: e.startup, environment, allowCustomImage: b.allowCustomImage }).returning();
  return row;
});
