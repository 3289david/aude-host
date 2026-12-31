// 점검 모드 · 일시정지. 화면과 AI 가 같은 길로 켜고 끈다.
// 점검 모드: 서버는 켜 둔 채로 상태 페이지에 안내를 띄운다. 마크는 화이트리스트를 켜서 허락된 사람(OP · 화이트리스트)만 들어오게 한다.
import { db, t, eq } from "@aude/db";
import { ops, type ServerRow } from "./serverOps";
import { getProperty, setFeatures, features } from "./mcExtras";
import { playerAct } from "./mcPlayers";
import { logActivity } from "./activity";

export const PAUSED = "일시정지됨";
const lockable = (s: ServerRow) => s.category === "MINECRAFT" && s.backend === "PTERODACTYL";

export async function setMaintenance(s: ServerRow, on: boolean, actorId: string, message?: string | null): Promise<{ on: boolean; locked: boolean }> {
  let locked = !!(await features(s.id)).maintLock;
  if (lockable(s)) {
    if (on && !locked && (await getProperty(s, "white-list").catch(() => null)) !== "true") {
      // 우리가 켠 것만 기억했다가 끝나면 되돌린다. 손님이 켜 둔 화이트리스트는 건드리지 않는다
      await playerAct(s, "whitelistOn");
      await setFeatures(s.id, { maintLock: true });
      locked = true;
    } else if (!on && locked) {
      await playerAct(s, "whitelistOff");
      await setFeatures(s.id, { maintLock: undefined });
      locked = false;
    }
  }
  await db.update(t.servers).set({ maintenance: on, maintenanceMsg: on ? message?.trim().slice(0, 200) || (s.maintenanceMsg === PAUSED ? null : s.maintenanceMsg) : null }).where(eq(t.servers.id, s.id));
  await logActivity({ serverId: s.id, userId: actorId, action: on ? "server.maintenance_on" : "server.maintenance_off" });
  return { on, locked };
}

/** 일시정지: 서버를 끄고 자동으로 다시 켜지지 않게 한다. 풀면 다시 켠다 */
export async function setPaused(s: ServerRow, paused: boolean, actorId: string) {
  if (paused) {
    await ops.power(s, "stop").catch(() => ops.power(s, "kill"));
    await db.update(t.servers).set({ maintenance: true, maintenanceMsg: PAUSED }).where(eq(t.servers.id, s.id));
  } else {
    // 점검 모드였다가 멈춘 서버도 원래대로 열리게
    if ((await features(s.id)).maintLock) await setMaintenance(s, false, actorId);
    await db.update(t.servers).set({ maintenance: false, maintenanceMsg: null }).where(eq(t.servers.id, s.id));
    await ops.power(s, "start");
  }
  await logActivity({ serverId: s.id, userId: actorId, action: paused ? "server.paused" : "server.resumed" });
}
