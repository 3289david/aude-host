"use client";
// 쉽게 보기: 지금 상태를 큰 그림과 한 문장으로, 서버에서 생긴 일을 큰 줄로
import { useMemo } from "react";
import { useApi, toast, cx } from "@/components/ui";
import { FloatArt, Blocks } from "@/components/Motion";
import { copyText } from "@/lib/copy";
import type { Event } from "@/lib/logHelp";
import type { ServerInfo } from "../types";
import type { Usage } from "./Console";
import { QuickActions } from "./QuickActions";

const ART: Record<string, string> = { MINECRAFT: "minecraft", DISCORD_BOT: "discord-bot", TELEGRAM_BOT: "telegram-bot", APP: "apps", DATABASE: "database" };
type Net = { allocations: { port: number; is_default: boolean }[]; domains: { hostname: string; type: string }[]; needsPort?: boolean; portStart: number | null };
export type Feed = Event & { at: number };
const NAME = /^[A-Za-z0-9_.]{2,17}$/;

/** 알림 종류: 누가 한 일이면 이름, 아니면 그림 */
function who(e: Feed): string | null {
  const n = /^(join|left)-(.+)$/.exec(e.id)?.[2] ?? (e.id.startsWith("chat-") ? e.text.split(":")[0]! : null);
  return n && NAME.test(n) ? n : null;
}
/** 지금 들어와 있는 사람: 오래된 알림부터 들어옴 · 나감을 따라간다 */
function online(events: Feed[]): string[] {
  const set = new Set<string>();
  for (const e of [...events].reverse()) {
    const n = who(e);
    if (e.id.startsWith("left-")) set.delete(n!);
    else if (n) set.add(n);
    else if (e.id === "down" || e.id === "starting") set.clear();
    else if (e.id.startsWith("list-")) { set.clear(); for (const x of (e.text.split("들어와 있어요: ")[1] ?? "").split(",")) if (NAME.test(x.trim())) set.add(x.trim()); }
  }
  return [...set];
}
const ICON: Record<string, string> = {
  up: "M5 12l5 5L20 7", down: "M8 8h8v8H8z", starting: "M8 5v14l11-7z", saved: "M5 4h11l3 3v13H5zM8 4v5h7V4M8 20v-6h8v6", cmd: "M5 8l4 4-4 4M12 16h7",
  "auto-restart": "M20 12a8 8 0 1 1-2.4-5.7M20 4v4.5h-4.5", "conn-fail": "M12 8v5M12 16.5v.5M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z",
};
const Head = ({ n, className }: { n: string; className: string }) => (
  // eslint-disable-next-line @next/next/no-img-element
  <img loading="lazy" src={`https://mc-heads.net/avatar/${encodeURIComponent(n)}/64`} alt="" title={n} className={cx("shrink-0 rounded-lg bg-white/10", className)} />
);

export function EasyView({ s, state, events, progress, usage, height }: { s: ServerInfo; state: string | null; events: Feed[]; progress: number | null; usage?: Usage[]; height: number | string }) {
  const mc = s.category === "MINECRAFT";
  const net = useApi<Net>(s.permissions.network ? `/api/servers/${s.id}/network` : null);
  const people = useMemo(() => online(events), [events]);
  const on = state === "running", moving = state === "starting" || state === "stopping";
  const host = (net.data?.domains.find((d) => d.type === "SUBDOMAIN") ?? net.data?.domains[0])?.hostname;
  const port = net.data?.needsPort ? net.data.allocations.find((a) => a.is_default)?.port ?? net.data.portStart : null;
  const address = host ? `${host}${port ? `:${port}` : ""}` : null;
  const [title, sub] = on ? ["잘 돌아가고 있어요", !mc ? "문제가 생기면 여기서 바로 알려 드릴게요." : people.length ? `지금 ${people.length}명이 놀고 있어요.` : "친구를 불러 볼까요?"]
    : state === "starting" ? [progress !== null ? `켜고 있어요 · ${progress}%` : "켜고 있어요", mc ? "월드를 준비해요. 처음엔 몇 분 걸릴 수 있어요." : "금방 끝나요."]
    : state === "stopping" ? ["저장하고 끄는 중이에요", "창을 닫아도 괜찮아요."]
    : state === "offline" ? ["지금은 쉬고 있어요", "위의 초록색 켜기 버튼을 누르면 시작해요."]
    : ["상태를 물어보고 있어요", "잠시만 기다려 주세요."];
  const invite = async () => {
    if (!address) return;
    const ok = await copyText(`${s.name} 서버로 놀러 와!\n주소: ${address}\n마인크래프트 → 멀티플레이 → 서버 추가에 붙여 넣으면 돼.`);
    if (ok) toast.ok("초대 글을 복사했어요. 친구에게 붙여 넣어 주세요."); else toast.err(new Error("복사하지 못했어요."));
  };
  return (
    <div data-con className="flex flex-col" style={{ height }}>
      <div className={cx("relative flex shrink-0 items-center gap-4 overflow-hidden border-b border-line px-4 py-2 md:gap-6 md:px-6", on ? "bg-[linear-gradient(100deg,rgba(31,157,92,.22),transparent_70%)]" : moving ? "bg-[linear-gradient(100deg,rgba(183,121,31,.22),transparent_70%)]" : "bg-white/[0.02]")}>
        <FloatArt src={`/img/${ART[s.category] ?? "apps"}.webp`} cubes={on} dim={!on && !moving} className="h-14 w-16 md:h-20 md:w-28" />
        <div className="min-w-0 flex-1">
          <div className="text-lg font-extrabold md:text-2xl" aria-live="polite">{title}</div>
          <div className="mt-0.5 text-sm text-muted">{sub}</div>
          {state === "starting" && progress !== null && <div className="mt-2 h-2.5 max-w-sm overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-warn transition-[width] duration-500" style={{ width: `${progress}%` }} /></div>}
        </div>
        {moving && <Blocks className="hidden sm:inline-flex" />}
        {on && people.length > 0 && <span className="hidden shrink-0 -space-x-2 sm:flex">{people.slice(0, 6).map((n) => <Head key={n} n={n} className="h-10 w-10 ring-2 ring-[#0b0d12]" />)}</span>}
      </div>
      {/* 휴대폰에선 버튼과 알림을 같이 밀어 보고, 컴퓨터에선 버튼은 늘 보이게 두고 알림만 움직인다 */}
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto sm:overflow-hidden">
      <div className="shrink-0 p-2 sm:p-3 sm:pb-1"><QuickActions s={s} on={on} people={people} onInvite={address ? () => void invite() : null} /></div>
      <div className="px-3 py-2 sm:min-h-0 sm:flex-1 sm:overflow-y-auto">
        <div className="mb-2 flex flex-wrap gap-x-4 gap-y-1 px-1 text-xs text-muted lg:hidden">{(usage ?? []).map((u) => <span key={u.label}>{u.label} <b className={u.tone ?? "text-white"}>{u.value}</b></span>)}</div>
        {events.length === 0 ? <div className="grid h-full place-items-center text-base text-muted">서버에서 생긴 일이 여기에 나와요.</div> : (
          <ol className="space-y-1.5">
            {events.map((e, i) => {
              const n = who(e), icon = ICON[e.id.startsWith("cmd-") ? "cmd" : e.id];
              return (
                <li key={`${e.at}-${e.id}-${events.length - i}`} className="row-in flex items-center gap-3.5 rounded-2xl bg-white/[0.03] px-3 py-2.5">
                  {n ? <Head n={n} className="h-9 w-9" /> : (
                    <span className={cx("grid h-9 w-9 shrink-0 place-items-center rounded-lg", e.tone === "ok" ? "bg-ok/20 text-ok" : e.tone === "warn" ? "bg-warn/20 text-warn" : "bg-white/10 text-white/70")}>
                      <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={icon ?? "M12 8h.01M12 12v4M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z"} /></svg>
                    </span>
                  )}
                  <span className={cx("min-w-0 flex-1 break-words text-base font-semibold", e.tone === "warn" ? "text-warn" : "text-white/90")}>{e.text}</span>
                  <span className="shrink-0 text-xs text-muted">{new Date(e.at).toLocaleTimeString("ko-KR", { hour: "numeric", minute: "2-digit" })}</span>
                </li>
              );
            })}
          </ol>
        )}
      </div>
      </div>
    </div>
  );
}
