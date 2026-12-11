import { z } from "zod";
import { db, t, sql } from "@aude/db";
import { whitelistJoin } from "@aude/core/mcExtras";
import { logActivity } from "@aude/core/activity";
import { route, body, bad, rateLimit } from "@/lib/http";
import { clientIp } from "@/lib/session";

async function serverOf(token: string) {
  const [s] = await db.select().from(t.servers).where(sql`${t.servers.features}->'join'->>'token' = ${token} and ${t.servers.status} = 'ACTIVE'`).limit(1);
  if (!s || !s.features.join?.on) throw bad("이 링크는 지금 쓸 수 없어요.");
  return s;
}

export const GET = route<{ token: string }>(async (_req, { token }) => {
  // 링크 주소를 마구 넣어 보며 찾지 못하게
  await rateLimit(`join-view:${await clientIp()}`, 60, 600);
  const s = await serverOf(token);
  return { name: s.name, bedrock: s.bedrock === "ON" };
});

export const POST = route<{ token: string }>(async (req, { token }) => {
  await rateLimit(`join:${await clientIp()}`, 10, 600);
  const s = await serverOf(token);
  const b = await body(req, z.object({ name: z.string().min(3).max(16), edition: z.enum(["java", "bedrock"]).default("java") }));
  try {
    const name = await whitelistJoin(s, b.name, b.edition);
    await logActivity({ serverId: s.id, action: "mc.whitelist_join", meta: { name, edition: b.edition } });
    return { name };
  } catch (e) { throw bad(e instanceof Error ? e.message : String(e)); }
});
