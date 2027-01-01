import type { SideItem } from "@/components/SideNav";

/** 도메인 화면의 큰 메뉴와 그 안의 작은 메뉴. 왼쪽 메뉴와 화면 위의 작은 메뉴가 같이 쓴다. 첫 번째가 메뉴를 눌렀을 때 열리는 화면 */
export const DOMAIN_MENU: { label: string; icon: SideItem["icon"]; tabs: [tab: string, label: string][] }[] = [
  { label: "DNS", icon: "dns", tabs: [["dns", "레코드"], ["ddns", "동적 DNS"]] },
  { label: "메일", icon: "mail", tabs: [["mail", "메일"]] },
  { label: "통계", icon: "clock", tabs: [["analytics", "통계"]] },
  { label: "보안", icon: "shield", tabs: [["security", "공격 막기"], ["https", "HTTPS"], ["crawlers", "크롤러"], ["log", "막은 요청"]] },
  { label: "속도", icon: "pulse", tabs: [["speed", "속도"], ["cache", "캐시"]] },
  { label: "규칙", icon: "list", tabs: [["redirects", "규칙"], ["backup", "예비 서버"]] },
  { label: "관리", icon: "key", tabs: [["care", "등록 · 보호"], ["check", "점검"]] },
];

/** 도메인 하나를 열었을 때의 왼쪽 메뉴 */
export const domainNav = (id: string, home: string, back: string): SideItem[] => [
  { href: home, label: back, icon: "back", exact: true },
  { href: `/domains/${id}`, label: "개요", icon: "home", tabs: true },
  ...DOMAIN_MENU.map((m) => ({ href: `/domains/${id}?tab=${m.tabs[0]![0]}`, label: m.label, icon: m.icon, also: m.tabs.map(([t]) => t) })),
];
