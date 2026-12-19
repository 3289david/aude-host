import type { SideItem } from "@/components/SideNav";

/** 도메인 하나를 열었을 때의 왼쪽 메뉴. 화면(DomainView)의 칸과 이름이 같다 */
export const domainNav = (id: string, home: string, back: string): SideItem[] => {
  const at = (tab: string) => `/domains/${id}?tab=${tab}`;
  return [
    { href: home, label: back, icon: "back", exact: true }, { href: `/domains/${id}`, label: "개요", icon: "home", tabs: true }, { href: at("dns"), label: "DNS", icon: "dns" }, { href: at("ddns"), label: "동적 DNS", icon: "net" }, { href: at("mail"), label: "메일", icon: "mail" }, { href: at("analytics"), label: "통계", icon: "clock" },
    { group: "보안", href: at("https"), label: "HTTPS", icon: "lock" }, { href: at("security"), label: "보안", icon: "shield" }, { href: at("log"), label: "막은 요청", icon: "queue" }, { href: at("crawlers"), label: "크롤러", icon: "globe" },
    { group: "성능", href: at("speed"), label: "속도", icon: "pulse" }, { href: at("cache"), label: "캐시", icon: "db" }, { href: at("redirects"), label: "규칙", icon: "list" }, { href: at("backup"), label: "예비 서버", icon: "servers" },
    { group: "관리", href: at("check"), label: "점검", icon: "tools" }, { href: at("care"), label: "등록 · 보호", icon: "key" },
  ];
};
