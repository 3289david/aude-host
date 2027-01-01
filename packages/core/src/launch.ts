// 체험 기간: 가입만 받고 서버는 아직 만들 수 없다. 관리자가 "서버 열기"를 켜면 끝난다.
// 체험 기간에 가입한 사람은 열린 뒤 첫 유료 서버(30일 6,000원 이하)를 1개월 무료로 쓴다.
import { db, t, eq } from "@aude/db";
import { getSwitches, SWITCH_TEXT } from "./switches";

export const OPEN_MAX_KRW = 6000;
/** open: 서버를 만들 수 있는지, at: 처음 연 때, gift: 첫 달 무료를 지금 알리고 새로 주는지 (관리자가 끌 수 있다) */
export async function launchState(): Promise<{ open: boolean; at: Date | null; gift: boolean }> {
  if (process.env.DEMO_MODE === "true") return { open: true, at: null, gift: false };
  const { launch: s, gift } = await getSwitches();
  return { open: s.on, at: s.at ? new Date(s.at) : null, gift: gift.on };
}
/** 체험 기간이면 서버를 새로 만들거나 살 수 없다. 관리자는 시험해 볼 수 있다 */
export async function assertLaunched(userId: string) {
  if ((await launchState()).open) return;
  const u = await db.query.users.findFirst({ where: eq(t.users.id, userId), columns: { role: true } });
  if (u?.role === "ADMIN") return;
  const s = await getSwitches(), m = s.launch.message.trim();
  throw new Error(m || (s.gift.on ? SWITCH_TEXT.launch : "서버가 열리면 만들 수 있어요."));
}
/** 첫 달 무료를 받을 사람인지: 서버를 열기 전, 혜택이 켜져 있을 때 가입한 사람. 나중에 혜택을 꺼도 그대로 받는다 */
export async function joinedEarly(userId: string): Promise<boolean> {
  if (process.env.DEMO_MODE === "true") return false;
  const s = await getSwitches(), at = s.launch.at ? new Date(s.launch.at) : null, gaps = s.gift.gaps ?? [];
  if (!at && !gaps.length) return true;
  const u = await db.query.users.findFirst({ where: eq(t.users.id, userId), columns: { createdAt: true } });
  return !!u && (!at || u.createdAt < at) && !gaps.some(([a, b]) => u.createdAt >= new Date(a) && (!b || u.createdAt < new Date(b)));
}
/** AI 에게 알려 줄 지금 상황 */
export async function launchFact(): Promise<string> {
  const { open, gift } = await launchState(), max = `30일 ${OPEN_MAX_KRW.toLocaleString("ko-KR")}원 이하`;
  if (!gift) return (open ? "" : "\n- 가장 중요: 지금은 체험 기간이라 가입만 할 수 있다. 무료 서버도 유료 서버도 아직 새로 만들거나 살 수 없다(이미 쓰는 서버와 연장은 그대로 된다). 만들어 줄 수 있다고 말하거나 만들라고 권하지 않는다. 언제 열리는지는 정해지지 않았으니 날짜를 지어내지 않는다.")
    + "\n- 첫 달 무료(미리 가입) 혜택은 지금 새로 주지 않는다. 먼저 권하지 않는다. 혜택이 있을 때 가입한 사람은 그대로 받으며, 대시보드에서 확인할 수 있다.";
  return open
    ? `\n- 체험 기간에 미리 가입한 사람은 첫 유료 서버(${max})가 1개월 무료다. 휴대폰 인증이 필요하고 한 번만 된다.`
    : `\n- 가장 중요: 지금은 체험 기간이라 가입만 할 수 있다. 무료 서버도 유료 서버도 아직 새로 만들거나 살 수 없다(이미 쓰는 서버와 연장은 그대로 된다). 만들어 줄 수 있다고 말하거나 만들라고 권하지 않는다. 언제 열리는지는 정해지지 않았으니 날짜를 지어내지 않는다. 지금 가입해 두면 서버가 열린 뒤 첫 유료 서버(${max})를 1개월 무료로 쓸 수 있다. 휴대폰 인증이 필요하고 한 번만 된다. 말투: "가입만 받는다" · "아직 안 된다"를 앞세우지 말고 첫 달 무료 혜택부터 말한 뒤, 서버는 열리면 만들 수 있다고 한 번만 알린다.`;
}
