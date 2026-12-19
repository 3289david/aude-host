"use client";
import Link from "next/link";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Loading, useApi, useAction, Copy, cx, toast, ask, Modal } from "@/components/ui";
import { api } from "@/lib/api";
import type { ServerInfo, TabProps } from "./types";
import { Overview } from "./tabs/Overview";
import { Files } from "./tabs/Files";
import { Backups } from "./tabs/Backups";
import { Startup } from "./tabs/Startup";
import { Network } from "./tabs/Network";
import { Ipv6 } from "./tabs/Ipv6";
import { Players } from "./tabs/Players";
import { Plugins } from "./tabs/Plugins";
import { Telegram } from "./tabs/Telegram";
import { DiscordBot } from "./tabs/DiscordBot";
import { Databases } from "./tabs/Databases";
import { Deploy } from "./tabs/Deploy";
import { Team } from "./tabs/Team";
import { General, Automation, ScheduleTab, StatusPage, Access } from "./tabs/Settings";
import { Env } from "./tabs/Env";
import { Discord } from "./tabs/Discord";
import { Shield } from "./tabs/Shield";
import { GameRules, MotdIcon, LiveMap, JoinLink, AutoSetup as McAutoSetup } from "./tabs/World";
import { Billing } from "./tabs/Billing";
import { Danger } from "./tabs/Danger";
import { AutoSetup } from "./AutoSetup";

type Props = { s: ServerInfo; reload: () => Promise<void> };
type Sub = { id: string; label: string; show: boolean; el: (p: Props) => React.ReactNode };
type Main = { id: string; label: string; subs: Sub[] };

const STATUS: Record<string, [string, string]> = {
  ACTIVE: ["실행 중", "bg-ok"], PROVISIONING: ["만드는 중", "bg-warn"], SUSPENDED: ["정지됨", "bg-bad"],
  EXPIRED: ["만료됨", "bg-bad"], INSTALL_FAILED: ["설치 실패", "bg-bad"],
};
const LIVE: Record<string, [string, string]> = {
  running: ["실행 중", "bg-ok"], starting: ["켜는 중", "bg-warn"], stopping: ["끄는 중", "bg-warn"], offline: ["꺼짐", "bg-white/40"],
};

/** 서버가 지금 켜져 있는지 (15초마다). 못 물어보면 "unknown" */
function useLiveState(id: string, on: boolean) {
  const [state, setState] = useState<string | null>(null);
  useEffect(() => {
    if (!on) return;
    let stop = false;
    const tick = async () => {
      try { const r = await api<{ state: string }>(`/api/servers/${id}/resources`); if (!stop) setState(r.state); }
      catch { if (!stop) setState("unknown"); }
    };
    void tick();
    const t = setInterval(tick, 15_000);
    return () => { stop = true; clearInterval(t); };
  }, [id, on]);
  return state;
}

const day = (d: string) => new Date(d).toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul", month: "long", day: "numeric" });
type Net = { allocations: { ip: string; port: number; is_default: boolean }[]; domains: { hostname: string; type: string }[]; connectHost?: string; publicIp: string | null; needsPort?: boolean };

export function Panel({ id, back }: { id: string; back: { href: string; label: string } }) {
  const { data: s, error, reload } = useApi<ServerInfo>(`/api/servers/${id}`);
  const net = useApi<Net>(s?.permissions.network ? `/api/servers/${id}/network` : null, [s?.permissions.network]);
  const [main, setMain] = useState("console");
  // ?tab=shield 처럼 바로 열 탭
  const [startAi, setStartAi] = useState(false);
  const [sub, setSub] = useState<Record<string, string>>({});
  useEffect(() => {
    const q = new URLSearchParams(location.search), t = q.get("tab"), sb = q.get("sub");
    // 예전 주소: ?tab=shield · ?tab=players · ?tab=world · sub=ipv6 · sub=schedules
    const OLD: Record<string, [string, string?]> = { shield: ["settings", "shield"], players: ["game", "players"], world: ["game", sb ?? "rules"] };
    const SUB: Record<string, string> = { ipv6: "network", schedules: "automation" };
    if (t) { const [m, x] = OLD[t] ?? [t, sb ? SUB[sb] ?? sb : undefined]; setMain(m); if (x) setSub((v) => ({ ...v, [m]: x })); }
  }, []);
  // 다른 화면(처음이라면 안내 등)에서 메뉴를 열 때: window 에 "aude:goto" { main, sub }
  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent<{ main: string; sub?: string }>).detail;
      const OLD: Record<string, [string, string?]> = { shield: ["settings", "shield"], players: ["game", "players"], world: ["game", d.sub ?? "rules"] };
      const SUB: Record<string, string> = { ipv6: "network", schedules: "automation" };
      const [m, x] = OLD[d.main] ?? [d.main, d.sub ? SUB[d.sub] ?? d.sub : undefined];
      setMain(m); if (x) setSub((v) => ({ ...v, [m]: x })); window.scrollTo({ top: 0, behavior: "smooth" });
    };
    window.addEventListener("aude:goto", on);
    return () => window.removeEventListener("aude:goto", on);
  }, []);
  const live = useLiveState(id, s?.status === "ACTIVE");
  if (!s) return <Loading error={error} />;
  const p = s.permissions;
  const ptero = s.backend === "PTERODACTYL";
  const mc = s.category === "MINECRAFT";
  // 모드 로더 서버(Fabric · Forge · NeoForge · Quilt)는 "플러그인" 대신 "모드"
  const modded = ["fabric", "forge", "neoforge", "quilt"].includes((s.mcLoader ?? s.egg?.variant ?? "").toLowerCase());

  // 큰 메뉴 5개 + 그 안의 작은 메뉴. 권한·종류에 안 맞는 것은 숨긴다
  const mains: Main[] = ([
    { id: "console", label: "콘솔", subs: [{ id: "console", label: "콘솔", show: true, el: (x) => <Overview {...x} startAi={startAi} /> }] },
    // 디스코드 봇 전용: 토큰 연결 · 초대 링크 · 상태 · 자동 재시작 알림 · 시작 템플릿
    { id: "bot", label: "봇 관리", subs: [{ id: "bot", label: "봇 관리", show: p.settings && s.category === "DISCORD_BOT", el: (x) => <DiscordBot {...x} /> }] },
    { id: "files", label: "파일", subs: [{ id: "files", label: "파일", show: p["files.read"], el: (x) => <Files {...x} /> }] },
    { id: "backups", label: "백업", subs: [{ id: "backups", label: "백업", show: p.backups, el: (x) => <Backups {...x} /> }] },
    mc
      ? { id: "plugins", label: modded ? "모드" : "플러그인", subs: [{ id: "plugins", label: modded ? "모드" : "플러그인", show: p.plugins, el: (x) => <Plugins {...x} /> }] }
      : { id: "deploy", label: "배포", subs: [
        { id: "deploy", label: "GitHub 배포", show: p.deploy, el: (x) => <Deploy {...x} /> },
        { id: "telegram", label: "텔레그램", show: p.settings && s.category === "TELEGRAM_BOT", el: (x) => <Telegram {...x} /> },
      ] },
    // 마인크래프트: 플레이어 · 월드를 한 메뉴로
    { id: "game", label: "게임", subs: mc ? [
      { id: "players", label: "플레이어", show: p.players, el: (x) => <Players {...x} /> },
      { id: "rules", label: "게임 규칙", show: p.settings, el: (x) => <GameRules {...x} /> },
      { id: "motd", label: "MOTD · 아이콘", show: p.settings, el: (x) => <MotdIcon {...x} /> },
      { id: "map", label: "실시간 지도", show: p.plugins && ptero, el: (x) => <LiveMap {...x} /> },
      { id: "join", label: "화이트리스트 링크", show: p.players, el: (x) => <JoinLink {...x} /> },
    ] : [] },
    { id: "settings", label: "설정", subs: [
      // 일반 안에: 이름 · 유지보수 + 상태 페이지 + 디스코드 연동
      { id: "general", label: "일반", show: p.settings, el: (x) => (
        <div className="space-y-8">
          {p.settings && <General {...x} />}
          {p.settings && <Section title="홍보 · 상태 페이지"><StatusPage {...x} /></Section>}
          {ptero && <Section title="디스코드 연동"><Discord {...x} /></Section>}
        </div>
      ) },
      { id: "startup", label: s.category === "MINECRAFT" ? "버전" : "시작 설정", show: p.startup && ptero, el: (x) => <Startup {...x} /> },
      { id: "env", label: "환경변수", show: s.category !== "MINECRAFT" && p["files.read"], el: (x) => <Env {...x} /> },
      { id: "databases", label: "데이터베이스", show: p.settings && ptero && s.category !== "DATABASE", el: (x) => <Databases {...x} /> },
      // 주소 · 포트 · IPv6 를 한 곳에
      { id: "network", label: "주소", show: p.network, el: (x) => (
        <div className="space-y-8">
          <Network {...x} />
          <Section title="IPV6"><Ipv6 {...x} /></Section>
        </div>
      ) },
      { id: "shield", label: "보안", show: true, el: (x) => <Shield {...x} /> },
      { id: "automation", label: "자동화", show: p.settings || (p.schedules && ptero), el: (x) => (
        <div className="space-y-8">
          {p.settings && <Automation {...x} />}
          {p.schedules && ptero && <Section title="예약 작업"><ScheduleTab {...x} /></Section>}
        </div>
      ) },
      { id: "team", label: "함께 관리", show: true, el: (x) => <Team {...x} /> },
      { id: "billing", label: "기간 · 연장", show: p.billing, el: (x) => <Billing {...x} /> },
      // 고급: 외부 프로그램 접속(SFTP · SSH) · 삭제 · 재설치
      { id: "advanced", label: "고급", show: p["files.read"] || p.danger, el: (x) => (
        <div className="space-y-8">
          {p["files.read"] && <Section title="외부 프로그램 접속"><Access {...x} /></Section>}
          {p.danger && <Section title="삭제 · 재설치"><Danger {...x} /></Section>}
        </div>
      ) },
    ] },
  ] as Main[]).map((m) => ({ ...m, subs: m.subs.filter((x) => x.show) })).filter((m) => m.subs.length > 0);

  const cur = mains.find((m) => m.id === main) ?? mains[0]!;
  const curSub = cur.subs.find((x) => x.id === sub[cur.id]) ?? cur.subs[0]!;
  const props = { s, reload };
  // 설치가 끝난 서버는 실제로 켜져 있는지를 보여준다
  const [label, dot] = s.status === "ACTIVE" ? (LIVE[live ?? ""] ?? (live ? ["연결 안 됨", "bg-bad"] : ["확인 중", "bg-white/30"])) : STATUS[s.status] ?? [s.status, "bg-muted"];
  const def = net.data?.allocations.find((a) => a.is_default);
  // 주소는 늘 이름(name.mine.pub 등)으로만 보여 준다. IP:포트 는 보여 주지 않는다
  const host = (net.data?.domains.find((d) => d.type === "SUBDOMAIN") ?? net.data?.domains[0])?.hostname ?? null;
  const addr = host;
  const addrPort = host && net.data?.needsPort && def ? def.port : undefined;
  const bedrockAddr = def && host ? { host, port: def.port } : null;
  const bedrockAble = s.category === "MINECRAFT" && s.backend === "PTERODACTYL" && ["paper", "purpur", "spigot", "folia"].includes((s.egg?.variant ?? "").toLowerCase());
  const goBilling = () => { setMain("settings"); setSub((x) => ({ ...x, settings: "billing" })); };

  return (
    <div className="space-y-6">
      {s.category === "MINECRAFT" && s.backend === "PTERODACTYL"
        ? <McSetupPopup s={s} reload={reload} />
        : <AutoSetup s={s} onStarted={() => { setStartAi(true); setMain("console"); }} />}
      {/* 머리: 이름 · 상태 · 주소 · 전원 */}
      <header className="rounded-[2rem] border border-line bg-[radial-gradient(60%_140%_at_0%_0%,rgba(139,107,255,.2),transparent)] p-6 md:p-8">
        <Link href={back.href} className="text-sm text-muted transition hover:text-white">← {back.label}</Link>
        <div className="mt-3 flex flex-wrap items-start justify-between gap-5">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="truncate text-3xl font-extrabold tracking-tight md:text-4xl">{s.name}</h1>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold"><i className={cx("h-2 w-2 rounded-full", dot, s.status === "ACTIVE" && "animate-pulse")} />{label}</span>
              {s.maintenance && <span className="rounded-full bg-warn/15 px-3 py-1 text-xs font-semibold text-warn">일시정지됨</span>}
              {s.isStaff && <span className="rounded-full bg-warn/15 px-3 py-1 text-xs font-semibold text-warn">관리자 보기</span>}
            </div>
            {(addr || bedrockAble) && (
              <div className="mt-4 flex flex-wrap items-stretch gap-2">
                <Addr label="서버 주소" value={addr} port={addrPort} />
                {bedrockAble && <Bedrock s={s} addr={bedrockAddr} reload={reload} />}
              </div>
            )}
            <div className="mt-3 text-sm text-muted">
              {s.egg?.name ?? s.line} · <button onClick={goBilling} className="underline-offset-4 hover:text-white hover:underline">{day(s.expiresAt)}까지</button>
            </div>
          </div>
          {p.power && <Power s={s} reload={reload} />}
        </div>
      </header>

      {s.needsEula && s.status === "ACTIVE" && <EulaCard s={s} reload={reload} />}
      {s.status === "EXPIRED" && <Notice>기간이 끝나 멈췄어요. {s.deleteAt ? `${day(s.deleteAt)}까지 ` : ""}<button onClick={goBilling} className="font-bold underline">연장</button>하면 그대로 돌아와요.</Notice>}
      {s.status === "SUSPENDED" && <Notice>운영 정책으로 정지됐어요. 고객지원에 문의해 주세요.</Notice>}
      {s.status === "INSTALL_FAILED" && <Notice>설치에 실패했어요. 고객지원에 문의해 주세요.</Notice>}

      {/* 큰 메뉴: 흰 알약이 고른 메뉴로 미끄러져 간다 */}
      {/* 큰 메뉴와 작은 메뉴(파일·백업 등)를 한 줄에. 설정의 작은 메뉴는 왼쪽 목록으로 */}
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1"><MainNav items={mains.map((m) => ({ id: m.id, label: m.label }))} value={cur.id} onChange={setMain} /></div>
        {cur.subs.length > 1 && cur.id !== "settings" && cur.id !== "game" && (
          <div key={cur.id} className="sub-in flex shrink-0 gap-1 rounded-full border border-line bg-white/[0.03] p-1">
            {cur.subs.map((x) => (
              <button key={x.id} onClick={() => setSub((v) => ({ ...v, [cur.id]: x.id }))}
                className={cx("whitespace-nowrap rounded-full px-4 py-2.5 text-sm font-semibold transition", curSub.id === x.id ? "bg-accent text-white" : "text-muted hover:text-white")}>{x.label}</button>
            ))}
          </div>
        )}
      </div>

      {/* 작은 메뉴 (2개 이상일 때만) */}
      <Slide k={cur.id} index={mains.findIndex((m) => m.id === cur.id)}>
      {(cur.id === "settings" || cur.id === "game") && cur.subs.length > 1 ? (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-[200px_1fr]">
          <div className="flex gap-1 overflow-x-auto md:flex-col">
            {cur.subs.map((x) => (
              <button key={x.id} onClick={() => setSub((v) => ({ ...v, [cur.id]: x.id }))}
                className={cx("whitespace-nowrap rounded-full px-4 py-2 text-left text-sm font-semibold transition md:rounded-xl",
                  curSub.id === x.id ? "bg-accent/20 text-white" : "text-muted hover:bg-white/[0.04] hover:text-white",
                  x.id === "danger" && curSub.id !== x.id && "text-bad/80")}>{x.label}</button>
            ))}
          </div>
          <div key={curSub.id} className="sub-in min-w-0">{curSub.el(props)}</div>
        </div>
      ) : <div key={curSub.id} className="sub-in">{curSub.el(props)}</div>}
      </Slide>
    </div>
  );
}

function Notice({ children }: { children: React.ReactNode }) {
  return <div className="rounded-2xl border border-bad/40 bg-bad/10 px-5 py-4 text-sm text-bad">{children}</div>;
}

/** 전원: 켜기 · 재시작 · 끄기 + ⋯ (강제 종료, 일시정지) */
function Power({ s, reload }: Props) {
  const { busy, run } = useAction();
  const [more, setMore] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!more) return;
    const close = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setMore(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [more]);
  const off = s.status !== "ACTIVE";
  const power = (a: string, msg: string) => run(a, () => api(`/api/servers/${s.id}/power`, { body: { action: a } }), msg);
  // 재시작 · 끄기: 바로 할지, 1분 뒤(알림 · 내보내기) 할지 고른다
  const mc = s.category === "MINECRAFT";
  const [ask1, setAsk1] = useState<"restart" | "stop" | null>(null);
  const [o, setO] = useState({ ingame: true, discord: true, kick: true });
  const later = (a: "restart" | "stop") => run(a, async () => { await api(`/api/servers/${s.id}/power`, { body: { action: a, warn: { ingame: mc && o.ingame, discord: o.discord, kick: mc && o.kick } } }); setAsk1(null); }, `1분 뒤 ${a === "restart" ? "다시 켜요" : "꺼요"}. 알림을 보냈어요.`);
  const btn = "rounded-full px-5 py-2.5 text-sm font-bold transition disabled:opacity-40";
  return (
    <div className="flex items-center gap-2">
      <button disabled={off || !!busy} onClick={() => s.needsEula ? window.dispatchEvent(new Event("aude:eula")) : void power("start", "켜는 중이에요.")} className={cx(btn, "bg-ok text-[#05060a] hover:-translate-y-px")}>켜기</button>
      <button disabled={off || !!busy} onClick={() => setAsk1("restart")} className={cx(btn, "border border-white/20 hover:border-white/50")}>재시작</button>
      <button disabled={off || !!busy} onClick={() => setAsk1("stop")} className={cx(btn, "border border-white/20 hover:border-white/50")}>끄기</button>
      <Modal open={!!ask1} onClose={() => setAsk1(null)} title={ask1 === "stop" ? "서버 끄기" : "서버 다시 켜기"}>
        {ask1 && (
          <div className="space-y-4">
            <button disabled={!!busy} onClick={() => { const a = ask1; setAsk1(null); void power(a, a === "restart" ? "다시 켜는 중이에요." : "끄는 중이에요."); }} className="w-full rounded-2xl border border-line px-5 py-4 text-left transition hover:border-white/40">
              <div className="font-bold">바로 {ask1 === "restart" ? "다시 켜기" : "끄기"}</div><div className="text-sm text-muted">지금 바로 해요.</div>
            </button>
            <div className="rounded-2xl border border-accent/50 bg-accent/10 p-5">
              <div className="font-bold">1분 뒤에 {ask1 === "restart" ? "다시 켜기" : "끄기"}</div>
              <div className="mt-3 space-y-2 text-sm">
                {mc && <label className="flex items-center gap-2"><input type="checkbox" className="accent-[#8b6bff]" checked={o.ingame} onChange={(e) => setO({ ...o, ingame: e.target.checked })} />게임 안에 알리기 (&quot;1분 뒤 서버를 …&quot;)</label>}
                <label className="flex items-center gap-2"><input type="checkbox" className="accent-[#8b6bff]" checked={o.discord} onChange={(e) => setO({ ...o, discord: e.target.checked })} />디스코드로 알리기 <span className="text-xs text-muted">(설정 › 자동화에서 연결한 채널)</span></label>
                {mc && <label className="flex items-center gap-2"><input type="checkbox" className="accent-[#8b6bff]" checked={o.kick} onChange={(e) => setO({ ...o, kick: e.target.checked })} />그때 접속한 사람 모두 내보내기 (저장한 뒤)</label>}
              </div>
              <button disabled={!!busy} onClick={() => void later(ask1)} className="mt-4 w-full rounded-full bg-white py-3 text-sm font-bold text-[#05060a] transition hover:-translate-y-px disabled:opacity-40">1분 뒤에 {ask1 === "restart" ? "다시 켜기" : "끄기"}</button>
            </div>
          </div>
        )}
      </Modal>
      <div ref={box} className="relative">
        <button onClick={() => setMore((v) => !v)} aria-label="더 보기" className="grid h-10 w-10 place-items-center rounded-full border border-white/20 text-lg hover:border-white/50">⋯</button>
        {more && (
          <div className="absolute right-0 top-12 z-20 w-44 overflow-hidden rounded-2xl border border-line bg-panel py-1 shadow-2xl">
            <button disabled={off} onClick={async () => { setMore(false); if (await ask.confirm("저장하지 않은 데이터가 사라질 수 있어요. 강제로 끌까요?")) void power("kill", "강제로 껐어요."); }} className="block w-full px-4 py-2.5 text-left text-sm text-bad hover:bg-white/[0.05] disabled:opacity-40">강제 종료</button>
            <button onClick={() => { setMore(false); void run("pause", async () => { await api(`/api/servers/${s.id}/pause`, { body: { paused: !s.maintenance } }); await reload(); }, s.maintenance ? "다시 열었어요." : "일시정지했어요."); }} className="block w-full px-4 py-2.5 text-left text-sm hover:bg-white/[0.05]">{s.maintenance ? "일시정지 풀기" : "일시정지"}</button>
          </div>
        )}
      </div>
    </div>
  );
}

/** 큰 메뉴. 고른 메뉴 아래로 흰 알약이 미끄러져 움직인다 */
function MainNav({ items, value, onChange }: { items: { id: string; label: string }[]; value: string; onChange: (id: string) => void }) {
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
    <nav ref={nav} className="relative flex gap-1 overflow-x-auto rounded-full border border-line bg-white/[0.03] p-1">
      {pill && <span aria-hidden className="absolute bottom-1 top-1 rounded-full bg-white shadow-[0_6px_24px_-6px_rgba(255,255,255,.35)] transition-[transform,width] duration-[420ms] ease-[cubic-bezier(.2,.8,.2,1)]" style={{ width: pill.w, transform: `translateX(${pill.x - 4}px)`, left: 4 }} />}
      {items.map((m) => (
        <button key={m.id} data-id={m.id} onClick={() => onChange(m.id)}
          className={cx("relative z-10 flex-1 whitespace-nowrap rounded-full px-5 py-2.5 text-sm font-semibold transition-colors duration-300", value === m.id ? "text-[#05060a]" : "text-muted hover:text-white")}>{m.label}</button>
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

/** 접속 주소 한 칸 */
function Addr({ label, value, port, note }: { label: string; value: string | null; port?: number; note?: string }) {
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-white/15 bg-black/30 py-2 pl-4 pr-2">
      <span className="text-xs text-muted">{label}</span>
      {value
        ? <><span className="font-mono text-base font-bold md:text-lg">{value}</span><Copy text={value} /></>
        : <span className="text-sm text-muted">주소를 만드는 중이에요</span>}
      {value && port !== undefined && <><span className="text-xs text-muted">포트</span><span className="font-mono text-base font-bold md:text-lg">{port}</span><Copy text={String(port)} /></>}
      {value && note && <span className="rounded-full bg-warn/15 px-2 py-0.5 text-[11px] font-semibold text-warn">{note}</span>}
    </div>
  );
}

/** Bedrock(모바일 · 콘솔) 서버 주소. 꺼져 있으면 켜기 버튼 */
function Bedrock({ s, addr, reload }: { s: TabProps["s"]; addr: { host: string; port: number } | null; reload: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  if (s.bedrock) {
    const ready = s.bedrock === "ON";
    return <Addr label="휴대폰 · 콘솔 주소" value={addr?.host ?? null} port={addr?.port} note={ready ? undefined : s.bedrock === "INSTALLED" ? "한 번 켜면 열려요" : "준비 중"} />;
  }
  if (!s.permissions.plugins) return null;
  return (
    <button disabled={busy} onClick={async () => { setBusy(true); try { await api(`/api/servers/${s.id}/bedrock`, { method: "POST" }); toast.ok("휴대폰 · 콘솔(베드락) 접속을 준비할게요."); await reload(); } catch (e) { toast.err(e); } finally { setBusy(false); } }}
      className="rounded-2xl border border-dashed border-line px-4 text-sm font-semibold text-muted transition hover:border-white/40 hover:text-white disabled:opacity-50">
      {busy ? "켜는 중…" : "+ 휴대폰 · 콘솔 주소 만들기"}
    </button>
  );
}

/** 마인크래프트 EULA: 주인이 한 번 동의하면 eula.txt 를 대신 써 준다 */
function EulaCard({ s, reload }: Props) {
  const [open, setOpen] = useState(false);
  const [checked, setChecked] = useState(false);
  const { busy, run } = useAction();
  useEffect(() => { const on = () => setOpen(true); window.addEventListener("aude:eula", on); return () => window.removeEventListener("aude:eula", on); }, []);
  const agree = (start: boolean) => run("eula", async () => { await api(`/api/servers/${s.id}/eula`, { body: { agree: true, start } }); setOpen(false); await reload(); }, start ? "동의했어요. 서버를 켜는 중이에요." : "동의했어요.");
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-warn/40 bg-warn/10 px-5 py-4">
        <div className="text-sm"><b>마인크래프트 EULA 에 동의해야 서버를 켤 수 있어요.</b><p className="mt-0.5 text-muted">마인크래프트 서버를 열려면 Mojang 의 최종 사용자 약관에 동의해야 해요. 동의하면 eula.txt 는 저희가 맞춰 둘게요.</p></div>
        {s.permissions.power && <button onClick={() => setOpen(true)} className="rounded-full bg-white px-5 py-2.5 text-sm font-bold text-[#05060a]">약관 보고 동의하기</button>}
      </div>
      <Modal open={open} onClose={() => setOpen(false)} title="마인크래프트 EULA">
        <div className="space-y-4 text-sm">
          <p className="text-muted">서버를 열기 전에 Minecraft 최종 사용자 라이선스 계약(EULA)을 읽어 주세요. 서버로 돈을 벌거나 유료 아이템을 팔 때 지켜야 할 규칙이 들어 있어요.</p>
          <a href="https://aka.ms/MinecraftEULA" target="_blank" rel="noopener noreferrer" className="inline-block font-semibold text-accent">Minecraft EULA 읽기 ↗</a>
          <ul className="list-disc space-y-1 pl-5 text-muted">
            <li>서버 접속권이나 게임에 영향을 주는 아이템을 돈 받고 팔 수 없어요.</li>
            <li>후원은 받을 수 있지만, 후원했다고 게임에서 더 유리해지면 안 돼요.</li>
            <li>만 14세 미만은 보호자와 함께 읽어 주세요.</li>
          </ul>
          <label className="flex items-start gap-2 rounded-2xl border border-line p-3"><input type="checkbox" className="mt-0.5 accent-[#8b6bff]" checked={checked} onChange={(e) => setChecked(e.target.checked)} /><span>Minecraft EULA 를 읽었고 동의해요.</span></label>
          <div className="flex flex-wrap justify-end gap-2">
            <button disabled={!checked || !!busy} onClick={() => void agree(false)} className="rounded-full border border-white/20 px-5 py-2.5 font-bold disabled:opacity-40">동의만 하기</button>
            <button disabled={!checked || !!busy} onClick={() => void agree(true)} className="rounded-full bg-ok px-5 py-2.5 font-bold text-[#05060a] disabled:opacity-40">동의하고 켜기</button>
          </div>
        </div>
      </Modal>
    </>
  );
}

/** 설정 › 일반 안의 작은 묶음 제목 */
function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return <section><h3 className="mb-3 text-sm font-semibold tracking-widest text-muted">{title}</h3>{children}</section>;
}

/** 마크 자동 세팅: 서버를 처음 만들었을 때(하루 안) 한 번 팝업으로. "aude:autosetup" 으로 다시 열 수 있다 */
function McSetupPopup({ s, reload }: { s: ServerInfo; reload: () => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const key = `aude-mc-setup-seen-${s.id}`;
  useEffect(() => {
    const fresh = Date.now() - new Date(s.createdAt).getTime() < 86_400_000;
    try { if (s.status === "ACTIVE" && s.permissions.plugins && fresh && !localStorage.getItem(key)) setOpen(true); } catch { /* 저장소를 못 쓰면 띄우지 않는다 */ }
    const on = () => setOpen(true);
    window.addEventListener("aude:autosetup", on);
    return () => window.removeEventListener("aude:autosetup", on);
  }, [s.id, s.status]); // eslint-disable-line react-hooks/exhaustive-deps
  const close = () => { try { localStorage.setItem(key, "1"); } catch { /* 무시 */ } setOpen(false); };
  return (
    <Modal open={open} onClose={close} title="처음 설치했어요 · 자동 세팅">
      <p className="mb-4 text-sm text-muted">버튼 한 번으로 모바일 접속 · 필수 플러그인 · 한국어를 맞춰 드려요. 나중에 &apos;처음이라면&apos; 에서도 열 수 있어요.</p>
      <McAutoSetup s={s} reload={reload} />
    </Modal>
  );
}
