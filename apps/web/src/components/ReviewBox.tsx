"use client";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useApi, useAction, cx } from "@/components/ui";

type Mine = { rating: number; body: string; label: string | null; story: string | null; approved: boolean; hidden: boolean; featured: boolean } | null;

/** 대시보드: 이용 후기 남기기 (서버를 만들어 본 회원만). 운영자가 확인한 뒤 후기 페이지에 올라가요. */
export function ReviewBox() {
  const q = useApi<{ mine: Mine; canWrite: boolean }>("/api/reviews");
  const { busy, run } = useAction();
  const [rating, setRating] = useState(5);
  const [body, setBody] = useState("");
  const [label, setLabel] = useState("");
  const [story, setStory] = useState("");
  const [more, setMore] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const m = q.data?.mine;
    if (m) { setRating(m.rating); setBody(m.body); setLabel(m.label ?? ""); setStory(m.story ?? ""); setMore(!!m.story); }
  }, [q.data?.mine]);
  // 이벤트 화면의 '후기 쓰기' 로 오면 바로 열어 준다
  useEffect(() => { if (window.location.hash === "#review") setOpen(true); }, []);
  if (!q.data?.canWrite) return null;
  const mine = q.data.mine;
  const state = !mine ? null : mine.hidden ? "공개하지 않기로 했어요" : mine.featured ? "고객 사례로 소개되고 있어요" : mine.approved ? "후기 페이지에 올라가 있어요" : "운영자가 확인하고 있어요";
  const save = () => run("save", async () => {
    await api("/api/reviews", { body: { rating, body, label: label || undefined, story: story || undefined } });
    setOpen(false); await q.reload();
  }, mine ? "고쳤어요. 확인 후 다시 올라가요." : "고마워요! 확인 후 후기 페이지에 올라가요.");

  if (!mine && !open) return (
    <section className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-line bg-white/[0.02] px-6 py-4">
      <h2 className="font-bold">써 보니 어땠나요?</h2>
      <div className="flex gap-1">{[1, 2, 3, 4, 5].map((n) => <button key={n} onClick={() => { setRating(n); setOpen(true); }} aria-label={`${n}점 주기`} className="text-2xl text-white/20 transition hover:scale-110 hover:text-[#ffd166]">★</button>)}</div>
    </section>
  );

  if (mine && !open) {
    return (
      <section className="flex flex-wrap items-center gap-3 rounded-3xl border border-line bg-white/[0.02] px-6 py-4">
        <span className="text-[#ffd166]">{"★".repeat(mine.rating)}</span>
        <span className="min-w-0 flex-1 truncate text-sm text-white/80">{mine.body}</span>
        <span className="text-xs text-muted">{state}</span>
        <button onClick={() => setOpen(true)} className="rounded-full border border-line px-4 py-1.5 text-sm hover:border-accent">고치기</button>
      </section>
    );
  }

  return (
    <section className="rounded-3xl border border-line bg-white/[0.02] p-6">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex-1">
          <h2 className="text-lg font-bold">{mine ? "내 후기 고치기" : "써 보니 어땠나요?"}</h2>
          <p className="text-sm text-muted">확인한 뒤 <a href="/reviews" className="underline">후기 페이지</a>에 올라가요.</p>
        </div>
        <div className="flex gap-0.5">
          {[1, 2, 3, 4, 5].map((n) => (
            <button key={n} onClick={() => setRating(n)} aria-label={`${n}점`} className={cx("text-2xl transition", n <= rating ? "text-[#ffd166]" : "text-white/20 hover:text-white/40")}>★</button>
          ))}
        </div>
      </div>
      <textarea value={body} onChange={(e) => setBody(e.target.value)} maxLength={300} rows={3} placeholder="좋았던 점이나 아쉬운 점을 적어 주세요"
        className="mt-3 w-full rounded-2xl border border-line bg-white/[0.03] px-4 py-3 text-sm outline-none focus:border-accent" />
      <input value={label} onChange={(e) => setLabel(e.target.value)} maxLength={30} placeholder="쓰는 곳 (예: 친구들과 야생 서버)"
        className="mt-2 w-full rounded-full border border-line bg-white/[0.03] px-4 py-2 text-sm outline-none focus:border-accent" />
      {more ? (
        <textarea value={story} onChange={(e) => setStory(e.target.value)} maxLength={1500} rows={5}
          placeholder={"조금 더 길게 들려주세요 (고객 사례로 소개될 수 있어요)\n예: 몇 명이 같이 쓰는지, 전에는 어디를 썼는지, 옮기고 나서 뭐가 달라졌는지"}
          className="mt-2 w-full rounded-2xl border border-line bg-white/[0.03] px-4 py-3 text-sm outline-none focus:border-accent" />
      ) : (
        <button onClick={() => setMore(true)} className="mt-2 text-sm text-accent hover:text-white">더 길게 쓰기</button>
      )}
      <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
        {<button onClick={() => setOpen(false)} className="rounded-full px-4 py-2 text-sm text-muted hover:text-white">닫기</button>}
        {mine && <button disabled={!!busy} onClick={() => void run("del", async () => { await api("/api/reviews", { method: "DELETE" }); setBody(""); setLabel(""); setStory(""); setOpen(false); await q.reload(); }, "지웠어요.")} className="rounded-full border border-line px-4 py-2 text-sm text-muted hover:text-bad">지우기</button>}
        <button disabled={busy === "save" || body.trim().length < 10} onClick={() => void save()} className="rounded-full bg-white px-5 py-2 text-sm font-bold text-[#05060a] disabled:opacity-40">{mine ? "고치기" : "남기기"}</button>
      </div>
    </section>
  );
}
