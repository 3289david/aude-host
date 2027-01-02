// 체험 기간: 가입만 받고 서버는 아직 만들 수 없다. 관리자가 "서버 열기"를 켜면 끝난다.
// 체험 기간에 가입한 사람은 열린 뒤 첫 유료 서버(기본 30일 6,000원 이하)를 1개월 무료로 쓴다. 금액 · 기간 · 대상은 관리자가 바꾼다.
import { db, t, eq } from "@aude/db";
import { getSwitches, SWITCH_TEXT } from "./switches";

/** 첫 달 무료의 조건. 바꿔도 이미 가입한 사람이 받은 조건은 나빠지지 않게 바꾼 때마다 남긴다 */
export type GiftTerm = { /** 이때부터 이 조건 */ from: string; /** 30일 요금이 이 금액 이하인 서버 */ maxKrw: number; /** 이때까지 가입한 사람. null 이면 정하지 않음 */ until: string | null; /** 서버를 연 뒤에 가입한 사람도 주는지 */ after: boolean };
const GIFT_KEY = "promo.gift", FIRST_TERM: GiftTerm = { from: "2000-01-01T00:00:00.000Z", maxKrw: 6000, until: null, after: false };
export async function giftTerms(): Promise<GiftTerm[]> {
  const row = await db.query.siteSettings.findFirst({ where: eq(t.siteSettings.key, GIFT_KEY) }).catch(() => null);
  return [FIRST_TERM, ...((row?.value as { terms?: GiftTerm[] } | undefined)?.terms ?? [])];
}
export async function setGiftTerm(v: Omit<GiftTerm, "from">) {
  if (!Number.isInteger(v.maxKrw) || v.maxKrw < 500 || v.maxKrw > 100_000) throw new Error("금액은 500원부터 100,000원까지 정할 수 있어요.");
  if (v.until && !(new Date(v.until).getTime() > Date.now())) throw new Error("끝나는 날은 지금보다 뒤여야 해요.");
  const all = await giftTerms(), now = all.at(-1)!;
  if (now.maxKrw === v.maxKrw && now.until === v.until && now.after === v.after) return;
  const value = { terms: [...all.slice(1), { ...v, from: new Date().toISOString() }] };
  await db.insert(t.siteSettings).values({ key: GIFT_KEY, value }).onConflictDoUpdate({ target: t.siteSettings.key, set: { value } });
}
/** open: 서버를 만들 수 있는지, at: 처음 연 때, gift: 지금 가입하면 첫 달 무료를 받는지, maxKrw · until: 그 조건 */
export async function launchState(): Promise<{ open: boolean; at: Date | null; gift: boolean; maxKrw: number; until: Date | null }> {
  if (process.env.DEMO_MODE === "true") return { open: true, at: null, gift: false, maxKrw: FIRST_TERM.maxKrw, until: null };
  const [{ launch: s, gift }, terms] = await Promise.all([getSwitches(), giftTerms()]);
  const c = terms.at(-1)!, until = c.until ? new Date(c.until) : null;
  return { open: s.on, at: s.at ? new Date(s.at) : null, gift: gift.on && (!until || until > new Date()) && (!s.at || c.after), maxKrw: c.maxKrw, until };
}
/** 체험 기간이면 서버를 새로 만들거나 살 수 없다. 관리자는 시험해 볼 수 있다 */
export async function assertLaunched(userId: string) {
  if ((await launchState()).open) return;
  const u = await db.query.users.findFirst({ where: eq(t.users.id, userId), columns: { role: true } });
  if (u?.role === "ADMIN") return;
  const s = await getSwitches(), m = s.launch.message.trim();
  throw new Error(m || ((await launchState()).gift ? SWITCH_TEXT.launch : "서버가 열리면 만들 수 있어요."));
}
/**
 * 첫 달 무료를 받을 사람이면 얼마짜리 서버까지인지, 아니면 null.
 * 가입한 때의 조건으로 정하므로 나중에 혜택을 끄거나 조건을 줄여도 그대로 받는다. 금액을 올리면 모두 올라간다.
 */
export async function freeMonth(userId: string): Promise<{ maxKrw: number } | null> {
  if (process.env.DEMO_MODE === "true") return null;
  const [s, terms, u] = await Promise.all([getSwitches(), giftTerms(), db.query.users.findFirst({ where: eq(t.users.id, userId), columns: { createdAt: true } })]);
  if (!u) return null;
  const when = u.createdAt, mine = terms.filter((x) => new Date(x.from) <= when).at(-1)!;
  if (mine.until && when > new Date(mine.until)) return null;
  if (s.launch.at && when >= new Date(s.launch.at) && !mine.after) return null;
  if ((s.gift.gaps ?? []).some(([a, b]) => when >= new Date(a) && (!b || when < new Date(b)))) return null;
  return { maxKrw: Math.max(mine.maxKrw, terms.at(-1)!.maxKrw) };
}
/** AI 에게 알려 줄 지금 상황 */
export async function launchFact(): Promise<string> {
  const { open, gift, maxKrw, until } = await launchState(), max = `30일 ${maxKrw.toLocaleString("ko-KR")}원 이하`;
  const end = until ? ` ${until.toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul" })}까지 가입한 사람만 받는다.` : "";
  if (!gift) return (open ? "" : "\n- 가장 중요: 지금은 체험 기간이라 가입만 할 수 있다. 무료 서버도 유료 서버도 아직 새로 만들거나 살 수 없다(이미 쓰는 서버와 연장은 그대로 된다). 만들어 줄 수 있다고 말하거나 만들라고 권하지 않는다. 언제 열리는지는 정해지지 않았으니 날짜를 지어내지 않는다.")
    + "\n- 첫 달 무료(미리 가입) 혜택은 지금 새로 주지 않는다. 먼저 권하지 않는다. 혜택이 있을 때 가입한 사람은 그대로 받으며, 대시보드에서 확인할 수 있다.";
  return open
    ? `\n- 지금 가입하면 첫 유료 서버(${max})가 1개월 무료다.${end} 휴대폰 인증이 필요하고 한 번만 된다.`
    : `\n- 가장 중요: 지금은 체험 기간이라 가입만 할 수 있다. 무료 서버도 유료 서버도 아직 새로 만들거나 살 수 없다(이미 쓰는 서버와 연장은 그대로 된다). 만들어 줄 수 있다고 말하거나 만들라고 권하지 않는다. 언제 열리는지는 정해지지 않았으니 날짜를 지어내지 않는다. 지금 가입해 두면 서버가 열린 뒤 첫 유료 서버(${max})를 1개월 무료로 쓸 수 있다.${end} 휴대폰 인증이 필요하고 한 번만 된다. 말투: "가입만 받는다" · "아직 안 된다"를 앞세우지 말고 첫 달 무료 혜택부터 말한 뒤, 서버는 열리면 만들 수 있다고 한 번만 알린다.`;
}
