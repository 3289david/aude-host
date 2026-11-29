import { db, t, eq } from "@aude/db";
import { BEDROCK_VARIANTS } from "@aude/core/minecraft";
import { logActivity } from "@aude/core/activity";
import { route, requireServer, bad } from "@/lib/http";

/** 이미 있는 자바 마크 서버에 Bedrock 접속(Geyser) 붙이기. 실제 설치는 worker 가 1분 안에 한다 */
export const POST = route<{ id: string }>(async (_req, { id }) => {
  const a = await requireServer(id, "plugins");
  const s = a.server;
  const egg = s.eggId ? await db.query.eggs.findFirst({ where: eq(t.eggs.id, s.eggId) }) : null;
  if (s.category !== "MINECRAFT" || s.backend !== "PTERODACTYL" || !BEDROCK_VARIANTS.includes((egg?.variant ?? "").toLowerCase()))
    throw bad("플러그인을 쓰는 자바 서버(Paper · Purpur 등)에서만 켤 수 있어요.");
  if (s.bedrock === "ON") return { ok: true, bedrock: "ON" };
  await db.update(t.servers).set({ bedrock: "PENDING" }).where(eq(t.servers.id, id));
  await logActivity({ serverId: id, userId: a.user.id, action: "bedrock.enable" });
  return { ok: true, bedrock: "PENDING" };
});
