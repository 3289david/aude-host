"use client";
// 설치 화면에서 같이 쓰는 조각
import { useEffect } from "react";
import { api } from "@/lib/api";
import { cx } from "@/components/ui";
import { FloatArt } from "@/components/Motion";

export type Task = { id: string; label: string; state: "wait" | "run" | "ok" | "fail"; note?: string };
export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** 서버 설치가 끝날 때까지 기다린다 (최대 10분). 실패하면 서버가 알아서 다시 설치하므로 계속 기다린다 */
export async function waitInstall(id: string, note: (t: string) => void): Promise<"ready" | "failed" | "slow"> {
  for (const from = Date.now(); Date.now() - from < 10 * 60_000; ) {
    const r = await api<{ state: string }>(`/api/servers/${id}/install`).catch(() => null);
    if (r?.state === "ready" && await api(`/api/servers/${id}/resources`).then(() => true, () => false)) return "ready";
    if (r?.state === "failed") return "failed";
    if (Date.now() - from > 12_000) note("처음에는 몇 분 걸릴 수 있어요");
    await sleep(4000);
  }
  return "slow";
}
/** 잠깐 안 되는 일은 조용히 다시 해 본다 */
export async function retry<T>(fn: () => Promise<T>, times = 3): Promise<T> {
  for (let i = 1; ; i++) try { return await fn(); } catch (e) { if (i >= times) throw e; await sleep(2500); }
}
/** 설치 중에 창을 닫으려고 하면 한 번 물어본다 */
export function useKeepOpen(on: boolean) {
  useEffect(() => {
    if (!on) return;
    const h = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [on]);
}
/** 어디까지 왔는지 */
export function Progress({ steps, step }: { steps: { id: string; label: string }[]; step: number }) {
  return (
    <ol className="mb-6 flex gap-1.5" aria-label="설치 단계">
      {steps.map((x, i) => (
        <li key={x.id} className="flex-1" aria-current={i === step ? "step" : undefined}>
          <div className={cx("h-2.5 rounded-full transition-colors duration-500", i <= step ? "bg-accent" : "bg-white/10")} />
          <div className={cx("mt-1.5 hidden text-center text-xs sm:block", i === step ? "font-bold text-white" : "text-muted")}>{x.label}</div>
        </li>
      ))}
    </ol>
  );
}
export function Head({ art, title, sub }: { art: string; title: string; sub: string }) {
  return (
    <div className="mb-6 flex items-center gap-5">
      <FloatArt src={art} className="h-28 w-28 md:h-40 md:w-40" />
      <div className="min-w-0"><h1 className="text-2xl font-extrabold md:text-4xl">{title}</h1><p className="mt-2 text-base text-muted md:text-lg">{sub}</p></div>
    </div>
  );
}
export function BigChoice({ on, onClick, title, sub, disabled }: { on: boolean; onClick: () => void; title: string; sub: string; disabled?: boolean }) {
  return (
    <button type="button" aria-pressed={on} disabled={disabled} onClick={onClick} className={cx("rounded-3xl border-2 p-6 text-left transition disabled:opacity-50", on ? "border-accent bg-accent/10" : "border-line bg-white/[0.02] hover:border-white/30")}>
      <span className="block text-2xl font-extrabold">{title}</span><span className="mt-1 block text-base text-muted">{sub}</span>
    </button>
  );
}
export function TaskList({ tasks }: { tasks: Task[] }) {
  return (
    <ol className="mt-8 space-y-2.5 text-left">
      {tasks.map((t) => (
        <li key={t.id} className={cx("flex items-start gap-4 rounded-3xl border-2 px-5 py-4", t.state === "fail" ? "border-bad/60 bg-bad/10" : t.state === "run" ? "border-accent bg-accent/10" : "border-line")}>
          <span className={cx("mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-full text-base font-bold", t.state === "ok" ? "bg-ok text-[#05060a]" : t.state === "fail" ? "bg-bad text-white" : t.state === "run" ? "animate-spin border-4 border-accent border-t-transparent" : "bg-white/10")}>{t.state === "ok" ? "✓" : t.state === "fail" ? "!" : ""}</span>
          <span className="min-w-0"><span className={cx("block text-lg font-bold", t.state === "wait" && "text-muted")}>{t.label}</span>{t.note && <span className={cx("block text-sm", t.state === "fail" ? "text-bad" : "text-muted")}>{t.note}</span>}</span>
        </li>
      ))}
    </ol>
  );
}
