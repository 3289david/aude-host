/** 로그인 뒤 돌아올 주소: 지금 주소에 붙은 값(?tab= · ?renew= 등)까지 그대로 */
export function backTo(path: string, sp: Record<string, string | string[] | undefined>) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(sp)) if (typeof v === "string") q.set(k, v);
  const s = q.toString();
  return `/login?next=${encodeURIComponent(s ? `${path}?${s}` : path)}`;
}
