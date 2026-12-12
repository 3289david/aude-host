import { NextResponse } from "next/server";
import { route, rateLimit } from "@/lib/http";
import { clientIp } from "@/lib/session";
import { newChallenge } from "@/lib/captcha";

/** Altcha 위젯이 받아 가는 문제 (누구나) */
export const GET = route(async () => {
  await rateLimit(`altcha-challenge:${await clientIp()}`, 120, 600);
  return NextResponse.json(await newChallenge(), { headers: { "cache-control": "no-store" } });
});
