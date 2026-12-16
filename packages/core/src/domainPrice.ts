// 도메인 할인과 마진. 화면에서도 쓰므로 다른 것을 불러오지 않는다.
/** 오래 살수록 싸다 (%) */
export const YEARS_OFF: Record<number, number> = { 1: 0, 2: 5, 3: 10, 5: 15 };
/** 한 번에 많이 살수록 싸다: [개수, %] */
export const COUNT_OFF: [number, number][] = [[5, 15], [3, 10], [2, 5]];
export const countOff = (n: number) => COUNT_OFF.find(([k]) => n >= k)?.[1] ?? 0;
/** 하나 더 담으면 할인이 커지는 다음 단계 */
export const nextCount = (n: number) => [...COUNT_OFF].reverse().find(([k]) => k > n);
export const MAX_DOMAINS = 10;

/** pct: 정가에 붙이는 마진 %, min: 할인해도 꼭 남기는 마진 %, eur: 1유로에 몇 원 */
export type Margin = { pct: number; min: number; eur: number };
const up = (n: number, unit: number) => Math.ceil(n / unit) * unit;
/** 원가에서 팔 수 있는 값 (부가세 10% 포함) */
const withMargin = (costKrw: number, pct: number) => costKrw * (1 + pct / 100) * 1.1;
/** 1년 정가: 가격표와 "원가 + 마진" 중 비싼 쪽. 원가가 비싼 프리미엄 도메인을 싸게 팔지 않는다 */
export const listPrice = (table: number, costEur: number | null, m: Margin) => (costEur === null ? table : Math.max(table, up(withMargin(costEur * m.eur, m.pct), 1000)));
export type Item = { price: number; costEur: number | null };
export type Plan = { years: number; list: number; total: number; pct: number; label: string | null };
/** 할인은 겹치지 않고 큰 것 하나만. 할인해도 원가와 최소 마진 아래로는 내려가지 않는다 */
export function planOf(items: Item[], years: number, m: Margin): Plan {
  const list = items.reduce((a, x) => a + x.price, 0) * years, y = YEARS_OFF[years] ?? 0, c = countOff(items.length), off = Math.max(y, c);
  const floor = items.reduce((a, x) => a + (x.costEur === null ? 0 : withMargin(x.costEur * m.eur, m.min)), 0) * years;
  const total = Math.min(list, Math.max(Math.round((list * (1 - off / 100)) / 100) * 100, up(floor, 100)));
  return { years, list, total, pct: list ? Math.round((1 - total / list) * 100) : 0, label: total < list ? (y >= c ? `${years}년 할인` : `${items.length}개 할인`) : null };
}
