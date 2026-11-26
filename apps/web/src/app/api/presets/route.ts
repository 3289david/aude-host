import { z } from "zod";
import { db, t, eq, desc, and } from "@aude/db";
import { generatePresetThumbnail } from "@aude/core/pluginMaker";
import { DOCKER_IMAGE_RE } from "@aude/core/catalog";
import { route, requireVerifiedUser, body, bad } from "@/lib/http";

export const GET = route(async (req) => {
  const cat = req.nextUrl.searchParams.get("category");
  const rows = await db.select({ p: t.communityPresets, author: t.users.name }).from(t.communityPresets).innerJoin(t.users, eq(t.users.id, t.communityPresets.authorId))
    .where(cat ? and(eq(t.communityPresets.approved, true), eq(t.communityPresets.category, cat as "MINECRAFT")) : eq(t.communityPresets.approved, true))
    .orderBy(desc(t.communityPresets.uses)).limit(100);
  return rows.map((r) => ({ ...r.p, author: r.author }));
});

export const POST = route(async (req) => {
  const u = await requireVerifiedUser();
  const b = await body(req, z.object({
    title: z.string().min(2).max(60), description: z.string().min(5).max(1000),
    category: z.enum(["MINECRAFT", "DISCORD_BOT", "TELEGRAM_BOT", "GAME", "APP", "DATABASE", "LAVALINK", "VOICE", "GENERAL"]),
    eggId: z.string(), dockerImage: z.string().max(255).optional(), startup: z.string().max(1000).optional(),
    environment: z.record(z.string().max(2000)).optional(), aiThumbnail: z.boolean().default(false),
  }));
  const egg = await db.query.eggs.findFirst({ where: eq(t.eggs.id, b.eggId) });
  if (!egg || egg.category !== b.category) throw bad("템플릿이 카테고리와 맞지 않습니다.");
  if (b.dockerImage && (!egg.allowCustomImage || !DOCKER_IMAGE_RE.test(b.dockerImage))) throw bad("이 템플릿에서는 이미지를 바꿀 수 없습니다.");
  const thumbnail = b.aiThumbnail ? await generatePresetThumbnail(b.title, b.description, u.id).catch(() => null) : null;
  const [p] = await db.insert(t.communityPresets).values({ authorId: u.id, title: b.title, description: b.description, category: b.category, eggId: b.eggId, dockerImage: b.dockerImage ?? null, startup: b.startup ?? null, environment: b.environment ?? null, thumbnail }).returning();
  return { id: p!.id, note: "관리자 승인 후 공개됩니다." };
});
