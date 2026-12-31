// .env 파일 읽기 · 고치기. 고친 줄만 바꾸고 주석과 여러 줄로 된 값은 그대로 둔다 (화면과 서버가 같이 쓴다)
type Seg = { k: string | null; v: string; raw: string };

function split(text: string): Seg[] {
  const lines = text.split("\n"), out: Seg[] = [];
  for (let i = 0; i < lines.length; i++) {
    const one = lines[i]!, l = one.trim(), eq = l.indexOf("=");
    const k = eq > 0 && !l.startsWith("#") ? l.slice(0, eq).trim().replace(/^export[ \t]+/, "") : "";
    if (!k || /\s/.test(k)) { out.push({ k: null, v: "", raw: one }); continue; }
    const first = l.slice(eq + 1).trim(), q = first[0];
    if (q === '"' || q === "'" || q === "`") {
      // 닫는 따옴표가 다음 줄에 있으면 (인증 키처럼) 이어서 읽는다
      let body = first.slice(1), end = close(body, q), n = i;
      while (end < 0 && n + 1 < lines.length && n - i < 200) { body += `\n${lines[++n]!.replace(/\r$/, "")}`; end = close(lines[n]!, q) < 0 ? -1 : close(body, q); }
      if (end >= 0) { const v = body.slice(0, end); out.push({ k, v: q === '"' ? v.replace(/\\"/g, '"') : v, raw: lines.slice(i, n + 1).join("\n") }); i = n; continue; }
    }
    const note = first.search(/\s#/);
    out.push({ k, v: (note < 0 ? first : first.slice(0, note)).trim(), raw: one });
  }
  return out;
}
function close(x: string, q: string) { for (let i = 0; i < x.length; i++) { if (q === '"' && x[i] === "\\") i++; else if (x[i] === q) return i; } return -1; }
/** 빈칸이나 따옴표가 있으면 감싼다. 안에 없는 따옴표를 골라서 내용이 바뀌지 않게 한다 */
const quote = (v: string) => (!/[\s#"'`]/.test(v) ? v : !v.includes("'") ? `'${v}'` : `"${v.replace(/"/g, '\\"')}"`);

export type EnvRow = { k: string; v: string };
export const envRows = (text: string): EnvRow[] => [...parseEnv(text)].map(([k, v]) => ({ k, v }));
export const parseEnv = (text: string): Map<string, string> => new Map(split(text).flatMap((x) => (x.k ? [[x.k, x.v] as [string, string]] : [])));

/** rows 대로 맞춘 새 내용. 값이 그대로인 줄은 손대지 않는다 */
export function mergeEnv(text: string, rows: EnvRow[]): string {
  const want = new Map(rows.map((r) => [r.k, r.v])), last = parseEnv(text), out: string[] = [];
  for (const x of split(text)) {
    if (!x.k) { out.push(x.raw); continue; }
    if (!want.has(x.k)) continue;
    const v = want.get(x.k)!;
    out.push(v === last.get(x.k) && v === x.v ? x.raw : `${x.k}=${quote(v)}`);
    want.delete(x.k);
  }
  while (out.length && !out[out.length - 1]!.trim()) out.pop();
  for (const [k, v] of want) out.push(`${k}=${quote(v)}`);
  return out.length ? `${out.join("\n")}\n` : "";
}
export const setEnv = (text: string, add: Record<string, string>) => mergeEnv(text, [...new Map([...parseEnv(text), ...Object.entries(add)])].map(([k, v]) => ({ k, v })));
export const dropEnv = (text: string, name: string) => mergeEnv(text, envRows(text).filter((x) => x.k !== name));
