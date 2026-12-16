/** DNS 레코드를 칸마다 하나씩 넣게 나누고, 저장할 때 다시 하나로 합친다 */
export type RecType = "A" | "AAAA" | "CNAME" | "MX" | "TXT" | "SRV" | "CAA" | "NS";
export type Form = { type: RecType; name: string; value: string; priority: string; weight: string; port: string; service: string; proto: string; tag: string; proxied: boolean; ttl: number };
export type Rec = { id: string; type: string; name: string; content: string; proxied: boolean; proxiable: boolean; ttl: number; priority?: number; data?: { priority?: number; weight?: number; port?: number; target?: string; flags?: number; tag?: string; value?: string } };
export const TYPES: [RecType, string, string][] = [
  ["A", "A", "이름을 서버의 IPv4 주소로 이어요."], ["AAAA", "AAAA", "이름을 서버의 IPv6 주소로 이어요."], ["CNAME", "CNAME", "이름을 다른 도메인 이름으로 이어요."], ["MX", "MX", "메일을 받을 서버를 정해요."],
  ["TXT", "TXT", "소유 확인이나 메일 인증에 쓰는 글자를 넣어요."], ["SRV", "SRV", "게임 서버처럼 포트가 있는 주소를 이어요."], ["CAA", "CAA", "HTTPS 인증서를 발급할 수 있는 곳을 정해요."], ["NS", "NS", "하위 이름을 다른 네임서버에 맡겨요."],
];
export const EMPTY: Form = { type: "A", name: "", value: "", priority: "10", weight: "5", port: "", service: "_minecraft", proto: "_tcp", tag: "issue", proxied: true, ttl: 1 };
export const SERVICES: [string, string][] = [["_minecraft", "마인크래프트"], ["_ts3", "팀스피크"], ["_sip", "인터넷 전화"], ["_sips", "인터넷 전화 (암호화)"], ["_xmpp-client", "메신저"], ["_autodiscover", "메일 자동 설정"], ["_imaps", "메일 받기"], ["_submission", "메일 보내기"]];
export const canProxy = (t: string) => ["A", "AAAA", "CNAME"].includes(t);
const num = (s: string) => /^\d{1,5}$/.test(s.trim()) && +s <= 65_535;
const under = (s: string) => { const v = s.trim().toLowerCase(); return v.startsWith("_") ? v : `_${v}`; };

/** 비었거나 틀린 칸의 이름. 없으면 null */
export function problem(f: Form): string | null {
  const v = f.value.trim(); if (!v) return "값을 넣어 주세요.";
  if (f.type === "A" && !/^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/.test(v)) return "IPv4 주소는 203.0.113.10 처럼 숫자 네 개예요.";
  if (f.type === "AAAA" && !(/^[0-9a-f:.]+$/i.test(v) && v.includes(":"))) return "IPv6 주소를 확인해 주세요.";
  if (["CNAME", "MX", "SRV", "NS"].includes(f.type) && (/^https?:|\/|\s/.test(v) || !v.includes("."))) return "https:// 없이 도메인 이름만 적어 주세요.";
  if (f.type === "MX" && !num(f.priority)) return "우선순위는 0에서 65535 사이의 숫자예요.";
  if (f.type === "SRV") { if (!f.service.trim()) return "서비스를 골라 주세요."; if (!num(f.priority) || !num(f.weight)) return "우선순위와 가중치는 0에서 65535 사이의 숫자예요."; if (!num(f.port) || +f.port < 1) return "포트는 1에서 65535 사이의 숫자예요."; }
  if (f.type === "NS" && (!f.name.trim() || f.name.trim() === "@")) return "하위 이름을 적어 주세요."; return null;
}
/** 저장할 모양 */
export function toBody(f: Form) {
  const n = f.name.trim(), v = f.value.trim().replace(/\.$/, ""), base = { type: f.type, ttl: canProxy(f.type) && f.proxied ? 1 : f.ttl };
  if (f.type === "SRV") return { ...base, name: `${under(f.service)}.${f.proto}${n && n !== "@" ? `.${n}` : ""}`, content: `${+f.priority} ${+f.weight} ${+f.port} ${v}` };
  if (f.type === "CAA") return { ...base, name: n || "@", content: `0 ${f.tag} ${v}` };
  return { ...base, name: n || "@", content: f.type === "TXT" ? f.value.trim() : v, ...(canProxy(f.type) ? { proxied: f.proxied } : {}), ...(f.type === "MX" ? { priority: +f.priority } : {}) };
}
export const shortName = (full: string, zone: string) => (full === zone ? "@" : full.endsWith(`.${zone}`) ? full.slice(0, -(zone.length + 1)) : full);
/** 있는 레코드를 칸으로 나누기 */
export function toForm(r: Rec, zone: string): Form {
  const f: Form = { ...EMPTY, type: r.type as RecType, name: shortName(r.name, zone), value: r.content, proxied: r.proxied, priority: String(r.priority ?? 10), ttl: [60, 300, 3600, 86_400].includes(r.ttl) ? r.ttl : 1 };
  if (r.type === "SRV") { const m = /^(_[^.]+)\.(_[^.]+)(?:\.(.+))?$/.exec(f.name), p = r.content.trim().split(/\s+/), d = r.data ?? {}, [w, po, ta] = p.slice(-3); return { ...f, service: m?.[1] ?? "", proto: m?.[2] ?? "_tcp", name: m?.[3] ?? "@", priority: String(d.priority ?? r.priority ?? p[0] ?? 0), weight: String(d.weight ?? w ?? 0), port: String(d.port ?? po ?? ""), value: d.target ?? ta ?? "" }; }
  if (r.type === "CAA") { const m = /^\d+\s+(\w+)\s+"?([^"]*)"?$/.exec(r.content), d = r.data ?? {}; return { ...f, tag: d.tag ?? m?.[1] ?? "issue", value: d.value ?? m?.[2] ?? "" }; }
  return f;
}
/** 목록에 보여 줄 값 */
export function showValue(r: Rec): string {
  if (r.type === "SRV") { const f = toForm(r, ""); return `${f.value}:${f.port}`; }
  return r.type === "MX" ? `${r.content} (우선순위 ${r.priority ?? 10})` : r.content;
}
