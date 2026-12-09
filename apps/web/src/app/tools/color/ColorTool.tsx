"use client";
import { useMemo, useState } from "react";
import { cx } from "@/components/ui";

const COLORS: [string, string, string][] = [
  ["0", "#000000", "검정"], ["1", "#0000AA", "남색"], ["2", "#00AA00", "초록"], ["3", "#00AAAA", "청록"], ["4", "#AA0000", "빨강"], ["5", "#AA00AA", "보라"], ["6", "#FFAA00", "금색"], ["7", "#AAAAAA", "회색"],
  ["8", "#555555", "진회색"], ["9", "#5555FF", "파랑"], ["a", "#55FF55", "연두"], ["b", "#55FFFF", "하늘"], ["c", "#FF5555", "연빨강"], ["d", "#FF55FF", "분홍"], ["e", "#FFFF55", "노랑"], ["f", "#FFFFFF", "흰색"],
];
const FMT: [string, string][] = [["l", "굵게"], ["o", "기울임"], ["n", "밑줄"], ["m", "취소선"], ["k", "흔들림"], ["r", "초기화"]];
const MAP = Object.fromEntries(COLORS.map(([k, v]) => [k, v]));

type Seg = { text: string; color: string; b: boolean; i: boolean; u: boolean; s: boolean };
/** &a, &#RRGGBB, &l ... → 미리보기 조각 */
function parse(src: string): Seg[] {
  const out: Seg[] = []; let cur: Seg = { text: "", color: "#FFFFFF", b: false, i: false, u: false, s: false };
  const push = () => { if (cur.text) out.push(cur); cur = { ...cur, text: "" }; };
  for (let k = 0; k < src.length; k++) {
    const c = src[k]!;
    if ((c === "&" || c === "§") && k + 1 < src.length) {
      const hex = src.slice(k + 1, k + 8);
      if (/^#[0-9a-fA-F]{6}$/.test(hex)) { push(); cur = { ...cur, color: hex, b: false, i: false, u: false, s: false }; k += 7; continue; }
      const n = src[k + 1]!.toLowerCase();
      if (MAP[n]) { push(); cur = { text: "", color: MAP[n]!, b: false, i: false, u: false, s: false }; k++; continue; }
      if ("lonmkr".includes(n)) { push(); if (n === "l") cur.b = true; if (n === "o") cur.i = true; if (n === "n") cur.u = true; if (n === "m") cur.s = true; if (n === "r") cur = { text: "", color: "#FFFFFF", b: false, i: false, u: false, s: false }; k++; continue; }
    }
    cur.text += c;
  }
  push();
  return out;
}
const hex2 = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const toHex = (r: number[]) => "#" + r.map((x) => Math.round(x).toString(16).padStart(2, "0")).join("").toUpperCase();
/** 글자마다 색을 조금씩 바꾼 그라데이션 (&#RRGGBB) */
function gradient(text: string, a: string, b: string, bold: boolean) {
  const chars = [...text]; const A = hex2(a), B = hex2(b);
  return chars.map((ch, i) => { const t = chars.length > 1 ? i / (chars.length - 1) : 0; return ch === " " ? " " : `&${toHex(A.map((x, j) => x + (B[j]! - x) * t))}${bold ? "&l" : ""}${ch}`; }).join("");
}

export function ColorTool() {
  const [src, setSrc] = useState("&d&l우리 서버&r &7| &f야생 · 경제");
  const [g, setG] = useState({ text: "AUDE SERVER", a: "#8B6CFF", b: "#A3E68C", bold: true });
  const [mode, setMode] = useState<"&" | "§">("&");
  const [copied, setCopied] = useState(false);
  const segs = useMemo(() => parse(src), [src]);
  const out = mode === "&" ? src : src.replace(/&(?=[0-9a-fk-or#])/gi, "§");
  const ins = (code: string) => setSrc((s) => s + code);
  const copy = async () => { try { await navigator.clipboard.writeText(out); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* 무시 */ } };
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="rounded-3xl border border-line bg-[#1d1d1d] p-6 font-mono text-lg leading-relaxed [text-shadow:2px_2px_0_rgba(0,0,0,.6)]">
        {src.split("\n").map((line, li) => (
          <div key={li} className="min-h-[1.6em] whitespace-pre-wrap break-all">
            {parse(line).map((x, i) => <span key={i} style={{ color: x.color }} className={cx(x.b && "font-bold", x.i && "italic", x.u && "underline", x.s && "line-through")}>{x.text}</span>)}
          </div>
        ))}
        {segs.length === 0 && <span className="text-white/30">미리보기</span>}
      </div>
      <div className="rounded-3xl border border-line bg-white/[0.03] p-5">
        <div className="flex flex-wrap gap-1.5">
          {COLORS.map(([k, v, n]) => <button key={k} onClick={() => ins(`&${k}`)} title={`&${k} ${n}`} className="h-8 w-8 rounded-lg ring-1 ring-white/15 transition hover:scale-110" style={{ background: v }} />)}
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {FMT.map(([k, n]) => <button key={k} onClick={() => ins(`&${k}`)} className="rounded-full border border-line px-3 py-1 text-sm text-muted hover:text-white">&amp;{k} {n}</button>)}
        </div>
        <textarea value={src} onChange={(e) => setSrc(e.target.value)} rows={3} spellCheck={false} className="mt-3 w-full rounded-2xl border border-line bg-black/30 px-4 py-3 font-mono text-sm outline-none focus:border-accent" />
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <div className="flex rounded-full border border-line p-0.5 text-sm">{(["&", "§"] as const).map((m) => <button key={m} onClick={() => setMode(m)} className={cx("rounded-full px-3 py-1", mode === m && "bg-white text-[#05060a]")}>{m === "&" ? "& (플러그인 · 설정)" : "§ (server.properties)"}</button>)}</div>
          <button onClick={() => void copy()} className="ml-auto rounded-full bg-white px-5 py-2 text-sm font-bold text-[#05060a]">{copied ? "복사했어요" : "복사"}</button>
        </div>
      </div>
      <div className="rounded-3xl border border-line bg-white/[0.03] p-5">
        <h2 className="font-extrabold">그라데이션 글자</h2>
        <p className="mt-1 text-sm text-muted">글자마다 색이 조금씩 바뀌어요. 1.16 이상 · HEX 색을 지원하는 플러그인(EssentialsX, TAB 등)에서 보여요.</p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <input value={g.text} onChange={(e) => setG({ ...g, text: e.target.value.slice(0, 60) })} className="min-w-0 flex-1 rounded-full border border-line bg-white/[0.04] px-4 py-2 text-sm outline-none focus:border-accent" />
          <input type="color" value={g.a} onChange={(e) => setG({ ...g, a: e.target.value.toUpperCase() })} className="h-9 w-12 cursor-pointer rounded-lg bg-transparent" aria-label="시작 색" />
          <input type="color" value={g.b} onChange={(e) => setG({ ...g, b: e.target.value.toUpperCase() })} className="h-9 w-12 cursor-pointer rounded-lg bg-transparent" aria-label="끝 색" />
          <label className="flex items-center gap-1.5 text-sm"><input type="checkbox" checked={g.bold} onChange={(e) => setG({ ...g, bold: e.target.checked })} />굵게</label>
          <button onClick={() => setSrc(gradient(g.text, g.a, g.b, g.bold))} className="rounded-full border border-accent px-4 py-2 text-sm font-bold text-accent hover:bg-accent/10">위에 넣기</button>
        </div>
      </div>
    </div>
  );
}
