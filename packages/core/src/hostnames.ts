// 서브도메인/호스트 이름 검사 (서버 도메인과 사이트 도메인이 같은 이름공간을 쓴다)
import { db, t, eq } from "@aude/db";
import { subdomainBases } from "./cloudflare";

export const RESERVED_SUBS = new Set(["www", "api", "admin", "panel", "mail", "status", "ssh", "sftp", "node", "proxy", "app", "dashboard", "blog", "docs", "sites"]);
export const SUB_RE = /^[a-z0-9](?:[a-z0-9-]{1,30}[a-z0-9])?$/;
export const HOST_RE = /^(?=.{4,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

/** "name" 또는 "name.mine.pub" 를 이름과 도메인으로 나눈다. 도메인을 생략하면 첫 번째 도메인 */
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
  const [a, b, c, d] = await Promise.all([
    db.query.domains.findFirst({ where: eq(t.domains.hostname, hostname) }),
    db.query.siteDomains.findFirst({ where: eq(t.siteDomains.hostname, hostname) }),
    db.query.bucketSites.findFirst({ where: eq(t.bucketSites.hostname, hostname) }),
    db.query.linkHosts.findFirst({ where: eq(t.linkHosts.hostname, hostname) }),
  ]);
  return !!(a || b || c || d);
}
