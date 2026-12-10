import { db, t, eq } from "@aude/db";
import { assertPublicUrl } from "./netGuard";
import { hmacSha256Hex } from "./security";

export async function logActivity(input: { serverId?: string | null; userId?: string | null; action: string; meta?: unknown; ip?: string | null }) {
  await db.insert(t.activityLogs).values({
    serverId: input.serverId ?? null,
    userId: input.userId ?? null,
    action: input.action,
    meta: (input.meta ?? null) as never,
    ip: input.ip ?? null,
  });
  if (input.serverId) {
    void dispatchServerWebhooks(input.serverId, input.action, input.meta).catch((e) => console.error("[webhook]", e));
  }
}

export async function systemLog(level: "info" | "warn" | "error", source: string, message: string, meta?: unknown) {
  try {
    await db.insert(t.systemLogs).values({ level, source, message, meta: (meta ?? null) as never });
  } catch (e) {
    console.error("[systemLog]", e);
  }
}

// 서버 이벤트 → 사용자가 등록한 외부 웹훅 (HMAC 서명 포함)
export async function dispatchServerWebhooks(serverId: string, event: string, data: unknown) {
  const hooks = await db.select().from(t.serverWebhooks).where(eq(t.serverWebhooks.serverId, serverId));
  await Promise.all(
    hooks
      .filter((h) => h.events.includes("*") || h.events.includes(event))
      .map((h) => sendWebhook(h.url, h.secret, { event, serverId, data, at: new Date().toISOString() })),
  );
}

export async function sendWebhook(url: string, secret: string, payload: unknown): Promise<{ ok: boolean; status: number }> {
  const body = JSON.stringify(payload);
  const isDiscord = /discord(app)?\.com\/api\/webhooks\//.test(url);
  // 디스코드로 보낼 때는 한국어로 짧게 (자주 쓰는 알림만, 나머지는 원래 내용)
  const ev = (payload as { event: string }).event;
  const KO: Record<string, [string, number]> = {
    "server.crashed": ["🔴 서버(봇)가 멈췄어요", 0xef4444], "server.auto_restarted": ["🟢 자동으로 다시 켰어요", 0x22c55e],
    "power.warning": ["⏰ 1분 뒤 서버를 다시 켜거나 꺼요", 0xf59e0b],
    "power.start": ["▶️ 서버를 켰어요", 0x22c55e], "power.stop": ["⏹️ 서버를 껐어요", 0x9ca3af], "power.restart": ["🔄 서버를 다시 켰어요", 0x8b5cf6],
    "health.down": ["⚠️ 서버가 응답하지 않아요", 0xf59e0b], "health.recovered": ["✅ 서버가 다시 응답해요", 0x22c55e],
    "server.expired": ["⌛ 기간이 끝났어요. 연장해 주세요", 0xf59e0b], "server.renewed": ["📅 기간을 연장했어요", 0x22c55e],
  };
  const data = (payload as { data?: { action?: string } }).data;
  const ko: [string, number] | undefined = ev === "power.warning"
    ? [`⏰ 1분 뒤 서버를 ${data?.action === "stop" ? "꺼요" : "다시 켜요"}. 하던 일을 저장해 주세요!`, 0xf59e0b]
    : KO[ev];
  const finalBody = isDiscord
    ? JSON.stringify({ content: null, embeds: [ko
      ? { title: ko[0], color: ko[1], footer: { text: "Audest Hosting" }, timestamp: new Date().toISOString() }
      : { title: `Audest Hosting: ${ev}`, description: "```json\n" + body.slice(0, 3900) + "\n```" }] })
    : body;
  try {
    await assertPublicUrl(url);
    const res = await fetch(url, {
      method: "POST",
      redirect: "manual",
      headers: { "Content-Type": "application/json", "X-Aude-Signature": hmacSha256Hex(secret, finalBody) },
      body: finalBody,
      signal: AbortSignal.timeout(8000),
    });
    return { ok: res.ok, status: res.status };
  } catch {
    return { ok: false, status: 0 };
  }
}
