import { cx } from "@/components/ui";
import type { Usage } from "./Console";

/** CPU · 메모리 · 저장공간: 콘솔과 따로 떨어진 카드 세 장 */
export function UsageCards({ list }: { list: Usage[] }) {
  return (
    <div className="grid grid-cols-3 gap-2 md:gap-3">
      {list.map((u) => (
        <div key={u.label} className="min-w-0 rounded-2xl border border-line bg-white/[0.02] px-3 py-2 md:px-5 md:py-3.5">
          <div className="flex flex-col md:flex-row md:items-baseline md:justify-between md:gap-x-2">
            <span className="text-xs text-muted md:text-sm">{u.label}</span>
            <b className={cx("whitespace-nowrap text-sm md:text-lg", u.tone ?? "text-white")}>{u.value}</b>
          </div>
          <div className="mt-1.5 hidden h-1.5 overflow-hidden md:block rounded-full bg-white/10"><div className={cx("h-full rounded-full transition-[width] duration-500", u.pct > 90 ? "bg-bad" : u.pct > 70 ? "bg-warn" : "bg-ok")} style={{ width: `${u.pct}%` }} /></div>
          <div className="truncate text-[11px] md:mt-1.5 tabular-nums text-muted md:text-xs">{u.sub}</div>
        </div>
      ))}
    </div>
  );
}
