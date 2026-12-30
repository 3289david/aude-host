import { z } from "zod";
import { accountsUrl } from "@aude/core/env";
import { whitelistJoin } from "@aude/core/mcExtras";
import { playerAct } from "@aude/core/mcPlayers";
import { logActivity } from "@aude/core/activity";
import { route, body, bad, rateLimit } from "@/lib/http";
import { clientIp } from "@/lib/session";
import { minecraftOn } from "@/lib/minecraftAuth";
import { serverOfJoin as serverOf } from "@/lib/joinLink";

export const GET = route<{ token: string }>(async (_req, { token }) => {
  // 링크 주소를 마구 넣어 보며 찾지 못하게
  await rateLimit(`join-view:${await clientIp()}`, 60, 600);
  const s = await serverOf(token);
  return { name: s.name, bedrock: s.bedrock === "ON", login: minecraftOn() ? accountsUrl(`/api/auth/minecraft?join=${token}`) : null };
});

export const POST = route<{ token: string }>(async (req, { token }) => {
  // 계정 연결을 쓰면 이름만 적어서는 등록할 수 없다 (남의 이름으로 등록하지 못하게)
  if (minecraftOn()) throw bad("마인크래프트 계정으로 로그인해 주세요.");
  await rateLimit(`join:${await clientIp()}`, 10, 600);
  const s = await serverOf(token);
  const b = await body(req, z.object({ name: z.string().min(3).max(16), edition: z.enum(["java", "bedrock"]).default("java") }));
  try {
    const name = b.edition === "java" ? (await playerAct(s, "whitelistAdd", b.name)).name : await whitelistJoin(s, b.name, "bedrock");
    await logActivity({ serverId: s.id, action: "mc.whitelist_join", meta: { name, edition: b.edition } });
    return { name };
  } catch (e) { throw bad(e instanceof Error ? e.message : String(e)); }
});
