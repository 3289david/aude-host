import type { SideItem } from "@/components/SideNav";

/** 도메인 하나를 열었을 때의 왼쪽 메뉴. 화면(DomainView)의 칸과 이름이 같다 */
export const domainNav = (id: string, home: string, back: string): SideItem[] => {
  const at = (tab: string) => `/domains/${id}?tab=${tab}`;
  return [
    { href: home, label: back, icon: "back", exact: true }, { href: `/domains/${id}`, label: "개요", icon: "home", tabs: true }, { href: at("dns"), label: "DNS", icon: "dns" }, { href: at("security"), label: "보안", icon: "shield" }, { href: at("log"), label: "막은 요청", icon: "queue" }, { href: at("redirects"), label: "규칙", icon: "list" },
    { href: at("speed"), label: "속도 · HTTPS", icon: "pulse" }, { href: at("backup"), label: "예비 서버", icon: "servers" }, { href: at("mail"), label: "메일", icon: "mail" }, { href: at("links"), label: "짧은 주소", icon: "link" }, { href: at("forms"), label: "문의 폼", icon: "help" }, { href: at("check"), label: "사이트 검사", icon: "tools" }, { href: at("analytics"), label: "통계", icon: "clock" }, { href: at("care"), label: "등록 · 보호", icon: "lock" },
  ];
};
