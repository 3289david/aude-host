// 예약 시간(cron 5칸: 분 시 일 월 요일). 시간은 한국 시간으로 본다 (서머타임 없음).
const KST = 9 * 3600_000;
const RANGE: [number, number][] = [[0, 59], [0, 23], [1, 31], [1, 12], [0, 7]];

/** "*\/5", "1,15", "9-18", "9-18/2" → 맞는 숫자들 */
function field(s: string, [lo, hi]: [number, number]): Set<number> {
  const out = new Set<number>();
  for (const part of s.split(",")) {
    const m = /^(\*|\d+)(?:-(\d+))?(?:\/(\d+))?$/.exec(part);
    if (!m || (m[1] === "*" && m[2])) throw new Error("예약 시간 형식이 맞지 않아요. (예: */5 * * * *)");
    const step = m[3] ? Number(m[3]) : 1, a = m[1] === "*" ? lo : Number(m[1]), b = m[2] ? Number(m[2]) : m[1] === "*" || m[3] ? hi : a;
    if (a < lo || b > hi || a > b || step < 1) throw new Error("예약 시간의 숫자를 확인해 주세요.");
    for (let i = a; i <= b; i += step) out.add(i);
  }
  return out;
}
export function parseCron(expr: string) {
  const p = expr.trim().split(/\s+/);
  if (p.length !== 5) throw new Error("예약 시간은 '분 시 일 월 요일' 다섯 칸이에요.");
  const [min, hour, day, month, dow] = p.map((x, i) => field(x, RANGE[i]!)) as [Set<number>, Set<number>, Set<number>, Set<number>, Set<number>];
  if (dow.has(7)) dow.add(0);
  return { min, hour, day, month, dow, anyDay: p[2] === "*", anyDow: p[4] === "*" };
}
/** 다음 실행 시각. 4년 안에 없으면 null (예: 2월 30일) */
export function nextRun(expr: string, after = new Date()): Date | null {
  const c = parseCron(expr);
  let t = new Date(Math.floor((after.getTime() + KST) / 60_000) * 60_000 + 60_000);
  const end = t.getTime() + 4 * 366 * 86_400_000;
  while (t.getTime() < end) {
    // 일과 요일을 둘 다 적으면 둘 중 하나만 맞아도 된다 (cron 관례)
    const d = c.day.has(t.getUTCDate()), w = c.dow.has(t.getUTCDay()), okDay = c.anyDay ? w : c.anyDow ? d : d || w;
    if (!c.month.has(t.getUTCMonth() + 1)) { t = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 1)); continue; }
    if (!okDay) { t = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate() + 1)); continue; }
    if (!c.hour.has(t.getUTCHours())) { t = new Date(Math.floor(t.getTime() / 3600_000) * 3600_000 + 3600_000); continue; }
    if (!c.min.has(t.getUTCMinutes())) { t = new Date(t.getTime() + 60_000); continue; }
    return new Date(t.getTime() - KST);
  }
  return null;
}
