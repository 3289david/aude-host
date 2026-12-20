import { NextResponse, type NextRequest } from "next/server";
import { handleTelegramUpdate, telegramSecretOk } from "@aude/core/telegramManage";
import { rateLimit } from "@/lib/http";

/** 텔레그램 관리 봇 웹훅 */
export async function POST(req: NextRequest) {
  if (!telegramSecretOk(req.headers.get("x-telegram-bot-api-secret-token"))) return new NextResponse("forbidden", { status: 403 });
  const u = await req.json().catch(() => null) as Parameters<typeof handleTelegramUpdate>[0] | null;
  if (!u) return NextResponse.json({ ok: true });
  const chat = u.message?.chat.id ?? u.callback_query?.message?.chat.id;
  try {
    if (chat) await rateLimit(`tgm:${chat}`, 30, 60);
    await handleTelegramUpdate(u);
  } catch (e) { console.error("[tg-manage]", e instanceof Error ? e.message : e); }
  // 텔레그램은 200 이 아니면 계속 다시 보내므로 언제나 200
  return NextResponse.json({ ok: true });
}
