"use client";
import Link from "next/link";
import { useRef, useState } from "react";
import { api, krw } from "@/lib/api";
import { toast, cx } from "@/components/ui";
import { Captcha, type CaptchaHandle } from "@/components/Captcha";

type Pick = { category: string; kind: string; memoryMb: number; plan: string; priceKrw: number; free: boolean; why: string; href: string };
type Advice = { answer: string; picks: Pick[]; tips: string[] };
type Turn = { q: string; a: Advice };

const EXAMPLES = [
  "친구 15명이랑 모드팩 서버를 하고 싶어요",
  "디스코드 음악 봇을 24시간 켜 두고 싶어요",
  "봇에 쓸 데이터베이스도 필요해요",
  "혼자 야생 마크를 해 보고 싶어요",
];

const IMG: Record<string, string> = { MINECRAFT: "minecraft", DISCORD_BOT: "discord-bot", APP: "apps", DATABASE: "database" };
const gb = (mb: number) => (mb < 1024 ? `${mb}MB` : `${mb / 1024}GB`);

export function Advisor({ loggedIn }: { loggedIn: boolean }) {
  const [q, setQ] = useState("");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [busy, setBusy] = useState(false);
  const captcha = useRef<CaptchaHandle>(null);

  const ask = async (text: string) => {
    const question = text.trim();
    if (question.length < 2 || busy) return;
    setBusy(true);
    try {
      const history = turns.flatMap((t) => [{ role: "user" as const, content: t.q }, { role: "assistant" as const, content: t.a.answer }]);
      const altcha = loggedIn ? undefined : await captcha.current?.token();
      const a = await api<Advice>("/api/advisor", { body: { question, history, altcha } });
      setTurns((l) => [...l, { q: question, a }]);
      setQ("");
    } catch (e) { toast.err(e); } finally { setBusy(false); }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      {turns.length === 0 && (
        <div className="grid gap-2 sm:grid-cols-2">
          {EXAMPLES.map((e) => (
            <button key={e} onClick={() => void ask(e)} disabled={busy} className="rounded-2xl border border-line bg-white/[0.03] px-4 py-3.5 text-left text-sm transition hover:-translate-y-0.5 hover:border-accent/60 disabled:opacity-50">{e}</button>
          ))}
        </div>
      )}

      {turns.map((t, i) => (
        <div key={i} className="pop-in space-y-3">
          <div className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-md bg-accent px-4 py-2.5 text-sm text-white">{t.q}</div>
          <div className="rounded-3xl border border-line bg-white/[0.03] p-5">
            <p className="whitespace-pre-line text-[15px] leading-relaxed">{t.a.answer}</p>
            {t.a.picks.length > 0 && (
              <div className="stagger mt-4 grid gap-3 sm:grid-cols-2">
                {t.a.picks.map((p, j) => (
                  <div key={j} className="flex gap-3 rounded-2xl border border-line bg-[#0b0c14] p-3.5">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={`/img/thumb/${IMG[p.category] ?? "apps"}.webp`} alt="" className="h-16 w-16 shrink-0 rounded-xl object-cover" loading="lazy" />
                    <div className="min-w-0 flex-1">
                      <div className="text-xs text-muted">{p.kind}</div>
                      <div className="font-bold">{p.plan} · {gb(p.memoryMb)}</div>
                      <div className={cx("text-sm font-semibold", p.free ? "text-ok" : "text-[#c4b5fd]")}>{p.free ? "무료로 시작해요" : `한 달 ${krw(p.priceKrw)}`}</div>
                      {p.why && <p className="mt-1 text-xs text-muted">{p.why}</p>}
                      <Link href={p.href} className="mt-2 inline-block rounded-full bg-white px-3.5 py-1.5 text-xs font-bold text-[#05060a] transition hover:-translate-y-px">{p.free ? "무료로 만들기" : "이걸로 만들기"}</Link>
                    </div>
                  </div>
                ))}
              </div>
            )}
            {t.a.tips.length > 0 && (
              <ul className="mt-4 space-y-1 text-sm text-muted">{t.a.tips.map((x, j) => <li key={j}>· {x}</li>)}</ul>
            )}
          </div>
        </div>
      ))}

      {busy && (
        <div className="pop-in flex w-fit items-center gap-2 rounded-2xl border border-line bg-white/[0.03] px-4 py-3 text-sm text-muted">
          <span className="flex gap-1 text-accent"><span className="typing-dot" /><span className="typing-dot" /><span className="typing-dot" /></span>
          알맞은 서버를 고르는 중이에요
        </div>
      )}

      <form onSubmit={(e) => { e.preventDefault(); void ask(q); }} className="space-y-3 rounded-3xl border border-line bg-white/[0.02] p-4">
        <textarea value={q} onChange={(e) => setQ(e.target.value)} rows={3} maxLength={600}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void ask(q); } }}
          placeholder={turns.length ? "더 궁금한 걸 물어보세요" : "하고 싶은 일을 적어 주세요. 예: 친구 8명이랑 플러그인 넣은 야생 서버"}
          className="w-full resize-none rounded-2xl border border-line bg-white/[0.03] px-4 py-3 text-[15px] outline-none transition placeholder:text-white/30 focus:border-accent" />
        {!loggedIn && <Captcha ref={captcha} />}
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs text-muted">AI 답은 틀릴 수 있어요. 가격은 요금표에서 계산해요.</p>
          <button disabled={busy || q.trim().length < 2} className="shrink-0 rounded-full bg-white px-5 py-2.5 text-sm font-bold text-[#05060a] transition hover:-translate-y-px disabled:opacity-40">{busy ? "생각하는 중…" : "물어보기"}</button>
        </div>
      </form>
    </div>
  );
}
