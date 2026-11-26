import { z } from "zod";
import { createPoolServer } from "@aude/core/pools";
import { route, requireVerifiedUser, body, bad } from "@/lib/http";

const S = z.object({
  name: z.string().min(1).max(60),
  category: z.enum(["MINECRAFT", "DISCORD_BOT", "TELEGRAM_BOT", "GAME", "APP", "DATABASE", "LAVALINK", "VOICE", "GENERAL"]),
  eggId: z.string(), presetId: z.string().optional(),
  memoryMb: z.number().int(), diskMb: z.number().int(), cpuPercent: z.number().int(),
});

/** 구매한 사양 안에서 서버 만들기 */
export const POST = route<{ id: string }>(async (req, { id }) => {
  const u = await requireVerifiedUser();
  const b = await body(req, S);
  try {
    const s = await createPoolServer({ userId: u.id, poolId: id, ...b });
    return { id: s.id };
  } catch (e) {
    throw bad(e instanceof Error ? e.message : "서버를 만들지 못했습니다.");
  }
});
