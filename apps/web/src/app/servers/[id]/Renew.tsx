"use client";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";
import { cx, toast, useAction } from "@/components/ui";
import { navTo } from "@/components/TopLoader";
import type { TabProps } from "./types";

const DAY = 86400_000;
/** 주소 옆 연장 버튼. 무료 서버는 바로 7일 연장하고, 유료 서버는 30일 연장 창을 연다 */
export function Renew({ s, reload, openBilling }: Pick<TabProps, "s" | "reload"> & { openBilling: () => void }) {
  const router = useRouter();
  const { busy, run } = useAction();
  const end = new Date(s.expiresAt).getTime(), left = end - Date.now();
  const click = () => {
    if (!s.plan.isFree) return s.poolId ? navTo(router, `/servers?renew=${s.poolId}`) : openBilling();
    // 무료 서버는 끝나기 이틀 전부터 연장할 수 있다
    if (left > 2 * DAY) return toast.ok(`${new Date(end - 2 * DAY).toLocaleString("ko-KR", { timeZone: "Asia/Seoul", month: "long", day: "numeric", hour: "numeric" })}부터 연장할 수 있어요.`);
    void run("renew", async () => { await api(`/api/servers/${s.id}/renew-free`, { method: "POST" }); await reload(); }, "7일 연장했어요.");
  };
  return (
    <button type="button" onClick={click} disabled={busy === "renew"}
      className={cx("shrink-0 rounded-2xl px-5 py-3 text-sm font-bold transition disabled:opacity-50", left <= 2 * DAY ? "bg-white text-[#05060a] hover:bg-white/90" : "border border-white/20 hover:bg-white/10")}>
      {busy === "renew" ? "연장하는 중…" : "연장"}
    </button>
  );
}
