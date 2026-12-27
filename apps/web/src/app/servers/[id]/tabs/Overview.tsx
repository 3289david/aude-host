"use client";
import { useEffect, useState } from "react";
import { api, mb } from "@/lib/api";
import { useApi, cx, toast } from "@/components/ui";
import { copyText } from "@/lib/copy";
import type { LiveStats } from "./Console";
import { Workbench } from "./Workbench";
import type { TabProps } from "../types";

const THUMB: Record<string, string> = { MINECRAFT: "minecraft", DISCORD_BOT: "discord-bot", TELEGRAM_BOT: "telegram-bot", APP: "apps", DATABASE: "database", GENERAL: "vps" };
type Net = { allocations: { port: number; is_default: boolean }[]; domains: { hostname: string; type: string }[]; needsPort?: boolean; portStart: number | null };

/** 콘솔 탭: 왼쪽은 상태 카드 · 사용량 · 처음 할 일, 오른쪽은 콘솔 */
export function Overview({ s, startAi, state, onPower }: TabProps & { startAi?: boolean; state?: string | null; onPower?: () => void }) {
  const [live, setLive] = useState<Partial<LiveStats>>({});
  const net = useApi<Net>(s.permissions.network ? `/api/servers/${s.id}/network` : null);

  // 사용량: 게임 패널은 콘솔 연결로 오고, 처음 한 번과 리눅스 서버는 직접 물어본다
  useEffect(() => {
    let stop = false;
    const tick = async () => {
      try {
        const r = await api<{ state: string; cpuPercent: number; memoryMb: number; diskMb: number }>(`/api/servers/${s.id}/resources`);
        if (!stop) setLive((p) => ({ ...p, state: r.state, cpu: r.cpuPercent, memoryMb: r.memoryMb, diskMb: r.diskMb }));
      } catch { /* 위에서 상태를 보여 준다 */ }
    };
    void tick();
    const t = s.backend === "LXC" ? setInterval(tick, 5000) : setInterval(tick, 60_000);
    return () => { stop = true; clearInterval(t); };
  }, [s.id, s.backend]);

  const st = state ?? live.state ?? null;
  const on = st === "running";
  const host = (net.data?.domains.find((d) => d.type === "SUBDOMAIN") ?? net.data?.domains[0])?.hostname ?? null;
  const def = net.data?.allocations.find((a) => a.is_default);
  const port = host && net.data?.needsPort ? def?.port ?? net.data?.portStart ?? undefined : undefined;
  const address = host ? (port ? `${host}:${port}` : host) : null;

  const [title, sub] = st === "running" ? ["서버가 켜져 있어요", s.category === "MINECRAFT" ? "친구에게 주소를 알려 주면 바로 들어와요." : "잘 돌아가고 있어요."]
    : st === "starting" ? ["서버를 켜는 중이에요", "잠깐만 기다려 주세요."]
    : st === "stopping" ? ["서버를 끄는 중이에요", "저장하고 있어요."]
    : st === "offline" ? ["서버가 꺼져 있어요", s.category === "MINECRAFT" ? "켜면 친구들이 들어올 수 있어요." : "켜면 바로 돌아가요."]
    : s.status !== "ACTIVE" ? ["아직 쓸 수 없어요", "위의 안내를 확인해 주세요."]
    : ["상태를 확인하고 있어요", "잠시 뒤에 바뀌어요."];

  const start = async () => {
    if (s.needsEula) return window.dispatchEvent(new Event("aude:eula"));
    try { await api(`/api/servers/${s.id}/power`, { body: { action: "start" } }); toast.ok("켜는 중이에요."); onPower?.(); } catch (e) { toast.err(e); }
  };
  const copy = async () => { if (address && (await copyText(address))) { toast.ok(`${address} 복사했어요.`); try { localStorage.setItem(`aude-copied-${s.id}`, "1"); } catch { /* 무시 */ } } };

  const disk = live.diskMb ?? 0, diskPct = s.limits.diskMb > 0 ? Math.min(100, (disk / s.limits.diskMb) * 100) : 0;
  const mem = live.memoryMb ?? 0, memPct = s.limits.memoryMb > 0 ? Math.min(100, (mem / s.limits.memoryMb) * 100) : 0;
  const cpuPct = s.limits.cpuPercent > 0 ? Math.min(100, ((live.cpu ?? 0) / s.limits.cpuPercent) * 100) : 0;

  return (
    <div className="grid gap-5 lg:grid-cols-[320px_minmax(0,1fr)]">
      <div className="space-y-4">
        {/* 상태 카드 */}
        <section className="overflow-hidden rounded-3xl border border-line bg-white/[0.02]">
          <div className="relative h-36 bg-[radial-gradient(80%_120%_at_50%_0%,rgba(139,107,255,.25),transparent)]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/img/thumb/${THUMB[s.category] ?? "vps"}.webp`} alt="" className={cx("h-full w-full object-cover transition duration-700", on ? "" : "opacity-50 grayscale-[.6]")} />
            <span className={cx("absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-black/60 px-2.5 py-1 text-xs font-semibold backdrop-blur", on ? "text-ok" : "text-white/80")}>
              <i className={cx("h-2 w-2 rounded-full", on ? "animate-pulse bg-ok" : st === "starting" || st === "stopping" ? "animate-pulse bg-warn" : "bg-white/50")} />{on ? "켜져 있음" : st === "starting" ? "켜는 중" : st === "stopping" ? "끄는 중" : st === "offline" ? "꺼져 있음" : "확인 중"}
            </span>
          </div>
          <div className="p-5">
            <h2 className="text-xl font-extrabold">{title}</h2>
            <p className="mt-1 text-sm text-muted">{sub}</p>
            {s.permissions.power && s.status === "ACTIVE" && !on && st !== "starting" && st !== "stopping" && (
              <button onClick={() => void start()} className="mt-4 flex w-full items-center justify-center gap-2 rounded-2xl bg-ok py-3.5 font-bold text-[#05060a] transition hover:-translate-y-px">
                <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor" aria-hidden><path d="M8 5v14l11-7z" /></svg>서버 켜기
              </button>
            )}
            {on && address && (
              <button onClick={() => void copy()} className="mt-4 flex w-full items-center justify-center gap-2 rounded-2xl bg-white py-3.5 font-bold text-[#05060a] transition hover:-translate-y-px">주소 복사하기</button>
            )}
            {/* 사용량 */}
            <div className="mt-5 space-y-3 border-t border-line pt-4">
              <Bar label="저장공간" used={mb(disk)} max={mb(s.limits.diskMb)} pct={diskPct} note={diskPct > 95 ? "가득 찼어요" : diskPct > 80 ? "거의 찼어요" : "여유 있어요"} />
              {on && <Bar label="메모리" used={mb(mem)} max={mb(s.limits.memoryMb)} pct={memPct} />}
              {on && <Bar label="CPU" used={`${(live.cpu ?? 0).toFixed(0)}%`} max={`${s.limits.cpuPercent}%`} pct={cpuPct} />}
            </div>
          </div>
        </section>

        <FirstSteps s={s} on={on} address={address} onCopy={() => void copy()} />
      </div>

      <Workbench s={s} startAi={startAi} onStats={(x) => setLive((p) => ({ ...p, ...x }))} />
    </div>
  );
}

function Bar({ label, used, max, pct, note }: { label: string; used: string; max: string; pct: number; note?: string }) {
  const tone = pct > 90 ? "bg-bad" : pct > 75 ? "bg-warn" : "bg-accent";
  return (
    <div>
      <div className="flex items-center justify-between text-xs"><span className="text-muted">{label}</span>{note && <span className={cx("font-semibold", pct > 90 ? "text-bad" : pct > 75 ? "text-warn" : "text-ok")}>{note}</span>}</div>
      <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-white/10"><div className={cx("h-full rounded-full transition-[width] duration-700", tone)} style={{ width: `${pct}%` }} /></div>
      <div className="mt-1 text-xs text-muted">{used} / {max}</div>
    </div>
  );
}

/** 처음이라면: 순서대로. 다 하면 접을 수 있다 */
function FirstSteps({ s, on, address, onCopy }: { s: TabProps["s"]; on: boolean; address: string | null; onCopy: () => void }) {
  const key = `aude-steps-hide-${s.id}`;
  const [hide, setHide] = useState(true);
  const [copied, setCopied] = useState(false);
  useEffect(() => { try { setHide(localStorage.getItem(key) === "1"); setCopied(localStorage.getItem(`aude-copied-${s.id}`) === "1"); } catch { setHide(false); } }, [key, s.id]);
  const go = (main: string, sub?: string) => window.dispatchEvent(new CustomEvent("aude:goto", { detail: { main, sub } }));
  const mc = s.category === "MINECRAFT";
  const steps: { t: string; d: string; done?: boolean; act?: () => void; btn?: string }[] = mc
    ? [
      { t: "서버 켜기", d: "위의 서버 켜기를 눌러요.", done: on },
      { t: "주소 복사하기", d: address ?? "주소를 만드는 중이에요.", done: copied, act: address ? () => { onCopy(); setCopied(true); } : undefined, btn: "복사" },
      { t: "게임에서 들어가기", d: "멀티플레이 → 서버 추가 → 주소를 붙여 넣어요." },
      { t: "플러그인 넣기", d: "필요한 걸 골라서 설치해요.", act: () => go("plugins"), btn: "열기" },
    ]
    : s.category === "DISCORD_BOT"
      ? [{ t: "봇 토큰 넣기", d: "디스코드 개발자 페이지의 토큰을 넣어요.", act: () => go("bot"), btn: "열기" }, { t: "코드 올리기", d: "파일 탭이나 GitHub 배포로 올려요.", act: () => go("files"), btn: "열기" }, { t: "서버 켜기", d: "켜면 봇이 온라인이 돼요.", done: on }]
      : [{ t: "코드 · 파일 올리기", d: "파일 탭이나 SFTP 로 올려요.", act: () => go("files"), btn: "열기" }, { t: "서버 켜기", d: "켜면 바로 돌아가요.", done: on }, { t: "주소 확인하기", d: address ?? "설정 › 주소에서 볼 수 있어요." }];
  if (hide) return null;
  return (
    <section className="rounded-3xl border border-line bg-white/[0.02] p-5">
      <div className="flex items-center justify-between">
        <h3 className="font-bold">처음이라면 이 순서대로</h3>
        <button onClick={() => { setHide(true); try { localStorage.setItem(key, "1"); } catch { /* 무시 */ } }} aria-label="닫기" className="text-muted hover:text-white">×</button>
      </div>
      <ol className="mt-3 space-y-2">
        {steps.map((x, i) => (
          <li key={x.t} className="flex items-start gap-3">
            <span className={cx("mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs font-bold", x.done ? "bg-ok text-[#05060a]" : "bg-white/10")}>{x.done ? "✓" : i + 1}</span>
            <span className="min-w-0 flex-1"><span className={cx("block text-sm font-semibold", x.done && "text-muted line-through")}>{x.t}</span><span className="block truncate text-xs text-muted">{x.d}</span></span>
            {x.act && !x.done && <button onClick={x.act} className="shrink-0 rounded-full border border-white/15 px-3 py-1 text-xs font-semibold hover:border-white/40">{x.btn}</button>}
          </li>
        ))}
      </ol>
    </section>
  );
}
