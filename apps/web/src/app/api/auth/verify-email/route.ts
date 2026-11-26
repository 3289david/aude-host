import { NextResponse } from "next/server";
import { db, t, eq } from "@aude/db";
import { appUrl } from "@aude/core/env";
import { route } from "@/lib/http";
import { consumeEmailToken } from "@/lib/auth";

export const GET = route(async (req) => {
  const token = req.nextUrl.searchParams.get("token") ?? "";
  const row = await consumeEmailToken(token, "VERIFY");
  if (!row) return NextResponse.redirect(appUrl("/login?verify=invalid"));
  await db.update(t.users).set({ emailVerifiedAt: new Date() }).where(eq(t.users.id, row.userId));
  return NextResponse.redirect(appUrl("/dashboard?verified=1"));
});
