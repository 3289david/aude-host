"use client";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { Loading, useApi, useAction, Copy, cx, toast, ask } from "@/components/ui";
import type { TabProps } from "../types";

function Box({ title, sub, children, right }: { title: string; sub?: string; children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <section className="rounded-3xl border border-line bg-white/[0.02] p-6">
      <div className="flex items-start justify-between gap-3"><div><h2 className="text-lg font-bold">{title}</h2>{sub && <p className="mt-1 text-sm text-muted">{sub}</p>}</div>{right}</div>
      <div className="mt-5">{children}</div>
    </section>
  );
}
const white = "rounded-full bg-white px-6 py-3 text-sm font-bold text-[#05060a] transition hover:-translate-y-px disabled:opacity-40";
const ghost = "rounded-full border border-line px-4 py-2 text-sm font-semibold text-muted transition hover:border-white/40 hover:text-white disabled:opacity-40";

// ───────── 게임 규칙 스위치 ─────────
type Rules = { rules: { key: string; label: string; desc: string }[]; values: Record<string, boolean | null> };

export function GameRules({ s }: TabProps) {
  const d = useApi<Rules>(`/api/servers/${s.id}/mc/gamerules`);
  const [vals, setVals] = useState<Record<string, boolean | null>>({});
  const [busy, setBusy] = useState("");
  useEffect(() => { if (d.data) setVals(d.data.values); }, [d.data]);
  if (!d.data) return <Loading error={d.error} />;
  const offline = Object.entries(vals).every(([k, v]) => k === "pvp" || v === null);
  const flip = async (key: string, on: boolean) => {
    setBusy(key); setVals((v) => ({ ...v, [key]: on }));
    try {
      const r = await api<{ restart: boolean }>(`/api/servers/${s.id}/mc/gamerules`, { method: "PUT", body: { key, on } });
      toast.ok(r.restart ? "바꿨어요. 서버를 다시 켜면 적용돼요." : "바로 적용했어요.");
    } catch (e) { setVals((v) => ({ ...v, [key]: !on })); toast.err(e); } finally { setBusy(""); }
  };
  return (
    <Box title="게임 규칙" sub="눌러서 바로 켜고 꺼요." right={<button onClick={() => void d.reload()} className={ghost}>새로고침</button>}>
      {offline && <div className="mb-4 rounded-2xl border border-warn/40 bg-warn/10 px-4 py-3 text-sm text-warn">서버를 켜면 지금 값을 보고 바꿀 수 있어요.</div>}
      <div className="grid gap-2 sm:grid-cols-2">
        {d.data.rules.map((r) => {
          const v = vals[r.key];
          const off = v === null || busy === r.key;
          return (
            <button key={r.key} disabled={off} onClick={() => void flip(r.key, !v)}
              className={cx("flex items-center gap-4 rounded-2xl border px-4 py-3 text-left transition disabled:opacity-50", v ? "border-accent/50 bg-accent/10" : "border-line hover:border-white/25")}>
              <span className="min-w-0 flex-1"><span className="block font-semibold">{r.label}</span><span className="block text-xs text-muted">{r.desc}</span></span>
              <span className={cx("relative h-7 w-12 shrink-0 rounded-full transition", v ? "bg-accent shadow-[0_0_16px_rgba(139,107,255,.6)]" : "bg-white/10 ring-1 ring-white/20")}>
                <i className={cx("absolute top-1 h-5 w-5 rounded-full transition", v ? "left-6 bg-white" : "left-1 bg-white/60")} />
              </span>
            </button>
          );
        })}
      </div>
    </Box>
  );
}

// ───────── MOTD · 서버 아이콘 ─────────
const COLORS: [string, string, string][] = [
  ["0", "#000000", "검정"], ["1", "#0000AA", "남색"], ["2", "#00AA00", "초록"], ["3", "#00AAAA", "청록"], ["4", "#AA0000", "빨강"], ["5", "#AA00AA", "보라"], ["6", "#FFAA00", "금색"], ["7", "#AAAAAA", "회색"],
  ["8", "#555555", "진회색"], ["9", "#5555FF", "파랑"], ["a", "#55FF55", "연두"], ["b", "#55FFFF", "하늘"], ["c", "#FF5555", "연빨강"], ["d", "#FF55FF", "분홍"], ["e", "#FFFF55", "노랑"], ["f", "#FFFFFF", "하양"],
];
const COLOR = Object.fromEntries(COLORS.map(([c, h]) => [c, h]));
const RAINBOW = ["c", "6", "e", "a", "b", "9", "d"];
const PRESETS = [
  { label: "깔끔", motd: "&d&l우리 서버&r &7| &f야생 · 경제\n&a지금 접속해 보세요!" },
  { label: "공지", motd: "&e&l⚡ 업데이트 완료!\n&f새 이벤트가 열렸어요 &7- &b지금 접속" },
  { label: "어두운", motd: "&8&l[ &5&lAUDE &8&l]&r &7야생 서버\n&8명령어는 &f/help" },
];

/** & 코드를 마크 화면처럼 그려 보기 */
function Preview({ text }: { text: string }) {
  const out: React.ReactNode[] = [];
  let color = "#AAAAAA", bold = false, italic = false, under = false, strike = false;
  const parts = text.split(/(&[0-9a-fk-or])/gi);
  parts.forEach((p, i) => {
    const m = /^&([0-9a-fk-or])$/i.exec(p);
    if (m) {
      const c = m[1]!.toLowerCase();
      if (COLOR[c]) { color = COLOR[c]!; bold = italic = under = strike = false; }
      else if (c === "l") bold = true; else if (c === "o") italic = true; else if (c === "n") under = true; else if (c === "m") strike = true;
      else if (c === "r") { color = "#AAAAAA"; bold = italic = under = strike = false; }
      return;
    }
    if (p) out.push(<span key={i} style={{ color, fontWeight: bold ? 800 : 400, fontStyle: italic ? "italic" : undefined, textDecoration: [under && "underline", strike && "line-through"].filter(Boolean).join(" ") || undefined }}>{p}</span>);
  });
  return <>{out}</>;
}

export function MotdIcon({ s }: TabProps) {
  const d = useApi<{ motd: string; maxPlayers: number }>(`/api/servers/${s.id}/mc/motd`);
  const [motd, setMotd] = useState("");
  const [max, setMax] = useState(20);
  const [desc, setDesc] = useState("");
  const [icon, setIcon] = useState<string | null>(null);
  const { busy, run } = useAction();
  useEffect(() => { if (d.data) { setMotd(d.data.motd); setMax(d.data.maxPlayers); } }, [d.data]);
  if (!d.data) return <Loading error={d.error} />;
  const insert = (code: string) => setMotd((m) => m + code);
  const rainbow = async () => {
    const t = await ask.prompt("무지개로 만들 글자");
    if (!t) return;
    setMotd((m) => m + [...t].map((ch, i) => (ch === " " ? " " : `&${RAINBOW[i % RAINBOW.length]}${ch}`)).join("") + "&r");
  };
  const lines = motd.split("\n");

  return (
    <div className="space-y-5">
      <Box title="MOTD" sub="서버 목록에 보이는 두 줄 소개예요. 색은 버튼으로 넣어요.">
        {/* 마크 서버 목록처럼 보기 */}
        <div className="flex items-center gap-3 rounded-xl bg-[#1d1d1d] p-3 font-mono text-[15px] leading-6 shadow-inner" style={{ fontFamily: "Minecraft, ui-monospace, monospace" }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {icon ? <img src={icon} alt="" className="h-16 w-16 shrink-0 [image-rendering:pixelated]" /> : <div className="grid h-16 w-16 shrink-0 place-items-center bg-[#2b2b2b] text-xs text-[#777]">아이콘</div>}
          <div className="min-w-0 flex-1">
            <div className="flex justify-between text-white"><span className="truncate">{s.name}</span><span className="shrink-0 text-[#AAAAAA]">0/{max}</span></div>
            <div className="truncate"><Preview text={lines[0] ?? ""} /></div>
            <div className="truncate"><Preview text={lines[1] ?? ""} /></div>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap gap-1.5">
          {COLORS.map(([c, h, n]) => <button key={c} title={n} onClick={() => insert(`&${c}`)} className="h-7 w-7 rounded-lg ring-1 ring-white/15 transition hover:scale-110" style={{ background: h }} />)}
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5 text-xs">
          {[["&l", "굵게"], ["&o", "기울임"], ["&n", "밑줄"], ["&m", "취소선"], ["&r", "초기화"]].map(([c, l]) => <button key={c} onClick={() => insert(c!)} className={ghost + " !px-3 !py-1.5 !text-xs"}>{l}</button>)}
          <button onClick={rainbow} className={ghost + " !px-3 !py-1.5 !text-xs"}>🌈 무지개 글자</button>
          {PRESETS.map((p) => <button key={p.label} onClick={() => setMotd(p.motd)} className={ghost + " !px-3 !py-1.5 !text-xs"}>예시: {p.label}</button>)}
        </div>
        <textarea value={motd} onChange={(e) => setMotd(e.target.value.split("\n").slice(0, 2).join("\n"))} rows={2} spellCheck={false}
          className="mt-3 w-full resize-none rounded-2xl border border-line bg-black/30 p-4 font-mono text-sm outline-none focus:border-accent" />
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-sm text-muted">최대 인원 <input type="number" min={1} max={1000} value={max} onChange={(e) => setMax(Number(e.target.value))} className="w-20 rounded-xl border border-line bg-white/[0.03] px-3 py-2 text-white outline-none focus:border-accent" /></label>
          <button disabled={busy === "motd"} onClick={() => void run("motd", () => api(`/api/servers/${s.id}/mc/motd`, { method: "PUT", body: { motd, maxPlayers: max } }), "저장했어요. 서버를 다시 켜면 적용돼요.")} className={white}>{busy === "motd" ? "저장 중…" : "저장"}</button>
        </div>
      </Box>

      <Box title="AI 서버 아이콘" sub="설명만 쓰면 복셀 그림으로 64×64 아이콘을 만들어 넣어요.">
        <div className="flex flex-wrap items-center gap-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {icon && <img src={icon} alt="" className="h-24 w-24 rounded-2xl ring-1 ring-white/10 [image-rendering:pixelated]" />}
          <div className="flex min-w-[260px] flex-1 gap-2">
            <input value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="예: 보라색 수정이 박힌 떠 있는 섬" maxLength={300}
              className="min-w-0 flex-1 rounded-full border border-line bg-white/[0.03] px-5 py-3 text-sm outline-none focus:border-accent" />
            <button disabled={desc.trim().length < 2 || busy === "icon"} onClick={() => void run("icon", async () => { const r = await api<{ image: string }>(`/api/servers/${s.id}/mc/icon`, { body: { description: desc } }); setIcon(r.image); }, "아이콘을 넣었어요. 서버를 다시 켜면 보여요.")} className={white}>{busy === "icon" ? "그리는 중…" : "만들기"}</button>
          </div>
        </div>
      </Box>
    </div>
  );
}

// ───────── 실시간 지도 ─────────
type MapInfo = { map: { state: string; port?: number; slug: string; public: boolean } | null; url: string | null };

export function LiveMap({ s }: TabProps) {
  const d = useApi<MapInfo>(`/api/servers/${s.id}/mc/map`);
  const { busy, run } = useAction();
  if (!d.data) return <Loading error={d.error} />;
  const m = d.data.map;
  const on = m?.state === "ON";
  return (
    <Box title="실시간 지도" sub="월드를 웹에서 3D 지도로 보여 줘요. 링크로 누구나 볼 수 있어요."
      right={m && <button disabled={busy === "off"} onClick={async () => { if (await ask.confirm("지도를 끌까요? 지도 플러그인과 데이터를 지워요.")) void run("off", async () => { await api(`/api/servers/${s.id}/mc/map`, { method: "DELETE" }); await d.reload(); }, "지도를 껐어요."); }} className={ghost}>끄기</button>}>
      {!m ? (
        <div className="flex flex-wrap items-center gap-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/img/thumb/sites.webp" alt="" className="h-20 w-28 rounded-2xl object-cover" />
          <p className="min-w-0 flex-1 text-sm text-muted">켜면 지도 플러그인(BlueMap)을 깔고 포트를 하나 더 받아요.<br />서버를 한 번 켜면 몇 분 뒤에 지도가 보여요.</p>
          <button disabled={busy === "on"} onClick={() => void run("on", async () => { await api(`/api/servers/${s.id}/mc/map`, { method: "POST" }); await d.reload(); }, "켰어요. 서버를 켜거나 다시 켜 주세요.")} className={white}>{busy === "on" ? "켜는 중…" : "지도 켜기"}</button>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-white/[0.04] px-4 py-3">
            <i className={cx("h-2.5 w-2.5 rounded-full", on ? "animate-pulse bg-ok" : "bg-warn")} />
            <span className="text-sm">{on ? "실시간으로 보여 주는 중" : "준비 중 · 서버를 켜면 몇 분 뒤 열려요"}</span>
            {d.data.url && <><a href={d.data.url} target="_blank" className="ml-auto truncate font-mono text-sm text-accent hover:underline">{d.data.url}</a><Copy text={d.data.url} /></>}
          </div>
          <label className="flex items-center gap-2 text-sm text-muted">
            <input type="checkbox" checked={m.public} onChange={(e) => void run("pub", async () => { await api(`/api/servers/${s.id}/mc/map`, { method: "PATCH", body: { public: e.target.checked } }); await d.reload(); })} className="accent-[#8b6bff]" />
            링크로 누구나 볼 수 있게
          </label>
          {on && m.public && <iframe src={`/api/map/${m.slug}/`} title="지도" className="h-[480px] w-full rounded-2xl border border-line" />}
        </div>
      )}
    </Box>
  );
}

// ───────── 화이트리스트 신청 링크 ─────────
type JoinInfo = { join: { token: string; on: boolean } | null; url: string | null };

export function JoinLink({ s }: TabProps) {
  const d = useApi<JoinInfo>(`/api/servers/${s.id}/mc/join`);
  const { busy, run } = useAction();
  if (!d.data) return <Loading error={d.error} />;
  const j = d.data.join;
  const set = (body: Record<string, boolean>, msg?: string) => run("j", async () => { await api(`/api/servers/${s.id}/mc/join`, { body }); await d.reload(); }, msg);
  return (
    <Box title="화이트리스트 신청 링크" sub="링크를 보내면 친구가 닉네임만 넣고 바로 등록돼요.">
      {!j?.on ? (
        <button disabled={busy === "j"} onClick={() => void set({ on: true }, "링크를 만들었어요.")} className={white}>링크 만들기</button>
      ) : (
        <div className="space-y-4">
          <div className="flex items-center gap-3 rounded-2xl bg-white/[0.04] px-4 py-3">
            <a href={d.data.url!} target="_blank" className="min-w-0 flex-1 truncate font-mono text-sm text-accent hover:underline">{d.data.url}</a><Copy text={d.data.url!} />
          </div>
          <div className="flex flex-wrap gap-2">
            <button onClick={() => void set({ reset: true }, "새 링크를 만들었어요. 예전 링크는 이제 안 돼요.")} className={ghost}>새 링크로 바꾸기</button>
            <button onClick={() => void set({ on: false }, "링크를 껐어요.")} className={ghost}>링크 끄기</button>
          </div>
          <p className="text-xs text-muted">서버의 화이트리스트도 켜 두세요. (콘솔 버튼 🛡️ 화이트리스트 켜기)</p>
        </div>
      )}
    </Box>
  );
}

// ───────── 전면 한국어 패치 ─────────
export function Korean({ s }: TabProps) {
  const [done, setDone] = useState<string[] | null>(null);
  const { busy, run } = useAction();
  return (
    <Box title="전면 한국어 패치" sub="서버가 보내는 안내 문구를 한국어로 바꿔요.">
      <ul className="mb-5 space-y-1.5 text-sm text-muted">
        <li>· 화이트리스트 · 인원 초과 · 버전 안 맞음 · 없는 명령어 안내</li>
        <li>· 권한 없음 · 인증 서버 오류 · 비행 금지 안내 (Paper)</li>
        <li>· EssentialsX · Bedrock(Geyser) 기본 언어</li>
      </ul>
      <button disabled={busy === "ko"} onClick={() => void run("ko", async () => { const r = await api<{ done: string[] }>(`/api/servers/${s.id}/mc/korean`, { method: "POST" }); setDone(r.done); }, "한국어로 바꿨어요. 서버를 다시 켜면 적용돼요.")} className={white}>{busy === "ko" ? "바꾸는 중…" : "🇰🇷 한국어로 바꾸기"}</button>
      {done && <div className="mt-4 rounded-2xl border border-ok/30 bg-ok/10 px-4 py-3 text-sm text-ok">바꾼 것: {done.join(" · ")}</div>}
    </Box>
  );
}
