"use client";
import Link from "next/link";
import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Loading, Select, useApi, useAction, Copy, cx, toast, ask, Modal } from "@/components/ui";
import { api, mb } from "@/lib/api";
import type { ServerInfo } from "./types";
import { Overview } from "./tabs/Overview";
import { Files } from "./tabs/Files";
import { Backups } from "./tabs/Backups";
import { Startup } from "./tabs/Startup";
import { Network } from "./tabs/Network";
import { Players } from "./tabs/Players";
import { Plugins } from "./tabs/Plugins";
import { Telegram } from "./tabs/Telegram";
import { BotStatus, BotEnv, BotErrors, BotInvite, BotAlerts } from "./tabs/DiscordBot";
import { Databases } from "./tabs/Databases";
import { DbStudio } from "./tabs/DbStudio";
import { Deploy } from "./tabs/Deploy";
import { Team } from "./tabs/Team";
import { General, Automation, ScheduleTab, StatusPage } from "./tabs/Settings";
import { Sftp } from "./tabs/Sftp";
import { Env } from "./tabs/Env";
import { Discord } from "./tabs/Discord";
import { Shield } from "./tabs/Shield";
import { GameRules, MotdIcon, LiveMap, JoinLink } from "./tabs/World";
import { Billing } from "./tabs/Billing";
import { Danger } from "./tabs/Danger";
import { SetupRedirect } from "./AutoSetup";
import { FloatArt } from "@/components/Motion";
import { AdBanner } from "@/components/AdBanner";
import { Renew } from "./Renew";

type Props = { s: ServerInfo; reload: () => Promise<void> };
type Item = { id: string; label: string; icon: keyof typeof ICONS; show: boolean; el?: (p: Props) => React.ReactNode; subs?: { id: string; label: string; show: boolean; /** 설정에서 맨 아래 "고급" 묶음 */ adv?: boolean; el: (p: Props) => React.ReactNode }[] };
type Net = { allocations: { port: number; is_default: boolean }[]; domains: { hostname: string; type: string }[]; needsPort?: boolean; portStart: number | null };

/** 메뉴 아이콘 (24 칸 선) */
const ICONS = {
  ai: "M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8zM18.5 15.5l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z",
  sftp: "M4 6h16v5H4zM4 13h16v5H4zM7.5 8.5h.01M7.5 15.5h.01M11 8.5h5M11 15.5h5",
  console: "M4 5h16v14H4zM8 10l2.5 2L8 14M12.5 14H16",
  game: "M7 8h10a4 4 0 0 1 4 4v1a3 3 0 0 1-5.4 1.8L14.5 13h-5l-1.1 1.8A3 3 0 0 1 3 13v-1a4 4 0 0 1 4-4zM8 11v3M6.5 12.5h3M15.5 11.5h.01M17.5 13h.01",
  home: "M4 11 12 4l8 7v9h-5v-6H9v6H4z",
  files: "M3 7h6l2 2h10v10H3z",
  plugins: "M10 4h4v3a2 2 0 1 0 4 0V4h2v6h-3a2 2 0 1 0 0 4h3v6h-6v-3a2 2 0 1 0-4 0v3H4V4z",
  deploy: "M12 3v12m0-12-4 4m4-4 4 4M4 15v5h16v-5",
  bot: "M8 9h8a3 3 0 0 1 3 3v5H5v-5a3 3 0 0 1 3-3zM12 5v4M9 13h.01M15 13h.01",
  database: "M4 6c0-2 16-2 16 0v12c0 2-16 2-16 0zM4 6c0 2 16 2 16 0M4 12c0 2 16 2 16 0",
  players: "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 6.5M18 14.5a6 6 0 0 1 3.5 5.5",
  backups: "M4 12a8 8 0 1 0 2.4-5.7M4 4v4.5h4.5M12 8v4l3 2",
  discord: "M7 7c3-1.3 7-1.3 10 0l1.5 9c-1.5 1.2-3 2-4.5 2l-1-1.6M7 7 5.5 16c1.5 1.2 3 2 4.5 2l1-1.6M9.5 12.5h.01M14.5 12.5h.01",
  settings: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-2.8 1.2V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-2.8-1.2l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1A1.7 1.7 0 0 0 3.2 14H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.2-2.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1A1.7 1.7 0 0 0 10 3.2V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 2.8 1.2l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0 1.2 2.8H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z",
} as const;
function Icon({ name, className = "h-[18px] w-[18px]" }: { name: keyof typeof ICONS; className?: string }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={cx("shrink-0", className)} aria-hidden><path d={ICONS[name]} /></svg>;
}

const THUMB: Record<string, string> = { MINECRAFT: "minecraft", DISCORD_BOT: "discord-bot", TELEGRAM_BOT: "telegram-bot", APP: "apps", DATABASE: "database", GENERAL: "vps" };
const KIND: Record<string, string> = { MINECRAFT: "마인크래프트", DISCORD_BOT: "디스코드 봇", TELEGRAM_BOT: "텔레그램 봇", APP: "웹 · 앱", DATABASE: "데이터베이스", GENERAL: "리눅스 서버" };
/** 설치가 끝나지 않은 서버의 상태 */
const STATUS: Record<string, [string, string]> = {
  PROVISIONING: ["만드는 중", "bg-warn"], SUSPENDED: ["정지됨", "bg-bad"], EXPIRED: ["기간 끝남", "bg-bad"], INSTALL_FAILED: ["설치 실패", "bg-bad"],
};
/** 설치가 끝난 서버는 실제로 켜져 있는지를 보여 준다 */
const LIVE: Record<string, [string, string]> = {
  running: ["켜져 있음", "bg-ok"], starting: ["켜는 중", "bg-warn"], stopping: ["끄는 중", "bg-warn"], offline: ["꺼져 있음", "bg-white/40"],
};
const day = (d: string) => new Date(d).toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul", month: "long", day: "numeric" });

/** 일시정지와 점검 모드는 같은 칸을 쓰고 안내 문구로 나뉜다 */
const paused = (s: ServerInfo) => s.maintenance && s.maintenanceMsg === "일시정지됨";

/** 지금 켜져 있는지: 15초마다 + 전원 버튼을 누른 직후엔 자주. 콘솔이 알려 주는 상태("aude:state")도 듣는다 */
function useLiveState(id: string, on: boolean) {
  const [state, setState] = useState<string | null>(null);
  const tick = useCallback(async () => {
    try { const r = await api<{ state: string }>(`/api/servers/${id}/resources`); setState(r.state); } catch { setState("unknown"); }
  }, [id]);
  useEffect(() => {
    if (!on) return;
    void tick();
    const t = setInterval(tick, 15_000);
    const fromConsole = (e: Event) => { const st = (e as CustomEvent<string>).detail; if (LIVE[st]) setState(st); };
    window.addEventListener("aude:state", fromConsole);
    return () => { clearInterval(t); window.removeEventListener("aude:state", fromConsole); };
  }, [on, tick]);
  const soon = useCallback(() => { for (const ms of [1500, 4000, 8000, 15000]) setTimeout(() => void tick(), ms); }, [tick]);
  return { state, soon };
}

export function Panel({ id, back, buyDomain }: { id: string; back: { href: string; label: string }; /** 도메인 사는 화면 주소 */ buyDomain: string }) {
  const { data: s, error, reload } = useApi<ServerInfo>(`/api/servers/${id}`);
  const net = useApi<Net>(s?.permissions.network ? `/api/servers/${id}/network` : null, [s?.permissions.network]);
  // 고르기 전에는 AI 부터. AI 를 못 쓰면 데이터베이스는 연결 정보, 나머지는 콘솔
  const [picked, setMain] = useState(() => (typeof location !== "undefined" && new URLSearchParams(location.search).get("ai") === "1" ? "ai" : ""));
  const main = picked || (!s ? "" : s.permissions.ai && s.aiReady ? "ai" : s.category === "DATABASE" ? "db" : "console");
  const mcRef = useRef(false), botRef = useRef(false);
  const [sub, setSub] = useState<Record<string, string>>({});
  /** 설정의 "고급" 묶음을 펼쳤는지 */
  const [adv, setAdv] = useState<boolean | null>(null);

  // 메뉴 이동: ?tab=… 주소와 "aude:goto" 이벤트. 예전 이름도 받는다
  const go = useCallback((m: string, x?: string) => {
    const MAP: Record<string, [string, string?]> = {
      home: ["console"], overview: ["console"], world: ["game", x ?? "rules"], shield: mcRef.current ? ["game", "shield"] : ["settings", "shield"],
      discord: mcRef.current ? ["game", "discord"] : ["settings", "discord"],
      network: ["settings", "network"], billing: ["settings", "billing"], plan: ["settings", "billing"],
    };
    const SUB: Record<string, string> = { ipv6: "network", schedules: "automation", general: "general" };
    if (m === "settings" && x === "env" && botRef.current) { setMain("bot"); setSub((v) => ({ ...v, bot: "env" })); return; }
    if (m === "eula") { window.dispatchEvent(new Event("aude:eula")); return; }
    if (m === "bot" && !botRef.current) { setMain("settings"); setSub((v) => ({ ...v, settings: x === "env" ? "env" : "startup" })); return; }
    if (m === "settings" && x === "sftp") { setMain("sftp"); return; }
    if (m === "settings" && x === "danger") { setMain("settings"); setSub((v) => ({ ...v, settings: "billing" })); return; }
    if (m === "settings" && mcRef.current && (x === "startup" || x === "databases" || x === "shield")) { setMain("game"); setSub((v) => ({ ...v, game: x === "startup" ? "version" : x })); return; }
    if (m === "settings" && x && ["rules", "motd", "map", "join"].includes(x)) { setMain("game"); setSub((v) => ({ ...v, game: x })); return; }
    const [mm, xx] = MAP[m] ?? [m, x ? SUB[x] ?? x : undefined];
    setMain(mm);
    if (xx) setSub((v) => ({ ...v, [mm]: xx }));
  }, []);
  // 주소의 ?tab= 은 서버 종류를 안 뒤에 연다 (봇 관리 · 게임 메뉴는 종류마다 다르다)
  const loaded = !!s;
  useEffect(() => {
    if (!loaded) return;
    const q = new URLSearchParams(location.search), t = q.get("tab");
    if (t) go(t, q.get("sub") ?? undefined);
  }, [go, loaded]);
  useEffect(() => {
    const on = (e: Event) => { const d = (e as CustomEvent<{ main: string; sub?: string }>).detail; go(d.main, d.sub); window.scrollTo({ top: 0, behavior: "smooth" }); };
    window.addEventListener("aude:goto", on);
    return () => window.removeEventListener("aude:goto", on);
  }, [go]);
  // 콘솔과 AI 는 같은 창: 메뉴가 바뀌면 창의 모드도, 오류 카드의 "AI 로 고치기"를 누르면 메뉴도 따라간다
  const ready = !!s;
  useEffect(() => { if (ready && (main === "ai" || main === "console")) window.dispatchEvent(new CustomEvent("aude:mode", { detail: main === "ai" ? "ai" : "cmd" })); }, [main, ready]);
  useEffect(() => { const on = () => { if (s?.permissions.ai) setMain("ai"); }; window.addEventListener("aude:askai", on); return () => window.removeEventListener("aude:askai", on); }, [s?.permissions.ai]);
  const live = useLiveState(id, s?.status === "ACTIVE");
  // AI 가 일을 마치면 이름 · 점검 모드 · 전원 상태를 다시 읽는다
  const soon = live.soon;
  useEffect(() => { const on = () => { void reload(); soon(); }; window.addEventListener("aude:changed", on); return () => window.removeEventListener("aude:changed", on); }, [reload, soon]);
  if (!s) return <Loading error={error} />;

  const p = s.permissions;
  const ptero = s.backend === "PTERODACTYL";
  const mc = s.category === "MINECRAFT", redis = /redis|valkey|keydb/i.test(s.egg?.variant ?? "");
  mcRef.current = mc;
  botRef.current = s.category === "DISCORD_BOT";
  const modded = ["fabric", "forge", "neoforge", "quilt"].includes((s.mcLoader ?? s.egg?.variant ?? "").toLowerCase());

  // 메뉴: 그 종류에서 자주 쓰는 것만 위에, 나머지는 설정 안에.
  // SFTP 는 월드 · 모드처럼 큰 파일을 옮기는 게임 서버만, GitHub 배포는 웹사이트 · 프로그램만 위에 둔다
  const isDb = s.category === "DATABASE", sftpTop = mc || s.category === "GAME" || !ptero, deployTop = s.category === "APP" || s.category === "GENERAL";
  const items: Item[] = ([
    // AI: 콘솔과 같은 창을 AI 쪽으로 바꿔서 보여 준다
    { id: "ai", label: "AI", icon: "ai", show: p.ai },
    { id: "db", label: "DB", icon: "database", show: s.category === "DATABASE" && p.settings && ptero, subs: [
      { id: "connect", label: "연결", show: true, el: (x) => <DbStudio {...x} view="connect" /> },
      { id: "data", label: redis ? "데이터" : "표", show: true, el: (x) => <DbStudio {...x} view="data" /> },
      { id: "sql", label: redis ? "명령어" : "SQL", show: true, el: (x) => <DbStudio {...x} view="sql" /> },
    ] },
    { id: "console", label: "콘솔", icon: "console", show: true, el: (x) => <Overview {...x} startAi={main === "ai"} /> },
    { id: "bot", label: "봇 관리", icon: "bot", show: s.category === "DISCORD_BOT" && p.settings, subs: [
      { id: "status", label: "상태", show: true, el: (x) => <BotStatus {...x} /> },
      { id: "env", label: "환경변수", show: p["files.read"], el: (x) => <BotEnv {...x} /> },
      { id: "errors", label: "오류", show: p["console.read"], el: (x) => <BotErrors {...x} /> },
      { id: "invite", label: "초대", show: true, el: (x) => <BotInvite {...x} /> },
      { id: "alerts", label: "알림", show: true, el: (x) => <BotAlerts {...x} /> },
    ] },
    { id: "files", label: "파일", icon: "files", show: p["files.read"] && !isDb, el: (x) => <Files {...x} /> },
    { id: "sftp", label: "SFTP", icon: "sftp", show: p["files.read"] && sftpTop, el: (x) => <Sftp {...x} /> },
    { id: "backups", label: "백업", icon: "backups", show: p.backups, el: (x) => <Backups {...x} /> },
    { id: "plugins", label: modded ? "모드" : "플러그인", icon: "plugins", show: mc && p.plugins, el: (x) => <Plugins {...x} /> },
    { id: "telegram", label: "텔레그램", icon: "bot", show: s.category === "TELEGRAM_BOT" && p.settings, el: (x) => <Telegram {...x} /> },
    { id: "deploy", label: "배포", icon: "deploy", show: p.deploy && deployTop, el: (x) => <Deploy {...x} /> },
    { id: "players", label: "플레이어", icon: "players", show: mc && p.players, el: (x) => <Players {...x} /> },
    { id: "game", label: "게임", icon: "game", show: mc, subs: [
      { id: "version", label: "버전", show: mc && p.startup && ptero, el: (x) => <Startup {...x} /> },
      { id: "rules", label: "게임 규칙", show: mc && p.settings, el: (x) => <GameRules {...x} /> },
      { id: "motd", label: "MOTD · 아이콘", show: mc && p.settings, el: (x) => <MotdIcon {...x} /> },
      { id: "map", label: "실시간 지도", show: mc && p.plugins && ptero, el: (x) => <LiveMap {...x} /> },
      { id: "join", label: "화이트리스트 링크", show: mc && p.players, el: (x) => <JoinLink {...x} /> },
      { id: "discord", label: "디스코드", show: mc && p.settings, el: (x) => <Discord {...x} /> },
      { id: "shield", label: "접속 보안", show: mc, el: (x) => <Shield {...x} /> },
      { id: "databases", label: "플러그인 데이터베이스", show: mc && p.settings && ptero, el: (x) => <Databases {...x} /> },
    ] },
    { id: "settings", label: "설정", icon: "settings", show: true, subs: [
      { id: "general", label: "기본", show: p.settings, el: (x) => (
        <div className="space-y-8">
          <General {...x} />
          {mc && <Section title="홍보 · 상태 페이지"><StatusPage {...x} /></Section>}
          <Section title="처음 설치"><div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line px-5 py-4"><span className="text-sm text-muted">{s.category === "DISCORD_BOT" ? "코드와 토큰을 단계별로 다시 넣어요." : mc ? "주소 · 플러그인 · 기본 구성을 단계별로 다시 맞춰요." : s.category === "DATABASE" ? "주소와 비밀번호를 단계별로 다시 맞춰요." : "주소와 파일을 단계별로 다시 맞춰요."}</span><Link href={`/servers/${s.id}/setup`} className="rounded-full border border-white/20 px-5 py-2.5 text-sm font-bold hover:border-white/50">설치 화면 열기</Link></div></Section>
        </div>
      ) },
      { id: "network", label: "주소", show: p.network && s.category !== "DISCORD_BOT", el: (x) => <Network {...x} buyDomain={buyDomain} /> },
      { id: "env", label: "환경변수", show: !mc && p["files.read"] && s.category !== "DISCORD_BOT" && s.category !== "DATABASE", el: (x) => <Env {...x} /> },
      { id: "automation", label: "자동화", show: p.settings || (p.schedules && ptero), el: (x) => (
        <div className="space-y-8">
          {p.settings && <Automation {...x} />}
          {p.schedules && ptero && <Section title="예약 작업"><ScheduleTab {...x} /></Section>}
        </div>
      ) },
      { id: "shield", label: "보안", show: !mc && s.category !== "DISCORD_BOT", el: (x) => <Shield {...x} /> },
      { id: "team", label: "함께 관리", show: true, el: (x) => <Team {...x} /> },
      // 기간 · 연장과 삭제 · 재설치를 한 곳에
      { id: "billing", label: "기간 · 삭제", show: p.billing || p.danger, el: (x) => (
        <div className="space-y-8">
          {p.billing && <Billing {...x} />}
          {p.danger && <Section title="삭제 · 재설치"><Danger {...x} /></Section>}
        </div>
      ) },
      // 고급: 몰라도 쓰는 데 문제없는 것. 종류마다 위 메뉴에 없는 것이 여기로 온다
      { id: "startup", label: "시작 설정", adv: true, show: !mc && p.startup && ptero, el: (x) => <Startup {...x} /> },
      { id: "databases", label: "데이터베이스", adv: true, show: !mc && p.settings && ptero && s.category !== "DATABASE", el: (x) => <Databases {...x} /> },
      { id: "deploy", label: "GitHub 배포", adv: true, show: p.deploy && !deployTop && !mc && !isDb, el: (x) => <Deploy {...x} /> },
      { id: "files", label: "데이터 파일", adv: true, show: p["files.read"] && isDb, el: (x) => <Files {...x} /> },
      { id: "sftp", label: "SFTP", adv: true, show: p["files.read"] && !sftpTop, el: (x) => <Sftp {...x} /> },
      { id: "status", label: "상태 페이지", adv: true, show: !mc && p.settings, el: (x) => <StatusPage {...x} /> },
      { id: "discord", label: "디스코드", adv: true, show: !mc && p.settings && s.category !== "DISCORD_BOT", el: (x) => <Discord {...x} /> },
    ] },
  ] as Item[]).map((m) => ({ ...m, subs: m.subs?.filter((x) => x.show) })).filter((m) => m.show && (!m.subs || m.subs.length > 0));

  // 위 메뉴에 없고 설정 안에 있는 화면(봇의 SFTP 등)으로 가라고 하면 설정을 연다
  const inSettings = items.find((m) => m.id === "settings")?.subs?.some((x) => x.id === main) && !items.some((m) => m.id === main);
  const cur = items.find((m) => m.id === (inSettings ? "settings" : main)) ?? items[0]!;
  const curSub = cur.subs ? cur.subs.find((x) => x.id === (inSettings ? main : sub[cur.id])) ?? cur.subs[0]! : null;
  const advOpen = adv ?? !!curSub?.adv;
  const props = { s, reload };
  const pick = (m: string, x?: string) => {
    setMain(m); if (x) setSub((v) => ({ ...v, [m]: x }));
  };

  // 상태: 설치가 끝났으면 실제로 켜져 있는지
  const running = live.state === "running" || live.state === "starting";
  const [label, dot] = s.status === "ACTIVE" ? (LIVE[live.state ?? ""] ?? (live.state ? ["상태 확인 안 됨", "bg-white/30"] : ["확인 중", "bg-white/30"])) : STATUS[s.status] ?? [s.status, "bg-white/30"];
  // 주소는 이름(name.mine.pub)으로만
  const host = (net.data?.domains.find((d) => d.type === "SUBDOMAIN") ?? net.data?.domains[0])?.hostname ?? null;
  const def = net.data?.allocations.find((a) => a.is_default);
  const port = host && net.data?.needsPort ? def?.port ?? net.data?.portStart ?? undefined : undefined;
  const address = host ? (port ? `${host}:${port}` : host) : null;
  const showAddress = p.network && s.category !== "DISCORD_BOT" && s.category !== "TELEGRAM_BOT", canRenew = p.billing && s.status !== "SUSPENDED";

  return (
    <div className="easy-ui -mt-5 space-y-2.5 sm:mt-0 md:space-y-3">
      <SetupRedirect s={s} />
      <EulaModal s={s} reload={reload} onStarted={live.soon} />

      {/* 머리: 그림 · 이름 · 상태 · 주소 · 전원. 휴대폰에선 전원이 아래 줄로 */}
      <header className="rounded-3xl border border-line bg-[radial-gradient(70%_160%_at_0%_0%,rgba(139,107,255,.16),transparent)] p-4 md:p-5">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
          <Link href={back.href} aria-label={back.label} className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-muted transition hover:bg-white/10 hover:text-white">←</Link>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`/img/thumb/${THUMB[s.category] ?? "vps"}.webp`} alt="" className="h-11 w-11 shrink-0 rounded-xl object-cover md:h-14 md:w-14 md:rounded-2xl" />
          <div className="min-w-0 flex-1 basis-40">
            <div className="flex min-w-0 items-center gap-2">
              <h1 className="truncate text-xl font-extrabold tracking-tight md:text-2xl">{s.name}</h1>
              <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-white/10 px-2.5 py-1 text-xs font-semibold"><i className={cx("h-2 w-2 rounded-full", dot, running && "animate-pulse")} />{label}</span>
              {s.maintenance && <span className="shrink-0 whitespace-nowrap rounded-full bg-warn/15 px-2.5 py-1 text-xs font-semibold text-warn">{paused(s) ? "일시정지됨" : "점검 중"}</span>}
              {s.isStaff && <span className="hidden shrink-0 rounded-full bg-warn/15 px-2.5 py-1 text-xs font-semibold text-warn sm:inline">관리자 보기</span>}
            </div>
            <div className="mt-0.5 truncate text-xs text-muted md:text-sm">
              {s.egg?.name ?? KIND[s.category] ?? s.line}<span className="max-[420px]:hidden"> · {mb(s.limits.memoryMb)}</span> · <button onClick={() => pick("settings", "billing")} className="-my-2 py-2 underline-offset-4 hover:text-white hover:underline">{day(s.expiresAt)}까지</button>
            </div>
          </div>
          {(p.power || (canRenew && !showAddress)) && (
            <div className="flex w-full items-center gap-2 sm:w-auto">
              {/* 주소가 없는 봇은 연장을 전원 버튼 옆에 */}
              {canRenew && !showAddress && <Renew s={s} reload={reload} openBilling={() => pick("settings", "billing")} />}
              {p.power && <div className="min-w-0 flex-1"><Power s={s} state={live.state} onDone={live.soon} /></div>}
            </div>
          )}
        </div>
        {showAddress && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {<div className="flex min-w-0 max-w-full flex-1 items-center gap-3 rounded-2xl border border-white/15 bg-black/30 py-1.5 pl-4 pr-1.5 sm:flex-none">
              <span className="shrink-0 text-xs text-muted">주소</span>
              {address ? <><span className="min-w-0 flex-1 truncate font-mono text-sm font-bold md:text-base">{address}</span><Copy text={address} /></> : <span className="py-1.5 pr-2 text-sm text-muted">만드는 중이에요</span>}
            </div>}
            {canRenew && <Renew s={s} reload={reload} openBilling={() => pick("settings", "billing")} />}
            {showAddress && s.bedrock && host && def && (
              <div className="flex min-w-0 max-w-full items-center gap-2 rounded-2xl border border-white/10 bg-black/20 py-1.5 pl-4 pr-1.5 text-sm">
                <span className="shrink-0 text-xs text-muted">휴대폰 포트</span><span className="font-mono font-bold">{def.port}</span><Copy text={String(def.port)} />
              </div>
            )}
          </div>
        )}
      </header>

      {s.plan.isFree && <AdBanner category={s.category} />}

      {s.status === "EXPIRED" && <Notice>기간이 끝나 멈췄어요. {s.deleteAt ? `${day(s.deleteAt)}까지 ` : ""}<button onClick={() => pick("settings", "billing")} className="font-bold underline">연장</button>하면 그대로 돌아와요.</Notice>}
      {s.status === "SUSPENDED" && <Notice>운영 정책으로 정지됐어요. 고객지원에 문의해 주세요.</Notice>}
      {s.status === "INSTALL_FAILED" && <Notice>설치에 실패했어요. 고객지원에 문의해 주세요.</Notice>}

      {/* 큰 메뉴: 흰 알약이 고른 메뉴로 미끄러져 간다. 배포처럼 작은 메뉴가 있으면 오른쪽에 */}
      <div className="flex flex-wrap items-center gap-2">
        <div className={cx("hidden min-w-0 flex-1 sm:block", cur.id === "bot" && "sm:basis-full")}><MainNav items={items.map((m) => ({ id: m.id, label: m.label, icon: m.icon }))} value={cur.id} onChange={(id) => pick(id)} /></div>
        {/* 휴대폰: 아이콘 메뉴를 한눈에 (여섯 개면 한 줄로) */}
        <nav className={cx("grid w-full gap-0.5 rounded-2xl border border-white/15 bg-white/[0.04] p-1 sm:hidden", items.length === 6 ? "grid-cols-6" : "grid-cols-5")}>
          {items.map((m) => (
            <button key={m.id} onClick={() => pick(m.id)} aria-current={cur.id === m.id ? "page" : undefined}
              className={cx("flex flex-col items-center gap-1 whitespace-nowrap rounded-xl py-1.5 text-[12px] font-bold transition", cur.id === m.id ? "bg-white text-[#05060a]" : "text-white/75")}>
              <Icon name={m.icon} className="h-5 w-5" />{m.label}
            </button>
          ))}
        </nav>
        {cur.subs && cur.subs.length > 1 && cur.id !== "settings" && cur.id !== "game" && (
          <div key={cur.id} className="sub-in flex max-w-full gap-1 overflow-x-auto rounded-full [scrollbar-width:none] sm:shrink-0 border border-line bg-white/[0.03] p-1">
            {cur.subs.map((x) => (
              <button key={x.id} onClick={() => pick(cur.id, x.id)}
                className={cx("shrink-0 whitespace-nowrap rounded-full px-3.5 py-2.5 text-sm font-semibold transition sm:px-4", curSub?.id === x.id ? "bg-accent text-white" : "text-white/70 hover:text-white")}>{x.label}</button>
            ))}
          </div>
        )}
      </div>

      {/* 설정 · 게임의 작은 메뉴는 왼쪽 목록으로 */}
      {/* 콘솔은 다른 메뉴로 가도 연결과 기록이 이어지게 늘 붙여 두고 숨기기만 한다 */}
      <div className={cur.id === "console" || cur.id === "ai" ? "sub-in" : "hidden"}>{items.find((m) => m.id === "console")?.el?.(props)}</div>
      <Slide k={cur.id} index={items.findIndex((m) => m.id === cur.id)}>
        {(cur.id === "settings" || cur.id === "game") && cur.subs && cur.subs.length > 1 ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-[200px_minmax(0,1fr)] md:gap-6">
            <div className="md:hidden"><Select value={curSub?.id} onChange={(e) => pick(cur.id, e.target.value)} aria-label={`${cur.label} 메뉴`} className="rounded-2xl border-2 !px-5 !py-4 !text-lg font-bold">{cur.subs.map((x) => <option key={x.id} value={x.id}>{x.adv ? `고급 · ${x.label}` : x.label}</option>)}</Select></div>
            <div className="hidden gap-1 md:flex md:flex-col">
              {cur.subs.map((x, i) => (
                <Fragment key={x.id}>{x.adv && !cur.subs![i - 1]?.adv && <button onClick={() => setAdv(!advOpen)} aria-expanded={advOpen} className="mt-2 flex items-center justify-between border-t border-line px-4 pb-2 pt-4 text-left text-sm text-muted hover:text-white">고급<svg viewBox="0 0 24 24" className={cx("h-4 w-4 transition", advOpen && "rotate-180")} fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden><path d="M6 9l6 6 6-6" /></svg></button>}
                {(!x.adv || advOpen) && <button onClick={() => pick(cur.id, x.id)}
                  className={cx("whitespace-nowrap rounded-full px-4 py-2.5 text-left text-sm font-semibold transition md:rounded-xl",
                    curSub?.id === x.id ? "bg-accent/25 text-white" : "text-white/70 hover:bg-white/[0.05] hover:text-white",
                    x.id === "danger" && curSub?.id !== x.id && "text-bad")}>{x.label}</button>}</Fragment>
              ))}
            </div>
            <div key={curSub?.id} className="page-body sub-in min-w-0"><PageHead id={cur.id} sub={curSub?.id} kind={s.category} />{curSub?.el(props)}</div>
          </div>
        ) : cur.id === "console" || cur.id === "ai" ? null : <div key={curSub?.id ?? cur.id} className="page-body sub-in"><PageHead id={cur.id} sub={curSub?.id} kind={s.category} />{curSub ? curSub.el(props) : cur.el?.(props)}</div>}
      </Slide>
    </div>
  );
}

function Notice({ children }: { children: React.ReactNode }) {
  return <div className="rounded-2xl border border-bad/40 bg-bad/10 px-5 py-4 text-sm text-bad">{children}</div>;
}

/** 메뉴마다 맨 위: 큰 그림 · 제목 · 한 줄 설명. 버전 화면은 자기 머리가 따로 있다 */
const HEADS: Record<string, [art: string, title: string, sub: string]> = {
  files: ["c-attach", "파일", "서버에 있는 파일을 올리고 고쳐요."],
  sftp: ["ipv6/anywhere", "SFTP", "컴퓨터 프로그램으로 파일을 옮겨요."],
  backups: ["c-backup", "백업", "서버를 저장해 두고 필요할 때 되돌려요."],
  bot: ["discord-bot", "봇 관리", "봇을 켜는 데 필요한 것을 한눈에 봐요."],
  "bot.env": ["domains/dns", "환경변수", "토큰과 비밀번호처럼 코드에 적지 않는 값을 넣어요."],
  "bot.errors": ["ai/confirm", "오류", "어디에서 왜 오류가 났는지 알려 줘요."],
  "bot.invite": ["discord-bot", "초대", "봇을 내 디스코드 서버에 초대해요."],
  "bot.alerts": ["servers/install", "알림", "봇이 멈췄을 때 할 일을 정해요."],
  "db.connect": ["database", "연결", "봇이나 프로그램을 이 데이터베이스에 연결해요."],
  "db.data": ["domains/bucket", "저장된 데이터", "데이터를 보고 고칠 수 있어요."],
  "db.sql": ["ai/anywhere", "직접 실행", "명령을 적어서 바로 실행해요."],
  deploy: ["ai/anywhere", "배포", "GitHub 저장소의 코드를 서버에 올려요."],
  plugins: ["variant/modpack", "플러그인", "추천 플러그인을 고르거나 직접 찾아서 설치해요."],
  players: ["landing/domain", "플레이어", "접속자 · 화이트리스트 · 관리자를 관리해요."],
  "game.rules": ["games", "게임 규칙", "켜고 끄면 바로 적용돼요."],
  "game.motd": ["order/name", "MOTD · 아이콘", "서버 목록에 보이는 소개와 그림이에요."],
  "game.map": ["domains/server", "실시간 지도", "월드를 웹에서 3D 지도로 보여 줘요."],
  "game.join": ["domains/verify", "화이트리스트 링크", "링크를 받은 사람이 직접 등록해요."],
  discord: ["discord-bot", "디스코드", "디스코드 서버에서 이 서버를 관리해요."],
  shield: ["shield/gate", "접속 보안", "공격은 자동으로 막고, 나라와 IP 를 차단할 수 있어요."],
  databases: ["database", "데이터베이스", "플러그인이나 프로그램이 쓰는 MySQL 이에요."],
  "settings.general": ["order/size", "기본 설정", "이름과 공개 상태를 정해요."],
  "settings.status": ["landing/domain", "상태 페이지", "켜져 있는지 누구나 볼 수 있는 페이지예요."],
  telegram: ["discord-bot", "텔레그램", "텔레그램 봇을 연결해요."],
  "settings.network": ["landing/domain", "주소", "접속 주소를 바꾸거나 추가해요."],
  "settings.startup": ["order/version", "시작 설정", "실행 버전과 시작 변수를 정해요."],
  "settings.env": ["domains/dns", "환경 변수", "토큰처럼 코드에 적지 않는 값을 넣어요."],
  "settings.automation": ["servers/install", "자동화", "재시작 · 알림 · 예약 작업을 정해요."],
  "settings.team": ["ai/confirm", "함께 관리", "다른 사람에게 서버 권한을 나눠요."],
  "settings.billing": ["order/pay", "기간 · 삭제", "사용 기간을 늘리거나 서버를 지워요."],
};
/** 데이터베이스에서 다르게 보일 설명 */
const DB_SUB: Record<string, string> = {
  "settings.general": "이름을 바꾸거나 처음 설치를 다시 해요.",
  files: "데이터가 담긴 파일이에요. 직접 지우거나 고치면 데이터가 망가질 수 있어요.", backups: "데이터를 저장해 두고 필요할 때 되돌려요.",
  shield: "누가 연결할 수 있는지 정해요.", "settings.startup": "버전과 시작 변수를 정해요.", "settings.team": "다른 사람에게 데이터베이스 권한을 나눠요.", "settings.billing": "사용 기간을 늘리거나 데이터베이스를 지워요.",
};
/** 디스코드 봇에서 다르게 보일 설명 */
const BOT_SUB: Record<string, string> = {
  "settings.general": "이름을 바꾸거나 처음 설치를 다시 해요.",
  files: "봇 코드를 올리고 고쳐요.", backups: "봇 코드와 데이터를 저장해 두고 되돌려요.", deploy: "GitHub 저장소의 코드를 봇에 올려요.",
  databases: "봇이 쓰는 MySQL 이에요.", "settings.startup": "언어 버전과 시작 파일을 정해요.", "settings.team": "다른 사람에게 봇 권한을 나눠요.", "settings.billing": "사용 기간을 늘리거나 봇을 지워요.",
};
function PageHead({ id, sub, kind }: { id: string; sub?: string; kind: string }) {
  const own = kind === "DISCORD_BOT" ? BOT_SUB : kind === "DATABASE" ? DB_SUB : {};
  const h = HEADS[`${id}.${sub}`] ?? HEADS[sub ?? ""] ?? (sub && id !== "bot" ? undefined : HEADS[id]);
  if (!h) return null;
  return (
    <div className="mb-4 flex items-center gap-3 md:mb-5 md:gap-4">
      <FloatArt src={`/img/${h[0]}.webp`} className="h-14 w-14 md:h-20 md:w-20" />
      <div className="min-w-0"><h2 className="text-xl font-extrabold md:text-2xl">{h[1]}</h2><p className="mt-0.5 text-sm text-muted">{own[`${id}.${sub}`] ?? own[sub ?? ""] ?? own[id] ?? h[2]}</p></div>
    </div>
  );
}

/** 설정 안의 작은 묶음 제목 */
function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return <section><h3 className="mb-3 text-sm font-semibold text-muted">{title}</h3>{children}</section>;
}

/** 전원: 지금 상태에 꼭 필요한 버튼만 보여 준다. ⋯ 에 강제 종료 · 일시정지 */
function Power({ s, state, onDone }: { s: ServerInfo; state: string | null; onDone: () => void }) {
  const { busy, run } = useAction();
  const [more, setMore] = useState(false);
  const [ask1, setAsk1] = useState<"restart" | "stop" | null>(null);
  const [opts, setOpts] = useState(false);
  const [o, setO] = useState({ ingame: true, discord: true, kick: true });
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!more) return;
    const close = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setMore(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [more]);
  const mc = s.category === "MINECRAFT";
  const off = s.status !== "ACTIVE";
  // 상태마다 꼭 필요한 버튼만: 꺼짐 → 켜기 / 켜는 중 → 정지 / 켜짐 → 재시작 · 정지 / 끄는 중 → 강제 종료. 나머지는 ⋯ 안에
  const unknown = state === "unknown";
  const can = { start: state === "offline", restart: state === "running" || unknown, stop: state === "running" || state === "starting", kill: state === "stopping" };
  const inMore = { start: unknown, stop: unknown, kill: state === "running" || state === "starting" || unknown };
  const power = (a: string, msg: string) => run(a, async () => { await api(`/api/servers/${s.id}/power`, { body: { action: a } }); onDone(); }, msg);
  const later = (a: "restart" | "stop") => run(a, async () => { await api(`/api/servers/${s.id}/power`, { body: { action: a, warn: { ingame: mc && o.ingame, discord: o.discord, kick: mc && o.kick } } }); setAsk1(null); onDone(); }, `1분 뒤 ${a === "restart" ? "다시 켜요" : "꺼요"}. 알림을 보냈어요.`);
  // 켜기: 마크 약관 동의가 아직이면 동의 창부터
  const start = () => (s.needsEula ? window.dispatchEvent(new Event("aude:eula")) : void power("start", "켜는 중이에요."));
  const kill = async () => { if (await ask.confirm("저장하지 않은 데이터가 사라질 수 있어요. 강제로 끌까요?")) void power("kill", "강제로 껐어요."); };
  const item = "block w-full px-4 py-2.5 text-left text-sm hover:bg-white/[0.05] disabled:opacity-35";
  const btn = "inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-2.5 text-xs font-bold transition disabled:opacity-35 sm:gap-2 sm:px-4 sm:text-sm";
  return (
    <div className="flex items-center gap-1.5 sm:gap-2 [&>button]:min-w-0 [&>button]:flex-1 sm:[&>button]:flex-none [&>button>svg]:hidden sm:[&>button>svg]:block">
      {/* 지금 상태에서 쓸 수 있는 버튼만 */}
      {can.start && <button disabled={off || !!busy} onClick={start} className={cx(btn, "bg-ok text-[#05060a] hover:-translate-y-px")}>
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor" aria-hidden><path d="M8 5v14l11-7z" /></svg>{busy === "start" ? "켜는 중…" : "켜기"}
      </button>}
      {can.restart && <button disabled={off || !!busy} onClick={() => setAsk1("restart")} className={cx(btn, "border border-white/25 hover:border-white/50")}>
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden><path d="M20 12a8 8 0 1 1-2.4-5.7M20 4v4.5h-4.5" /></svg>재시작
      </button>}
      {can.stop && <button disabled={off || !!busy} onClick={() => setAsk1("stop")} className={cx(btn, "border border-white/25 hover:border-white/50")}>
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor" aria-hidden><rect x="6" y="6" width="12" height="12" rx="2" /></svg>정지
      </button>}
      {can.kill && <button disabled={off || !!busy} onClick={() => void kill()} className={cx(btn, "bg-bad/90 text-white hover:-translate-y-px")}>
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden><path d="M12 3v9M6.3 6.3a8 8 0 1 0 11.4 0" /></svg>강제 종료
      </button>}
      <Modal open={!!ask1} onClose={() => setAsk1(null)} title={ask1 === "stop" ? "서버 정지" : "서버 재시작"}>
        {ask1 && (
          <div className="space-y-3">
            <button disabled={!!busy} onClick={() => { const a = ask1; setAsk1(null); void power(a, a === "restart" ? "다시 켜는 중이에요." : "끄는 중이에요."); }} className="w-full rounded-2xl bg-white py-4 text-base font-bold text-[#05060a] transition hover:-translate-y-px disabled:opacity-40">지금 {ask1 === "restart" ? "재시작" : "정지"}</button>
            <button disabled={!!busy} onClick={() => void later(ask1)} className="w-full rounded-2xl border border-white/20 py-4 text-base font-bold transition hover:border-white/50 disabled:opacity-40">1분 뒤 {ask1 === "restart" ? "재시작" : "정지"}</button>
            <button type="button" onClick={() => setOpts(!opts)} aria-expanded={opts} className="mx-auto block px-3 py-1 text-sm text-muted hover:text-white">1분 뒤 알림 설정</button>
            {opts && (
              <div className="space-y-3 rounded-2xl bg-white/[0.04] p-4 text-sm">
                {mc && <label className="flex items-center gap-3"><input type="checkbox" className="accent-[#8b6bff]" checked={o.ingame} onChange={(e) => setO({ ...o, ingame: e.target.checked })} />게임 채팅으로 알리기</label>}
                <label className="flex items-center gap-3"><input type="checkbox" className="accent-[#8b6bff]" checked={o.discord} onChange={(e) => setO({ ...o, discord: e.target.checked })} />디스코드로 알리기</label>
                {mc && <label className="flex items-center gap-3"><input type="checkbox" className="accent-[#8b6bff]" checked={o.kick} onChange={(e) => setO({ ...o, kick: e.target.checked })} />저장한 뒤 접속자 내보내기</label>}
              </div>
            )}
          </div>
        )}
      </Modal>
      <div ref={box} className="relative">
        <button onClick={() => setMore((v) => !v)} aria-label="더 보기" className="grid h-10 w-10 place-items-center rounded-full border border-white/20 text-lg hover:border-white/50">⋯</button>
        {more && (
          <div className="absolute right-0 top-12 z-20 w-44 overflow-hidden rounded-2xl border border-line bg-panel py-1 shadow-2xl">
            {inMore.start && <button disabled={off || !!busy} onClick={() => { setMore(false); start(); }} className={item}>켜기</button>}
            {inMore.stop && <button disabled={off || !!busy} onClick={() => { setMore(false); setAsk1("stop"); }} className={item}>정지</button>}
            {inMore.kill && <button disabled={off || !!busy} onClick={() => { setMore(false); void kill(); }} className={cx(item, "text-bad")}>강제 종료</button>}
            <button onClick={() => { setMore(false); void run("pause", () => api(`/api/servers/${s.id}/pause`, { body: { paused: !paused(s) } }), paused(s) ? "다시 열었어요." : "일시정지했어요."); }} className="block w-full px-4 py-2.5 text-left text-sm hover:bg-white/[0.05]">{paused(s) ? "일시정지 풀기" : "일시정지"}</button>
          </div>
        )}
      </div>
    </div>
  );
}

/** 마크 약관(EULA): 위에 띄우지 않고, 켜기를 눌렀을 때만 창으로 */
function EulaModal({ s, reload, onStarted }: { s: ServerInfo; reload: () => Promise<void>; onStarted: () => void }) {
  const [open, setOpen] = useState(false);
  const [checked, setChecked] = useState(false);
  const { busy, run } = useAction();
  useEffect(() => { const on = () => setOpen(true); window.addEventListener("aude:eula", on); return () => window.removeEventListener("aude:eula", on); }, []);
  const agree = () => run("eula", async () => { await api(`/api/servers/${s.id}/eula`, { body: { agree: true, start: true } }); setOpen(false); await reload(); onStarted(); }, "동의했어요. 서버를 켜는 중이에요.");
  return (
    <Modal open={open} onClose={() => setOpen(false)} title="켜기 전에 한 번만 동의해 주세요">
      <div className="space-y-4 text-sm">
        <p className="text-muted">마인크래프트 서버를 열려면 Minecraft 약관(EULA)에 동의해야 해요.</p>
        <ul className="list-disc space-y-1 pl-5 text-muted">
          <li>서버 접속권이나 게임에 유리한 아이템을 돈 받고 팔 수 없어요.</li>
          <li>후원은 받을 수 있지만, 후원했다고 게임에서 더 유리해지면 안 돼요.</li>
        </ul>
        <a href="https://aka.ms/MinecraftEULA" target="_blank" rel="noopener noreferrer" className="inline-block font-semibold text-accent">약관 전체 읽기 ↗</a>
        <label className="flex items-start gap-2 rounded-2xl border border-line p-3"><input type="checkbox" className="mt-0.5 accent-[#8b6bff]" checked={checked} onChange={(e) => setChecked(e.target.checked)} /><span>약관을 읽었고 동의해요.</span></label>
        <button disabled={!checked || !!busy} onClick={() => void agree()} className="w-full rounded-full bg-ok py-3.5 font-bold text-[#05060a] disabled:opacity-40">{busy ? "켜는 중…" : "동의하고 켜기"}</button>
      </div>
    </Modal>
  );
}

/** 큰 메뉴. 고른 메뉴 아래로 흰 알약이 미끄러져 움직인다 */
function MainNav({ items, value, onChange }: { items: { id: string; label: string; icon: keyof typeof ICONS }[]; value: string; onChange: (id: string) => void }) {
  const nav = useRef<HTMLElement>(null);
  const [pill, setPill] = useState<{ x: number; w: number } | null>(null);
  useLayoutEffect(() => {
    const place = () => {
      const el = nav.current?.querySelector<HTMLButtonElement>(`[data-id="${value}"]`);
      if (el) setPill({ x: el.offsetLeft, w: el.offsetWidth });
    };
    place();
    const ro = new ResizeObserver(place);
    if (nav.current) ro.observe(nav.current);
    return () => ro.disconnect();
  }, [value, items.length]);
  return (
    <nav ref={nav} className="relative flex gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden rounded-full border border-white/15 bg-white/[0.04] p-1">
      {pill && <span aria-hidden className="absolute bottom-1 top-1 rounded-full bg-white shadow-[0_6px_24px_-6px_rgba(255,255,255,.35)] transition-[transform,width] duration-[420ms] ease-[cubic-bezier(.2,.8,.2,1)]" style={{ width: pill.w, transform: `translateX(${pill.x - 4}px)`, left: 4 }} />}
      {items.map((m) => (
        <button key={m.id} data-id={m.id} onClick={() => onChange(m.id)} aria-current={value === m.id ? "page" : undefined}
          className={cx("relative z-10 flex flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-full px-3 py-2.5 text-sm font-bold transition-colors duration-300", value === m.id ? "text-[#05060a]" : "text-white/75 hover:text-white")}><Icon name={m.icon} />{m.label}</button>
      ))}
    </nav>
  );
}

/** 메뉴를 옮기면 내용이 옮긴 방향(오른쪽/왼쪽)에서 미끄러져 들어온다 */
function Slide({ k, index, children }: { k: string; index: number; children: React.ReactNode }) {
  const prev = useRef(index);
  const dir = useRef<"r" | "l">("r");
  if (prev.current !== index) { dir.current = index > prev.current ? "r" : "l"; prev.current = index; }
  return <div key={k} className={dir.current === "r" ? "tab-in-r" : "tab-in-l"}>{children}</div>;
}
