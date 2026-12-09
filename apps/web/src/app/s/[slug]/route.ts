import { NextResponse, type NextRequest } from "next/server";
import { resolveShortLink } from "@aude/core/freeTools";

/** 짧은 링크: aude.kr/s/이름 → 원래 주소 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const slug = (await params).slug;
  const target = /^[a-z0-9-]{3,32}$/i.test(slug) ? await resolveShortLink(slug).catch(() => null) : null;
  if (!target) return NextResponse.redirect(new URL("/", process.env.MARKETING_URL || req.nextUrl.origin), 302);
  return NextResponse.redirect(target, 302);
}
