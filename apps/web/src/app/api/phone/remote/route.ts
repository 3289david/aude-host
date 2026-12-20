import { z } from "zod";
import { setRemote } from "@aude/core/phoneIvr";
import { route, requireUser, body } from "@/lib/http";

/** 채널별 서버 관리 켜기 · 끄기 */
export const PATCH = route(async (req) => {
  const u = await requireUser();
  const b = await body(req, z.object({ channel: z.enum(["sms", "telegram", "discord", "mcp"]), on: z.boolean() }));
  await setRemote(u.id, b.channel, b.on);
  return { ok: true };
});
