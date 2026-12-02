"use client";
import { mb, cx } from "./shared";

export type Spec = { memoryMb: number; diskMb: number; cpuPercent: number };
export const MIN: Spec = { memoryMb: 256, diskMb: 1024, cpuPercent: 10 };
const STEP: Spec = { memoryMb: 256, diskMb: 1024, cpuPercent: 5 };
const LABEL = { memoryMb: "RAM", diskMb: "디스크", cpuPercent: "CPU" } as const;
const fmt = (k: keyof Spec, v: number) => (k === "cpuPercent" ? `${v}%` : mb(v));

/** 한 자원 배분: 큰 숫자 + 채워지는 막대 슬라이더 + 빠른 선택 버튼(¼ · ½ · ¾ · 최대) */
function Row({ k, value, max, onChange }: { k: keyof Spec; value: number; max: number; onChange: (v: number) => void }) {
  const lo = MIN[k], hi = Math.max(lo, max), st = STEP[k];
  const snap = (v: number) => Math.min(hi, Math.max(lo, Math.round(v / st) * st));
  const pct = hi === lo ? 100 : ((value - lo) / (hi - lo)) * 100;
  const quick = [0.25, 0.5, 0.75, 1].map((f) => snap(hi * f));
  return (
    <div className="rounded-2xl border border-line bg-white/[0.03] p-4">
      <div className="flex items-baseline justify-between">
        <span className="text-sm text-muted">{LABEL[k]}</span>
        <span className="text-2xl font-extrabold tabular-nums">{fmt(k, value)}<span className="ml-1 text-sm font-normal text-muted">/ {fmt(k, hi)}</span></span>
      </div>
      <input type="range" min={lo} max={hi} step={st} value={Math.min(value, hi)} onChange={(e) => onChange(Number(e.target.value))}
        className="range mt-3 w-full" style={{ ["--p" as string]: `${pct}%` }} aria-label={LABEL[k]} />
      <div className="mt-3 grid grid-cols-4 gap-1.5">
        {quick.map((v, i) => (
          <button key={i} type="button" onClick={() => onChange(v)}
            className={cx("rounded-lg py-1.5 text-xs font-semibold transition", value === v ? "bg-accent text-white" : "bg-panel2 text-muted hover:text-white")}>
            {["¼", "½", "¾", "최대"][i]}
          </button>
        ))}
      </div>
    </div>
  );
}

export function Alloc({ value, onChange, max }: { value: Spec; onChange: (s: Spec) => void; max: Spec }) {
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      {(["memoryMb", "cpuPercent", "diskMb"] as const).map((k) => (
        <Row key={k} k={k} value={value[k]} max={max[k]} onChange={(v) => onChange({ ...value, [k]: v })} />
      ))}
    </div>
  );
}
