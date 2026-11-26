// IP 별 속도 제한, 위반 점수, 임시 차단, 재접속 확인 목록

/** 토큰 버킷: capacity 만큼 몰아서 허용하고 refillPerSec 속도로 다시 채운다 */
export class RateLimiter {
  private buckets = new Map<string, { tokens: number; at: number }>();
  constructor(private capacity: number, private refillPerSec: number) {}
  take(key: string, now = Date.now()): boolean {
    let b = this.buckets.get(key);
    if (!b) { b = { tokens: this.capacity, at: now }; this.buckets.set(key, b); }
    b.tokens = Math.min(this.capacity, b.tokens + ((now - b.at) / 1000) * this.refillPerSec);
    b.at = now;
    if (b.tokens < 1) return false;
    b.tokens -= 1;
    return true;
  }
  sweep(now = Date.now()) {
    const full = (this.capacity / this.refillPerSec) * 1000;
    for (const [k, b] of this.buckets) if (now - b.at > full) this.buckets.delete(k);
  }
  get size() { return this.buckets.size; }
}

/** 만료 시간이 있는 집합 (차단 목록, 확인된 IP 등) */
export class ExpiringSet {
  private m = new Map<string, number>();
  add(key: string, ms: number, now = Date.now()) { this.m.set(key, now + ms); }
  has(key: string, now = Date.now()): boolean {
    const exp = this.m.get(key);
    if (exp === undefined) return false;
    if (exp <= now) { this.m.delete(key); return false; }
    return true;
  }
  /** 남은 ms (없으면 0) */
  remaining(key: string, now = Date.now()): number { const e = this.m.get(key); return e && e > now ? e - now : 0; }
  delete(key: string) { this.m.delete(key); }
  sweep(now = Date.now()) { for (const [k, e] of this.m) if (e <= now) this.m.delete(k); }
  get size() { return this.m.size; }
}

/** 위반 점수: 일정 시간 안에 threshold 번 위반하면 true (차단할 때) */
export class Strikes {
  private m = new Map<string, { n: number; at: number }>();
  constructor(private threshold: number, private windowMs: number) {}
  hit(key: string, now = Date.now()): boolean {
    const s = this.m.get(key);
    if (!s || now - s.at > this.windowMs) { this.m.set(key, { n: 1, at: now }); return this.threshold <= 1; }
    s.n++; s.at = now;
    if (s.n >= this.threshold) { this.m.delete(key); return true; }
    return false;
  }
  sweep(now = Date.now()) { for (const [k, s] of this.m) if (now - s.at > this.windowMs) this.m.delete(k); }
}

/** 초당 새 연결 수 (최근 1초 창) */
export class RateMeter {
  private times: number[] = [];
  mark(now = Date.now()) { this.times.push(now); this.trim(now); }
  perSecond(now = Date.now()) { this.trim(now); return this.times.length; }
  private trim(now: number) { let i = 0; while (i < this.times.length && now - this.times[i]! > 1000) i++; if (i) this.times.splice(0, i); }
}
