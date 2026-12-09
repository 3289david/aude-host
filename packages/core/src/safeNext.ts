// 브라우저에서도 쓰는 함수라 node 모듈을 가져오지 않는다

/** 로그인 뒤 돌아갈 주소: 이 사이트 안의 경로만 (//evil.com, /\evil.com 같은 외부 주소는 막는다) */
export function safeNext(next: string | null | undefined, fallback = "/dashboard"): string {
  if (!next || !next.startsWith("/") || next.startsWith("//")) return fallback;
  if (next.includes("\\") || /[\u0000-\u001f\u007f]/.test(next)) return fallback;
  return next;
}
