import { freeMonth, launchState } from "@aude/core/launch";
import { NextResponse } from "next/server";
import { db, t, eq } from "@aude/db";
import { appUrl, accountsUrl } from "@aude/core/env";
import { route } from "@/lib/http";
import { consumeEmailToken } from "@/lib/auth";
import { notices, once } from "@aude/core/notices";

export const GET = route(async (req) => {
  const token = req.nextUrl.searchParams.get("token") ?? "";
  const row = await consumeEmailToken(token, "VERIFY");
  if (!row) return NextResponse.redirect(accountsUrl("/login?verify=invalid"));
  const [u] = await db.update(t.users).set({ emailVerifiedAt: new Date() }).where(eq(t.users.id, row.userId)).returning();
  // 이메일을 인증하면 시작 안내 메일 (한 번만)
  if (u && (await once(`welcome:${u.id}`))) void ((await launchState()).open ? notices.welcome(u) : notices.welcomeEarly(u, (await freeMonth(u.id))?.maxKrw ?? null));
  return NextResponse.redirect(appUrl("/dashboard?verified=1"));
});
