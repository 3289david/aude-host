// 관리자가 켜고 끄는 기능. 끄면 새로 시작하는 것만 막고, 이미 쓰는 서버와 연장은 그대로 둔다.
// launch(서버 열기)만 처음부터 꺼져 있다: 체험 기간에는 가입만 받는다 (launch.ts)
import { db, t, eq } from "@aude/db";

export type SwitchId = "signup" | "order" | "free" | "ai" | "launch" | "gift";
export type Switches = Record<SwitchId, { on: boolean; message: string; /** 처음 켠 때 (launch 만) */ at?: string; /** 꺼져 있던 동안 [끈 때, 다시 켠 때] (gift 만): 이때 가입한 사람은 첫 달 무료를 받지 못한다 */ gaps?: [string, string | null][] }>;
export const SWITCH_TEXT: Record<SwitchId, string> = {
  signup: "지금은 새로 가입할 수 없어요. 잠시 뒤 다시 와 주세요.",
  order: "지금은 새 주문을 받지 않아요. 잠시 뒤 다시 해 주세요.",
  free: "지금은 무료 서버를 새로 만들 수 없어요. 잠시 뒤 다시 해 주세요.",
  launch: "서버가 열리면 만들 수 있어요. 미리 가입한 분은 첫 유료 서버가 1개월 무료예요.",
  gift: "지금은 첫 달 무료 혜택을 새로 주지 않아요.",
  ai: "지금은 AI를 점검하고 있어요. 잠시 뒤 다시 써 주세요.",
};
const KEY = "ops.switches", IDS = Object.keys(SWITCH_TEXT) as SwitchId[];

export async function getSwitches(): Promise<Switches> {
  const row = await db.query.siteSettings.findFirst({ where: eq(t.siteSettings.key, KEY) }).catch(() => null);
  const v = (row?.value ?? {}) as Partial<Switches>;
  return Object.fromEntries(IDS.map((k) => [k, { on: k === "launch" ? v[k]?.on === true : v[k]?.on !== false, message: v[k]?.message ?? "", ...(v[k]?.at ? { at: v[k].at } : {}), ...(v[k]?.gaps ? { gaps: v[k].gaps } : {}) }])) as Switches;
}
export async function setSwitch(id: SwitchId, v: { on: boolean; message: string }) {
  const cur = await getSwitches();
  // 서버를 처음 연 때를 남긴다: 그 전에 가입한 사람이 1개월 무료를 받는다. 껐다 켜도 바뀌지 않는다
  const at = id === "launch" ? cur.launch.at ?? (v.on ? new Date().toISOString() : undefined) : undefined;
  let gaps = cur.gift.gaps ?? [];
  if (id === "gift" && v.on !== cur.gift.on) {
    const now = new Date().toISOString();
    gaps = v.on ? gaps.map(([a, b]): [string, string | null] => [a, b ?? now]) : [...gaps, [now, null]];
  }
  const value = { ...cur, [id]: { ...v, ...(at ? { at } : {}), ...(id === "gift" ? { gaps } : {}) } };
  await db.insert(t.siteSettings).values({ key: KEY, value }).onConflictDoUpdate({ target: t.siteSettings.key, set: { value } });
}
/** 꺼져 있으면 보여 줄 안내, 켜져 있으면 null */
export async function switchedOff(id: SwitchId): Promise<string | null> {
  const s = (await getSwitches())[id];
  return s.on ? null : s.message.trim() || SWITCH_TEXT[id];
}
export async function assertOn(id: SwitchId) { const m = await switchedOff(id); if (m) throw new Error(m); }
