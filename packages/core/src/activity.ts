import { db, t, eq } from "@aude/db";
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
  const finalBody = isDiscord
    ? JSON.stringify({ content: null, embeds: [{ title: `Aude Host: ${(payload as { event: string }).event}`, description: "```json\n" + body.slice(0, 3900) + "\n```" }] })
    : body;
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Aude-Signature": hmacSha256Hex(secret, finalBody) },
      body: finalBody,
      signal: AbortSignal.timeout(8000),
    });
    return { ok: res.ok, status: res.status };
  } catch {
    return { ok: false, status: 0 };
  }
}
