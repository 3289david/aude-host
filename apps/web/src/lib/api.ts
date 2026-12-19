"use client";

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

/** 로그인이 끝나 401 을 받은 GET 주소. 같은 주소를 몇 초마다 다시 부르는 화면이 서버를 계속 두드리지 않게 한다 (새로고침하면 비워진다) */
const signedOut = new Set<string>();

export async function api<T = unknown>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  const method = opts.method ?? (opts.body !== undefined ? "POST" : "GET");
  if (method === "GET" && signedOut.has(path)) throw new ApiError(401, "로그인이 끝났어요. 다시 로그인해 주세요.");
  const res = await fetch(path, {
    method,
    headers: opts.body !== undefined ? { "Content-Type": "application/json" } : undefined,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    credentials: "same-origin",
  });
  const text = await res.text();
  let data: unknown = undefined;
  try { data = text ? JSON.parse(text) : undefined; } catch { data = text; }
  if (res.status === 401 && method === "GET") signedOut.add(path);
  if (!res.ok) throw new ApiError(res.status, (data as { error?: string })?.error ?? `요청 실패 (${res.status})`);
  return data as T;
}

export const krw = (n: number) => `${n.toLocaleString("ko-KR")}원`;
export const mb = (n: number) => (n >= 1024 ? `${(n / 1024).toFixed(n % 1024 === 0 ? 0 : 1)} GB` : `${Math.round(n)} MB`);
export const bytes = (n: number) => (n >= 1073741824 ? `${(n / 1073741824).toFixed(2)} GB` : n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : n >= 1024 ? `${(n / 1024).toFixed(1)} KB` : `${n} B`);
/** 날짜 · 시간: "2026년 11월 25일 오후 7:38" */
export const dt = (d: string | Date | null | undefined) => (d ? new Date(d).toLocaleString("ko-KR", { timeZone: "Asia/Seoul", year: "numeric", month: "long", day: "numeric", hour: "numeric", minute: "2-digit" }) : "-");
export const ago = (d: string | Date) => {
  const s = (Date.now() - new Date(d).getTime()) / 1000;
  if (s < 60) return "방금";
  if (s < 3600) return `${Math.floor(s / 60)}분 전`;
  if (s < 86400) return `${Math.floor(s / 3600)}시간 전`;
  return `${Math.floor(s / 86400)}일 전`;
};

/** 간단한 브라우저 지문 (알트 탐지 보조) */
export async function fingerprint(): Promise<string> {
  const parts = [navigator.userAgent, navigator.language, screen.width, screen.height, screen.colorDepth, Intl.DateTimeFormat().resolvedOptions().timeZone, navigator.hardwareConcurrency];
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(parts.join("|")));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 40);
}
