import "server-only";
import { headers, cookies } from "next/headers";
import { appUrl, accountsUrl, domainUrl, businessUrl, businessDashUrl, docsUrl, cloudUrl } from "@aude/core/env";

/** 사용자가 보는 서비스. 한 서비스 안에서는 주소와 메뉴가 바뀌지 않는다 (다른 서비스로는 전환 버튼으로만) */
export type SiteId = "servers" | "domains" | "business" | "account" | "docs" | "cloud";
export const SITES: Record<SiteId, { tag: string; name: string; desc: string; home: string; url: (p?: string) => string; landing: () => string }> = {
  servers: { tag: "서버", name: "Audest 서버", desc: "게임 · 봇 · 웹사이트 서버", home: "/dashboard", url: appUrl, landing: () => (process.env.MARKETING_URL || appUrl("/")).replace(/\/$/, "") + "/" },
  domains: { tag: "도메인", name: "Audest Domains", desc: "도메인 구매 · DNS · 메일", home: "/domains", url: domainUrl, landing: () => domainUrl("/") },
  business: { tag: "기업", name: "Audest Business", desc: "팀 · 회사 SSO · 서비스 로그인", home: "/workspaces", url: businessDashUrl, landing: () => businessUrl("/") },
  cloud: { tag: "클라우드", name: "Audest Cloud", desc: "저장소 · 예약 · 대기열 · 로그", home: "/cloud", url: cloudUrl, landing: () => cloudUrl("/") },
  docs: { tag: "가이드", name: "Audest 가이드", desc: "사용 방법 · 자주 묻는 질문 · API", home: "/docs", url: docsUrl, landing: () => docsUrl("/") },
  account: { tag: "계정", name: "Audest 계정", desc: "로그인 · 보안 · 결제 내역", home: "/account", url: accountsUrl, landing: () => accountsUrl("/login") },
};
const hostOf = (u?: string) => { try { return u ? new URL(u).host.toLowerCase() : ""; } catch { return ""; } };
const HOSTS: [SiteId, () => string | undefined][] = [
  ["account", () => process.env.ACCOUNTS_URL], ["domains", () => process.env.DOMAIN_URL], ["business", () => process.env.BUSINESS_DASH_URL], ["business", () => process.env.BUSINESS_URL], ["docs", () => process.env.DOCS_URL], ["cloud", () => process.env.CLOUD_URL],
];
const BY_PATH: [SiteId, RegExp][] = [["account", /^\/(account|login|register|oauth|qr|forgot-password|reset-password)(\/|$)/], ["domains", /^\/(domains|about\/domains)(\/|$)/], ["cloud", /^\/(cloud|about\/cloud)(\/|$)/], ["business", /^\/(workspaces|about\/business)(\/|$)/]];

export async function siteId(): Promise<SiteId> {
  const h = await headers(), full = (h.get("host") ?? "").toLowerCase(), bare = full.split(":")[0]!;
  const hit = HOSTS.find(([, u]) => { const x = hostOf(u()); return !!x && (x === full || x === bare); });
  if (hit) return hit[0];
  // 주소를 나누지 않았거나 같은 와이파이의 휴대폰으로 볼 때는 화면으로 구분한다
  const path = h.get("x-aude-at") ?? "";
  const split = !!process.env.ACCOUNTS_URL && !/^\d{1,3}(\.\d{1,3}){3}$/.test(bare);
  return split ? "servers" : BY_PATH.find(([, r]) => r.test(path))?.[0] ?? "servers";
}
/** 계정 화면에 오기 전에 쓰던 서비스 (돌아가기 버튼) */
export async function cameFrom(): Promise<Exclude<SiteId, "account" | "docs">> {
  const v = (await cookies()).get("aude_from")?.value;
  return v === "domains" || v === "business" || v === "cloud" ? v : "servers";
}
/** 주소 하나가 어느 서비스의 것인지 (로그인 화면에 "Audest Domains에 로그인해요" 라고 알려 줄 때) */
export function siteOfUrl(url: string): SiteId {
  let u: URL; try { u = new URL(url); } catch { return "servers"; }
  return BY_PATH.find(([, r]) => r.test(u.pathname))?.[0] ?? HOSTS.find(([, x]) => hostOf(x()) === u.host)?.[0] ?? "servers";
}
