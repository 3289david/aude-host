// 전화 소리 다루기: 8kHz μ-law · A-law · PCM16 사이를 바꾸고, WAV 를 읽고 쓴다. 안에서는 늘 8kHz PCM16(모노)만 쓴다.
export type Codec = "mulaw" | "alaw" | "pcm16" | "pcm16be";
export const RATE = 8000;

const muDec = new Int16Array(256), aDec = new Int16Array(256);
for (let i = 0; i < 256; i++) {
  const u = ~i & 0xff, t = (((u & 0x0f) << 3) + 0x84) << ((u & 0x70) >> 4);
  muDec[i] = u & 0x80 ? 0x84 - t : t - 0x84;
  const a = i ^ 0x55, e = (a & 0x70) >> 4; let v = (a & 0x0f) << 4;
  v = e === 0 ? v + 8 : (v + 0x108) << (e - 1);
  aDec[i] = a & 0x80 ? v : -v;
}
function muEnc(x: number): number {
  const sign = x < 0 ? 0x80 : 0; const v = Math.min(Math.abs(x), 32635) + 0x84;
  let e = 7; for (let m = 0x4000; (v & m) === 0 && e > 0; e--, m >>= 1);
  return ~(sign | (e << 4) | ((v >> (e + 3)) & 0x0f)) & 0xff;
}
function aEnc(x: number): number {
  const sign = x >= 0 ? 0x80 : 0; const v = Math.min(Math.abs(x), 32635);
  let e = 7; for (let m = 0x4000; (v & m) === 0 && e > 0; e--, m >>= 1);
  return (sign | (e << 4) | ((v >> (e === 0 ? 4 : e + 3)) & 0x0f)) ^ 0x55;
}
export function decode(b: Buffer, c: Codec, rate = RATE): Int16Array {
  let s: Int16Array;
  if (c === "mulaw" || c === "alaw") { const t = c === "mulaw" ? muDec : aDec; s = new Int16Array(b.length); for (let i = 0; i < b.length; i++) s[i] = t[b[i]!]!; }
  else { s = new Int16Array(b.length >> 1); for (let i = 0; i < s.length; i++) s[i] = c === "pcm16be" ? b.readInt16BE(i * 2) : b.readInt16LE(i * 2); }
  return resample(s, rate, RATE);
}
export function encode(s: Int16Array, c: Codec, rate = RATE): Buffer {
  const x = resample(s, RATE, rate);
  if (c === "mulaw" || c === "alaw") { const f = c === "mulaw" ? muEnc : aEnc, b = Buffer.allocUnsafe(x.length); for (let i = 0; i < x.length; i++) b[i] = f(x[i]!); return b; }
  const b = Buffer.allocUnsafe(x.length * 2); for (let i = 0; i < x.length; i++) { if (c === "pcm16be") b.writeInt16BE(x[i]!, i * 2); else b.writeInt16LE(x[i]!, i * 2); } return b;
}
/** 낮출 때는 구간 평균(간단한 저역 통과), 높일 때는 직선으로 잇기 */
export function resample(s: Int16Array, from: number, to: number): Int16Array {
  if (from === to || !s.length) return s;
  const k = from / to, n = Math.floor(s.length / k), out = new Int16Array(n);
  for (let i = 0; i < n; i++) {
    if (k > 1) { const a = Math.floor(i * k), b = Math.max(a + 1, Math.min(s.length, Math.floor((i + 1) * k))); let t = 0; for (let j = a; j < b; j++) t += s[j]!; out[i] = t / (b - a); }
    else { const p = i * k, a = Math.floor(p), f = p - a; out[i] = s[a]! * (1 - f) + (s[a + 1] ?? s[a]!) * f; }
  }
  return out;
}
export const concat = (xs: Int16Array[]) => { const o = new Int16Array(xs.reduce((n, x) => n + x.length, 0)); let p = 0; for (const x of xs) { o.set(x, p); p += x.length; } return o; };
export const rms = (s: Int16Array) => { let t = 0; for (const v of s) t += v * v; return Math.sqrt(t / (s.length || 1)); };

export function toWav(s: Int16Array): Buffer {
  const d = encode(s, "pcm16"), h = Buffer.alloc(44);
  h.write("RIFF", 0); h.writeUInt32LE(36 + d.length, 4); h.write("WAVEfmt ", 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(RATE, 24); h.writeUInt32LE(RATE * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write("data", 36); h.writeUInt32LE(d.length, 40);
  return Buffer.concat([h, d]);
}
/** 우리가 만든 16비트 모노 WAV 만 읽는다 */
export function fromWav(b: Buffer): Int16Array {
  const rate = b.readUInt32LE(24); let p = 12;
  while (p + 8 <= b.length) { const n = b.readUInt32LE(p + 4); if (b.toString("ascii", p, p + 4) === "data") return decode(b.subarray(p + 8, p + 8 + n), "pcm16", rate); p += 8 + n + (n & 1); }
  return new Int16Array(0);
}
