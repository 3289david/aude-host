/** 글자를 복사한다. 새 방법이 막힌 곳(http 주소 등)에서는 예전 방법으로 한 번 더 */
export async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* 아래에서 다시 */ }
  const el = document.createElement("textarea"), back = document.activeElement as HTMLElement | null;
  el.value = text; el.style.cssText = "position:fixed;opacity:0"; (back?.closest("[role=dialog]") ?? document.body).appendChild(el); el.select();
  let ok = false; try { ok = document.execCommand("copy"); } catch { /* 복사 막힘 */ }
  el.remove(); back?.focus(); return ok;
}
