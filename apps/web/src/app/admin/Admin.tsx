"use client";
import { useEffect, useState } from "react";
import { cx, useApi, Select } from "@/components/ui";
import { AdminSearch, QuickActions, SwitchBoard } from "./Tools";
import { Resource, type FieldDef } from "./Resource";
import { AdminDashboard } from "./AdminDashboard";
import { Domains } from "./Domains";
import { Ipv6 } from "./Ipv6";
import { AdminShield } from "./AdminShield";
import { Orders, CryptoReview, Preorders, Servers, Users, Grants, NodesStatus, EggImport, Tickets, Logs, StorageRequests, TaxDocs, MailTest } from "./Sections";
import { Reviews, PromoSettings } from "./Reviews";
import { Business } from "./Business";
import { Broadcasts, Inbox } from "./Care";
import { Backups } from "./Backups";

const CATS = ["MINECRAFT", "DISCORD_BOT", "TELEGRAM_BOT", "GAME", "APP", "DATABASE", "LAVALINK", "VOICE", "GENERAL"];
const F: Record<string, FieldDef[]> = {
  plans: [{ name: "slug", label: "슬러그" }, { name: "name", label: "이름" }, { name: "category", label: "카테고리", type: "select", options: CATS }, { name: "backend", label: "백엔드", type: "select", options: ["PTERODACTYL", "LXC"] }, { name: "memoryMb", label: "RAM(MB)", type: "number" }, { name: "diskMb", label: "디스크(MB)", type: "number" }, { name: "cpuPercent", label: "CPU%", type: "number" }, { name: "databases", label: "DB 수", type: "number" }, { name: "backups", label: "백업 수", type: "number" }, { name: "allocations", label: "포트 수", type: "number" }, { name: "priceKrw", label: "가격(원/30일)", type: "number" }, { name: "isFree", label: "무료", type: "bool" }, { name: "sortOrder", label: "정렬", type: "number" }, { name: "active", label: "판매", type: "bool" }, { name: "eggId", label: "기본 템플릿 ID" }],
  eggs: [{ name: "name", label: "이름" }, { name: "category", label: "카테고리", type: "select", options: CATS }, { name: "variant", label: "종류", hint: "paper, purpur, nodejs, python, bun, terraria, mysql 등" }, { name: "pteroNestId", label: "Nest ID", type: "number" }, { name: "pteroEggId", label: "Egg ID", type: "number" }, { name: "lxcImage", label: "LXC 이미지", hint: "예: ubuntu:24.04 (VPS 용)" }, { name: "dockerImage", label: "Docker 이미지" }, { name: "startup", label: "시작 명령", type: "textarea" }, { name: "environment", label: "기본 환경변수(JSON)", type: "json" }, { name: "allowCustomImage", label: "사용자 지정 이미지 허용", type: "bool" }, { name: "enabled", label: "사용", type: "bool" }, { name: "description", label: "설명", type: "textarea" }],
  nodes: [{ name: "name", label: "이름" }, { name: "location", label: "위치" }, { name: "backend", label: "백엔드", type: "select", options: ["PTERODACTYL", "LXC"] }, { name: "pteroNodeId", label: "패널 노드 ID", type: "number" }, { name: "pteroLocationId", label: "패널 위치 ID", type: "number" }, { name: "agentUrl", label: "LXC 에이전트 URL" }, { name: "agentSecret", label: "LXC 에이전트 비밀값" }, { name: "publicHost", label: "기본 접속 호스트 (예: join.audest.kr)" }, { name: "publicIp", label: "공인 IP" }, { name: "memoryMb", label: "판매 가능 RAM(MB)", type: "number" }, { name: "diskMb", label: "판매 가능 디스크(MB)", type: "number" }, { name: "cpuPercent", label: "CPU%", type: "number" }, { name: "maintenance", label: "점검(신규 배정 중지)", type: "bool" }],
  lxcIps: [{ name: "nodeId", label: "노드 ID" }, { name: "address", label: "IP 주소" }, { name: "serverId", label: "사용 서버" }],
  coupons: [{ name: "code", label: "코드" }, { name: "percentOff", label: "할인율%", type: "number" }, { name: "amountOff", label: "할인액(원)", type: "number" }, { name: "maxUses", label: "총 사용 한도", type: "number" }, { name: "perUser", label: "1인 사용 한도", type: "number" }, { name: "usedCount", label: "사용됨", type: "number" }, { name: "minAmount", label: "최소 금액", type: "number" }, { name: "appliesTo", label: "적용 주문(쉼표)", type: "list", hint: "NEW_SERVER,RENEWAL,UPGRADE,AI_CREDIT,POINT_CHARGE 비우면 전체" }, { name: "expiresAt", label: "만료", type: "date" }],
  bankAccounts: [{ name: "bankName", label: "은행" }, { name: "accountNo", label: "계좌번호" }, { name: "holder", label: "예금주" }, { name: "active", label: "사용", type: "bool" }],
  cryptoWallets: [{ name: "asset", label: "코인", type: "select", options: ["USDT_TRC20", "USDT_SOL", "BTC", "LTC", "TRX", "SOL"] }, { name: "address", label: "입금 주소" }, { name: "active", label: "사용", type: "bool" }],
  announcements: [{ name: "message", label: "내용" }, { name: "level", label: "단계", type: "select", options: ["info", "warning", "danger"] }, { name: "active", label: "표시", type: "bool" }, { name: "startsAt", label: "시작", type: "date" }, { name: "endsAt", label: "종료", type: "date" }],
  blogPosts: [{ name: "slug", label: "슬러그" }, { name: "title", label: "제목" }, { name: "excerpt", label: "요약" }, { name: "content", label: "본문(마크다운)", type: "textarea" }, { name: "published", label: "공개", type: "bool" }, { name: "publishedAt", label: "공개일", type: "date" }],
  events: [{ name: "title", label: "제목" }, { name: "description", label: "설명", type: "textarea" }, { name: "startsAt", label: "시작", type: "date" }, { name: "endsAt", label: "종료", type: "date" }, { name: "active", label: "진행", type: "bool" }],
  linktreeLinks: [{ name: "label", label: "이름" }, { name: "url", label: "URL" }, { name: "sortOrder", label: "정렬", type: "number" }],
  discordConfig: [{ name: "key", label: "키", hint: "announceChannelId, guideChannelId, askChannelId, welcomeChannelId, serverLogChannelId, errorLogChannelId, paymentLogChannelId, adminLogChannelId, ticketCategoryId, staffRoleId, rulesChannelId, rulesText, linktreeChannelId, nodePanelChannelId, statsChannelId, modLogChannelId, tempVoiceLobbyId, crashWatchChannelId, verifiedRoleId" }, { name: "value", label: "값" }],
  siteSettings: [{ name: "key", label: "키", hint: "legal.terms / legal.refund / legal.fair-use / legal.privacy 는 {\"content\":\"마크다운\",\"updatedAt\":\"2026-01-01\"}" }, { name: "value", label: "값(JSON)", type: "json" }],
  surveys: [{ name: "title", label: "제목" }, { name: "question", label: "질문" }, { name: "options", label: "선택지(줄마다)", type: "list" }, { name: "multi", label: "복수 선택", type: "bool" }, { name: "channelId", label: "디스코드 채널 ID" }, { name: "closesAt", label: "마감", type: "date" }, { name: "active", label: "진행", type: "bool" }],
  adminRoles: [{ name: "userId", label: "사용자 ID" }, { name: "area", label: "영역", type: "select", options: ["all", "billing", "servers", "support", "discord", "content", "users", "nodes", "promo", "settings"] }],
};

const NAV: { group: string; items: { id: string; label: string }[] }[] = [
  { group: "운영", items: [{ id: "stats", label: "대시보드" }, { id: "broadcasts", label: "공지 보내기" }, { id: "orders", label: "주문 · 입금" }, { id: "crypto", label: "코인 검수" }, { id: "preorders", label: "선주문" }, { id: "servers", label: "서버" }, { id: "business", label: "기업 · 로그인" }, { id: "grants", label: "대기 승인함" }, { id: "storage", label: "저장공간 신청" }] },
  { group: "고객 관리", items: [{ id: "users", label: "회원" }, { id: "tickets", label: "고객지원" }, { id: "mails", label: "받은 메일" }, { id: "announcements", label: "사이트 배너" }] },
  { group: "인프라", items: [{ id: "shield", label: "Audefend" }, { id: "nodes", label: "노드" }, { id: "lxcIps", label: "LXC IP 풀" }, { id: "ipv6", label: "IPv6" }, { id: "eggs", label: "서버 템플릿" }, { id: "plans", label: "상품 · 가격" }, { id: "domains", label: "도메인" }, { id: "backups", label: "백업" }] },
  { group: "결제", items: [{ id: "taxDocs", label: "세금 증빙" }, { id: "coupons", label: "쿠폰" }, { id: "bankAccounts", label: "은행계좌" }, { id: "cryptoWallets", label: "코인 지갑" }] },
  { group: "커뮤니티", items: [{ id: "surveys", label: "설문" }] },
  { group: "콘텐츠", items: [{ id: "reviews", label: "후기 · 홍보" }, { id: "blogPosts", label: "블로그" }, { id: "events", label: "이벤트" }] },
  { group: "설정", items: [{ id: "switches", label: "기능 켜고 끄기" }, { id: "discordConfig", label: "디스코드 설정" }, { id: "linktreeLinks", label: "링크트리" }, { id: "siteSettings", label: "사이트 설정 · 약관" }, { id: "adminRoles", label: "관리자 권한" }, { id: "logs", label: "로그" }] },
];
const LABEL = Object.fromEntries(NAV.flatMap((g) => g.items.map((i) => [i.id, i.label])));

/** 메뉴 옆에 띄울 처리 대기 수 */
const QUEUE: Record<string, string> = { orders: "pendingOrders", crypto: "cryptoReview", preorders: "preorders", grants: "grants", tickets: "openTickets", taxDocs: "taxDocs", storage: "storage", reviews: "reviews", mails: "mails" };

export function Admin() {
  const [sec, setSecState] = useState("stats");
  const stats = useApi<{ queues: Record<string, number> }>("/api/admin/stats");
  // 주소(#orders)와 메뉴를 맞춘다: 새로고침 · 뒤로 가기에도 그 메뉴가 열려 있게
  useEffect(() => {
    const read = () => { const h = location.hash.slice(1); if (LABEL[h]) setSecState(h); };
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);
  // 메뉴를 옮길 때마다 처리 대기 수를 새로 (방금 처리한 건 숫자에서 빠지게)
  const [start, setStart] = useState<string>(), [find, setFind] = useState("");
  const setSec = (id: string, begin?: string, q = "") => { setStart(begin); setFind(q); setSecState(id); history.replaceState(null, "", `#${id}`); window.scrollTo({ top: 0 }); void stats.reload(); };
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[200px_1fr]">
      {/* 휴대폰: 메뉴가 많아서 목록에서 고른다 */}
      <div className="lg:hidden"><Select value={sec} onChange={(e) => setSec(e.target.value)} aria-label="관리자 메뉴" className="!px-5 !py-3.5 !text-base font-bold">{NAV.flatMap((g) => g.items.map((i) => { const n = QUEUE[i.id] ? stats.data?.queues[QUEUE[i.id]!] ?? 0 : 0; return <option key={i.id} value={i.id}>{`${i.label}${n ? ` (${n})` : ""}`}</option>; }))}</Select></div>
      <aside className="no-bar hidden gap-1 overflow-x-auto lg:sticky lg:top-20 lg:block lg:max-h-[calc(100vh-6rem)] lg:space-y-5 lg:self-start lg:overflow-y-auto lg:pb-6">
        {NAV.map((g) => (
          <div key={g.group} className="flex gap-1 lg:block lg:space-y-0.5">
            <div className="hidden px-4 pb-1 text-xs font-semibold text-muted/70 lg:block">{g.group}</div>
            {g.items.map((i) => {
              const n = QUEUE[i.id] ? stats.data?.queues[QUEUE[i.id]!] ?? 0 : 0;
              return (
                <button key={i.id} onClick={() => setSec(i.id)} className={cx("flex w-full items-center justify-between gap-2 whitespace-nowrap rounded-xl px-4 py-2 text-left text-sm font-semibold transition", sec === i.id ? "bg-accent/20 text-white" : "text-muted hover:bg-white/[0.04] hover:text-white")}>
                  {i.label}{n > 0 && <span className="rounded-full bg-warn/20 px-2 text-xs text-warn">{n}</span>}
                </button>
              );
            })}
          </div>
        ))}
      </aside>
      <div className="min-w-0 space-y-5">
      <AdminSearch open={(s, q) => setSec(s, undefined, q)} />
      <div key={`${sec}${find}`} className="sub-in min-w-0 space-y-5">
        {sec === "stats" && <><QuickActions go={setSec} /><AdminDashboard go={setSec} /><MailTest /></>}
        {sec === "orders" && <Orders find={find} />}
        {sec === "crypto" && <CryptoReview />}
        {sec === "preorders" && <Preorders />}
        {sec === "servers" && <Servers find={find} />}
        {sec === "users" && <Users find={find} />}
        {sec === "business" && <Business />}
        {sec === "grants" && <Grants />}
        {sec === "tickets" && <Tickets />}
        {sec === "mails" && <Inbox />}
        {sec === "broadcasts" && <Broadcasts start={start} />}
        {sec === "switches" && <SwitchBoard />}
        {sec === "storage" && <StorageRequests />}
        {sec === "taxDocs" && <TaxDocs />}
        {sec === "reviews" && <><PromoSettings /><Reviews /></>}
        {sec === "nodes" && <><NodesStatus /><Resource res="nodes" title="노드" fields={F.nodes!} columns={["name", "location", "backend", "pteroNodeId", "publicIp", "memoryMb", "maintenance"]} /></>}
        {sec === "eggs" && <><EggImport /><Resource res="eggs" title="서버 템플릿" fields={F.eggs!} columns={["name", "category", "variant", "pteroEggId", "lxcImage", "allowCustomImage", "enabled"]} /></>}
        {sec === "logs" && <Logs />}
        {sec === "shield" && <AdminShield />}
        {sec === "domains" && <Domains />}
        {sec === "ipv6" && <Ipv6 />}
        {sec === "backups" && <Backups />}
        {F[sec] && !["nodes", "eggs"].includes(sec) && <Resource key={sec} res={sec} title={LABEL[sec]!} fields={F[sec]!} columns={sec === "plans" ? ["name", "category", "memoryMb", "diskMb", "cpuPercent", "priceKrw", "isFree", "active"] : undefined} pk={sec === "discordConfig" || sec === "siteSettings" ? "key" : "id"} />}
      </div>
      </div>
    </div>
  );
}
