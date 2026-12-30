import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { db, t, eq } from "@aude/db";
import { accountsUrl, linkUrl } from "@aude/core/env";
import { safeEqual } from "@aude/core/security";
import { playerAct } from "@aude/core/mcPlayers";
import { whitelistJoin } from "@aude/core/mcExtras";
import { logActivity } from "@aude/core/activity";
import { route, rateLimit, friendly } from "@/lib/http";
import { clientIp, getUser } from "@/lib/session";
import { minecraftProfile } from "@/lib/minecraftAuth";
import { serverOfJoin } from "@/lib/joinLink";

export const GET = route(async (req) => {
  const q = req.nextUrl.searchParams, jar = await cookies();
  const state = jar.get("aude_minecraft_state")?.value ?? "", purpose = jar.get("aude_minecraft_for")?.value ?? "me";
  for (const name of ["aude_minecraft_state", "aude_minecraft_for"]) jar.set(name, "", { path: "/api/auth/minecraft", maxAge: 0 });
  const [, edition, token] = /^join:(java|bedrock):([\w-]+)$/.exec(purpose) ?? [];
  const back = (p: Record<string, string>) => NextResponse.redirect(token ? `${linkUrl(token)}?${new URLSearchParams(p)}` : `${accountsUrl("/account")}?${new URLSearchParams({ tab: "links", ...p })}`);
  const code = q.get("code") ?? "";
  if (!code || !state || !safeEqual(q.get("state") ?? "", state)) return back({ mcError: "로그인을 마치지 못했어요. 다시 해 주세요." });
  try {
    await rateLimit(`mc-auth:${await clientIp()}`, 15, 600);
    if (token) {
      const s = await serverOfJoin(token), p = await minecraftProfile(code, edition as "java" | "bedrock");
      const name = edition === "bedrock" ? await whitelistJoin(s, p.name, "bedrock") : (await playerAct(s, "whitelistAdd", p.name)).name;
      await logActivity({ serverId: s.id, action: "mc.whitelist_join", meta: { name, edition, verified: true } });
      return back({ done: name });
    }
    const u = await getUser();
    if (!u) return NextResponse.redirect(accountsUrl("/login?next=/account?tab=links"));
    const p = await minecraftProfile(code, "java");
    await db.update(t.users).set({ mcName: p.name, mcUuid: p.uuid }).where(eq(t.users.id, u.id));
    await logActivity({ userId: u.id, action: "minecraft.linked", meta: { name: p.name } });
    return back({ linked: "minecraft" });
  } catch (e) { return back({ mcError: friendly(e instanceof Error ? e.message : String(e)).slice(0, 200) }); }
});
