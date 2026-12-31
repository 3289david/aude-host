import { z } from "zod";
import { ops } from "@aude/core/serverOps";
import { needsEula, ensureEulaFile } from "@aude/core/mcEula";
import { logActivity } from "@aude/core/activity";
import { powerAfterWarning, cancelPending } from "@aude/core/powerWarn";
import { route, requireServer, body, forbidden, bad } from "@/lib/http";

export const POST = route<{ id: string }>(async (req, { id }) => {
  const a = await requireServer(id, "power");
  const b = await body(req, z.object({
    action: z.enum(["start", "stop", "restart", "kill", "cancel"]),
    // 재시작 · 끄기를 1분 뒤에: 게임 안 · 디스코드에 먼저 알리고, (선택) 접속자를 내보낸다
    warn: z.object({ ingame: z.boolean().optional(), discord: z.boolean().optional(), kick: z.boolean().optional() }).optional(),
  }));
  if (b.action === "cancel") { if (!cancelPending(id)) throw bad("기다리는 재시작 · 끄기가 없어요."); await logActivity({ serverId: id, userId: a.user.id, action: "power.cancelled" }); return { ok: true }; }
  if (a.server.maintenance && b.action === "start" && a.role !== "OWNER" && a.role !== "ADMIN") throw forbidden("점검 중이라 관리자만 켤 수 있어요.");
  if (b.action === "start" || b.action === "restart") {
    if (await needsEula(a.server)) throw bad("먼저 마인크래프트 EULA 에 동의해 주세요.");
    await ensureEulaFile(a.server);
  }
  if (b.warn && (b.action === "restart" || b.action === "stop")) {
    try { await powerAfterWarning(a.server, b.action, b.warn, a.user.id); } catch (e) { throw bad(e instanceof Error ? e.message : "예약하지 못했어요."); }
    return { ok: true, scheduled: 60 };
  }
  await ops.power(a.server, b.action);
  await logActivity({ serverId: id, userId: a.user.id, action: `power.${b.action}` });
  return { ok: true };
});
