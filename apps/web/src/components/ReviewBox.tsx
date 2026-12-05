"use client";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useApi, useAction, cx } from "@/components/ui";

type Mine = { rating: number; body: string; label: string | null } | null;

/** 대시보드: 이용 후기 남기기 (서버를 써 본 회원만) */
export function ReviewBox() {
  const q = useApi<{ mine: Mine; canWrite: boolean }>("/api/reviews");
  const { busy, run } = useAction();
  const [rating, setRating] = useState(5);
  const [body, setBody] = useState("");
  const [label, setLabel] = useState("");
  useEffect(() => { const m = q.data?.mine; if (m) { setRating(m.rating); setBody(m.body); setLabel(m.label ?? ""); } }, [q.data?.mine]);
  if (!q.data?.canWrite) return null;
  const save = () => run("save", async () => { await api("/api/reviews", { body: { rating, body, label: label || undefined } }); await q.reload(); }, q.data?.mine ? "후기를 고쳤어요." : "후기를 남겼어요. 고마워요!");
  return (
    <section className="rounded-3xl border border-line bg-white/[0.02] p-6">
      <div className="flex items-center gap-3">
        <h2 className="flex-1 text-lg font-bold">{q.data.mine ? "내 후기" : "후기 남기기"}</h2>
        <div className="flex gap-0.5">
          {[1, 2, 3, 4, 5].map((n) => (
            <button key={n} onClick={() => setRating(n)} aria-label={`${n}점`} className={cx("text-2xl transition", n <= rating ? "text-[#ffd166]" : "text-white/20 hover:text-white/40")}>★</button>
          ))}
        </div>
      </div>
      <textarea value={body} onChange={(e) => setBody(e.target.value)} maxLength={300} rows={3} placeholder="써 보니 어땠나요?"
        className="mt-3 w-full rounded-2xl border border-line bg-white/[0.03] px-4 py-3 text-sm outline-none focus:border-accent" />
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <input value={label} onChange={(e) => setLabel(e.target.value)} maxLength={30} placeholder="무엇을 쓰나요? (예: 마크 야생 서버)"
          className="min-w-0 flex-1 rounded-full border border-line bg-white/[0.03] px-4 py-2 text-sm outline-none focus:border-accent" />
        {q.data.mine && <button disabled={!!busy} onClick={() => void run("del", async () => { await api("/api/reviews", { method: "DELETE" }); setBody(""); setLabel(""); await q.reload(); }, "지웠어요.")} className="rounded-full border border-line px-4 py-2 text-sm text-muted hover:text-bad">지우기</button>}
        <button disabled={busy === "save" || body.trim().length < 5} onClick={() => void save()} className="rounded-full bg-white px-5 py-2 text-sm font-bold text-[#05060a] disabled:opacity-40">{q.data.mine ? "고치기" : "남기기"}</button>
      </div>
    </section>
  );
}
