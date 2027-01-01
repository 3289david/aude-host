"use client";
import { copyText } from "@/lib/copy";
import { toast } from "@/components/ui";

const COLORS = [["보라", "#8b6bff"], ["진한 보라", "#4a2be6"], ["연한 보라", "#d8c8ff"], ["잔디", "#a3e68c"], ["밤", "#05060a"]] as const;

/** 브랜드 색: 누르면 색 번호를 복사한다 */
export function Colors() {
  const copy = async (hex: string) => { if (await copyText(hex)) toast.ok(`${hex} 를 복사했어요.`); else toast.err("복사하지 못했어요."); };
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
      {COLORS.map(([name, hex]) => (
        <button key={hex} type="button" onClick={() => void copy(hex)} aria-label={`${name} ${hex} 복사`} className="overflow-hidden rounded-3xl border border-line text-left transition hover:-translate-y-0.5 hover:border-white/30">
          <span className="block h-24" style={{ background: hex }} />
          <span className="block bg-white/[0.03] px-4 py-3"><b className="block">{name}</b><span className="font-mono text-sm text-muted">{hex}</span></span>
        </button>
      ))}
    </div>
  );
}
