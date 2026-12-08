// 재시작 · 끄기 1분 전 알림: 게임 안(마크 say) · 디스코드(서버 웹훅) 에 알리고, 1분 뒤 저장 → (선택) 접속자 내보내기 → 실행
import { ops, type ServerRow } from "./serverOps";
import { logActivity, dispatchServerWebhooks } from "./activity";

export type WarnOpts = { ingame?: boolean; discord?: boolean; kick?: boolean };
const word = (a: "restart" | "stop") => (a === "restart" ? "다시 켜요" : "꺼요");

/** 지금 알림 보내기 (게임 안 · 디스코드) */
export async function sendPowerWarning(s: ServerRow, action: "restart" | "stop", o: WarnOpts, seconds = 60) {
  const when = seconds >= 60 ? `${Math.round(seconds / 60)}분` : `${seconds}초`;
  if (o.ingame && s.category === "MINECRAFT") {
    await ops.command(s, `say ${when} 뒤 서버를 ${word(action)}. 하던 일을 저장해 주세요!`).catch(() => undefined);
  }
  if (o.discord) await dispatchServerWebhooks(s.id, "power.warning", { action, inSeconds: seconds }).catch(() => undefined);
}

/** 시간이 되면: 저장 → 내보내기 → 재시작 · 끄기 */
export async function finishPower(s: ServerRow, action: "restart" | "stop", o: WarnOpts, actorId: string | null) {
  if (s.category === "MINECRAFT") {
    await ops.command(s, "save-all").catch(() => undefined);
    if (o.kick) await ops.command(s, `kick @a 서버를 ${word(action)}. 잠시 뒤 다시 들어와 주세요!`).catch(() => undefined);
  }
  await ops.power(s, action);
  await logActivity({ serverId: s.id, userId: actorId, action: `power.${action}`, meta: { warned: true, kick: !!o.kick } });
}

// 한 서버에 1분 예약이 겹치지 않게 (같은 서버 프로세스 안)
const pending = new Map<string, ReturnType<typeof setTimeout>>();

/** 1분 뒤 실행 예약 (알림은 바로) */
export async function powerAfterWarning(s: ServerRow, action: "restart" | "stop", o: WarnOpts, actorId: string | null, seconds = 60) {
  if (pending.has(s.id)) throw new Error("이미 재시작 · 끄기를 기다리는 중이에요.");
  await sendPowerWarning(s, action, o, seconds);
  await logActivity({ serverId: s.id, userId: actorId, action: "power.scheduled", meta: { action, inSeconds: seconds } });
  pending.set(s.id, setTimeout(() => {
    pending.delete(s.id);
    void finishPower(s, action, o, actorId).catch((e) => console.error("[powerWarn]", s.id, e));
  }, seconds * 1000));
}

export function cancelPending(serverId: string) {
  const t = pending.get(serverId);
  if (!t) return false;
  clearTimeout(t); pending.delete(serverId);
  return true;
}
