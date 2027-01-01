// 서브도메인/호스트 이름 검사 (서버 도메인과 사이트 도메인이 같은 이름공간을 쓴다)
import { db, t, eq } from "@aude/db";
import { cloudflare, subdomainBases } from "./cloudflare";

export const RESERVED_SUBS = new Set(["www", "api", "admin", "panel", "mail", "status", "ssh", "sftp", "node", "proxy", "app", "dashboard", "blog", "docs", "sites"]);
export const SUB_RE = /^[a-z0-9](?:[a-z0-9-]{1,30}[a-z0-9])?$/;
export const HOST_RE = /^(?=.{4,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

/** "name" 또는 "name.krl.kr" 를 이름과 도메인으로 나눈다. 도메인을 생략하면 첫 번째 도메인 */
export function splitSubdomain(input: string, base?: string): { sub: string; base: string } {
  const v = input.toLowerCase().trim();
  const bases = subdomainBases();
  const hit = bases.find((b) => v.endsWith(`.${b}`));
  const sub = hit ? v.slice(0, -(hit.length + 1)) : v;
  const chosen = hit ?? base?.toLowerCase() ?? bases[0];
  if (!chosen || !bases.includes(chosen)) throw new Error("지원하지 않는 도메인이에요.");
  return { sub, base: chosen };
}

export async function hostTaken(hostname: string): Promise<boolean> {
  const [a, b, c] = await Promise.all([
    db.query.domains.findFirst({ where: eq(t.domains.hostname, hostname) }),
    db.query.siteDomains.findFirst({ where: eq(t.siteDomains.hostname, hostname) }),
    db.query.bucketSites.findFirst({ where: eq(t.bucketSites.hostname, hostname) }),
  ]);
  return !!(a || b || c);
}

/** DNS 에 이미 있는 이름인지 (우리가 직접 넣어 둔 mail · api 같은 이름을 손님이 가져가지 못하게). 확인하지 못하면 만들 때 오류로 알 수 있다 */
export async function dnsTaken(hostname: string, base: string): Promise<boolean> {
  if (!process.env.CF_API_TOKEN) return false;
  return cloudflare.findRecords(hostname, base).then((r) => r.length > 0, () => false);
}
