// 도메인 가격: 원가 + 마진 + 부가세. 화면에서도 쓰므로 다른 것을 불러오지 않는다.
/** 오래 살수록 싸다 (%). 기본 마진 25%에서 10%를 깎아도 최소 마진 10%가 남는다 */
export const YEARS_OFF: Record<number, number> = { 1: 0, 2: 3, 3: 6, 5: 10 };
/** 한 번에 많이 살수록 싸다: [개수, %] */
export const COUNT_OFF: [number, number][] = [[5, 10], [3, 6], [2, 3]];
export const countOff = (n: number) => COUNT_OFF.find(([k]) => n >= k)?.[1] ?? 0;
/** 하나 더 담으면 할인이 커지는 다음 단계 */
export const nextCount = (n: number) => [...COUNT_OFF].reverse().find(([k]) => k > n);
export const MAX_DOMAINS = 10;

/** pct: 원가에 붙이는 마진 %, min: 할인해도 꼭 남기는 마진 %, won: 싼 도메인도 1년에 이만큼은 남긴다 */
export type Margin = { pct: number; min: number; won: number; eur: number; usd: number };
/** 원가 (원, 부가세 없음). 첫해만 싼 도메인이 많아서 첫해와 연장을 따로 둔다 */
export type Cost = { first: number; next: number };
/** 파는 값 (원, 부가세 포함) */
export type Price = Cost & { cost: Cost };
const up = (n: number, unit: number) => Math.ceil(n / unit - 1e-9) * unit;
const VAT = 1.1;
const sell = (cost: number, m: Margin) => up((cost + Math.max((cost * m.pct) / 100, m.won)) * VAT, 1000);
const least = (cost: number, m: Margin) => cost * (1 + m.min / 100) * VAT;
/** fixed: 운영자가 직접 정한 값. 그래도 최소 마진 아래로는 팔지 않는다 */
export function priceFrom(cost: Cost, m: Margin, fixed?: number): Price {
  const one = (c: number) => (fixed ? Math.max(fixed, up(least(c, m), 1000)) : sell(c, m));
  return { first: one(cost.first), next: one(cost.next), cost };
}
/** 팔았을 때 남는 돈 (부가세를 내고 원가를 뺀 값. 결제 수수료는 빼지 않았다) */
export const profit = (price: number, cost: number) => Math.round(price / VAT - cost);

export type Plan = { years: number; list: number; total: number; pct: number; label: string | null };
/** 할인은 겹치지 않고 큰 것 하나만. 할인해도 원가와 최소 마진 아래로는 내려가지 않는다 */
export function planOf(items: Price[], years: number, m: Margin): Plan {
  const sum = (f: (x: Price) => Cost) => items.reduce((a, x) => a + f(x).first + f(x).next * (years - 1), 0);
  const list = sum((x) => x), y = YEARS_OFF[years] ?? 0, c = countOff(items.length), off = Math.max(y, c);
  const total = Math.min(list, Math.max(Math.round((list * (1 - off / 100)) / 100) * 100, up(least(sum((x) => x.cost), m), 100)));
  return { years, list, total, pct: list ? Math.round((1 - total / list) * 100) : 0, label: total < list ? (y >= c ? `${years}년 할인` : `${items.length}개 할인`) : null };
}
