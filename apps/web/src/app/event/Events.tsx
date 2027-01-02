"use client";
import Link from "next/link";
import { Loading, Modal, useApi, cx, toast } from "@/components/ui";
import { api } from "@/lib/api";
import { DISCORD_URL } from "@/components/Discord";
import { InviteFriends } from "./InviteFriends";
import { useEffect, useState } from "react";
import { OpenPromo } from "@/components/OpenPromo";
import { ReviewBox } from "@/components/ReviewBox";

type Ev = {
  xmas: { percent: number; until: string } | null;
  firstServer: { percent: number; state: "ok" | "phone" | "used" };
  rewards: { kind: "review" | "showcase" | "discord"; percent: number; days: number; title: string; done: boolean }[];
  discordLinked: boolean;
  coupons: { code: string; percentOff: number | null; amountOff: number | null; expiresAt: string | null; used: boolean }[];
};

/** 이벤트 카드 하나: 제목 · 설명 · 할인 · 오른쪽 버튼(또는 상태) */
function Card({ title, desc, percent, right, done }: { title: string; desc: string; percent: number; right?: React.ReactNode; done?: boolean }) {
  return (
    <div className={cx("flex flex-col gap-4 rounded-3xl border border-line bg-white/[0.02] p-5 sm:flex-row sm:items-center", done && "opacity-60")}>
      <div className="flex min-w-0 flex-1 items-start gap-4">
        <div className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-accent/15 text-sm font-extrabold text-accent sm:h-14 sm:w-14 sm:text-lg">{percent}%</div>
        <div className="min-w-0 flex-1">
          <div className="font-bold">{title}</div>
          <p className="mt-0.5 text-sm text-muted">{desc}</p>
        </div>
      </div>
      <div className="shrink-0 pl-[3.75rem] sm:pl-0">{done ? <span className="text-sm font-semibold text-[#a3e68c]">받았어요</span> : right}</div>
    </div>
  );
}

/** 한국 날짜 "12월 25일" */
const day = (d: string | number) => new Date(d).toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul", month: "long", day: "numeric" });

const btn = "inline-block rounded-full bg-white px-5 py-2.5 text-sm font-bold text-[#05060a] transition hover:bg-white/90 disabled:opacity-50";
const ghost = "inline-block rounded-full border border-white/20 px-5 py-2.5 text-sm font-semibold transition hover:bg-white/10";

export function Events() {
  const q = useApi<Ev>("/api/me/events");
  const [busy, setBusy] = useState(false), [review, setReview] = useState(false);
  useEffect(() => { if (window.location.hash === "#review") setReview(true); }, []);
  if (!q.data) return <Loading error={q.error} />;
  const d = q.data;
  const r = Object.fromEntries(d.rewards.map((x) => [x.kind, x])) as Record<Ev["rewards"][number]["kind"], Ev["rewards"][number]>;

  async function claimDiscord() {
    setBusy(true);
    try { await api("/api/me/events/discord", { body: {} }); toast.ok("쿠폰을 받았어요."); q.reload(); } catch (e) { toast.err(e); } finally { setBusy(false); }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <h1 className="text-3xl font-extrabold">이벤트</h1>

      {d.xmas && (
        <section className="relative overflow-hidden rounded-3xl border border-[#f87171]/40 bg-[radial-gradient(120%_120%_at_0%_0%,rgba(248,113,113,.25),transparent_60%),radial-gradient(80%_120%_at_100%_100%,rgba(110,231,160,.18),transparent)] p-6 md:p-8">
          <div className="text-sm font-bold text-[#fca5a5]">{day(new Date(d.xmas.until).getTime() - 1)}까지</div>
          <h2 className="mt-2 text-2xl font-extrabold md:text-3xl">크리스마스 특가로 유료 서버가 {d.xmas.percent}% 싸요</h2>
          <p className="mt-2 text-white/75">결제할 때 자동으로 할인돼요.</p>
          <Link href="/order?mode=pool" className={cx(btn, "mt-5")}>유료 서버 보기</Link>
        </section>
      )}

      <OpenPromo />

      <section className="stagger space-y-3">
        <Card title={`첫 유료 서버 ${d.firstServer.percent}% 할인`} percent={d.firstServer.percent} done={d.firstServer.state === "used"}
          desc={d.firstServer.state === "phone" ? "휴대폰 인증을 하면 받을 수 있어요." : "결제할 때 자동으로 할인돼요."}
          right={d.firstServer.state === "phone" ? <Link href="/account" className={ghost}>휴대폰 인증</Link> : <Link href="/order?mode=pool" className={btn}>서버 고르기</Link>} />
        <Card title={`후기 쓰고 ${r.review.percent}% 쿠폰 받기`} percent={r.review.percent} done={r.review.done}
          desc="후기가 공개되면 쿠폰이 들어와요." right={<button className={btn} onClick={() => setReview(true)}>후기 쓰기</button>} />
        <Card title={`서버 자랑하고 ${r.showcase.percent}% 쿠폰 받기`} percent={r.showcase.percent} done={r.showcase.done}
          desc="서버 둘러보기에 올리면 쿠폰이 들어와요." right={<Link href="/servers" className={btn}>내 서버</Link>} />
        <Card title={`디스코드 들어오고 ${r.discord.percent}% 쿠폰 받기`} percent={r.discord.percent} done={r.discord.done}
          desc={d.discordLinked ? "디스코드에 들어온 다음 눌러 주세요." : "디스코드를 연결하고 들어오면 받아요."}
          right={<div className="flex flex-wrap gap-2">
            <a href={DISCORD_URL} target="_blank" rel="noopener noreferrer" className={ghost}>들어가기</a>
            {d.discordLinked ? <button onClick={claimDiscord} disabled={busy} className={btn}>쿠폰 받기</button> : <Link href="/account" className={btn}>연결하기</Link>}
          </div>} />
      </section>

      <InviteFriends />

      <section className="rounded-3xl border border-line bg-white/[0.02] p-6">
        <h2 className="text-lg font-bold">내 쿠폰</h2>
        {d.coupons.length === 0 ? <p className="mt-2 text-sm text-muted">아직 받은 쿠폰이 없어요.</p> : (
          <ul className="mt-3 space-y-2">
            {d.coupons.map((c) => (
              <li key={c.code} className={cx("flex flex-wrap items-center gap-3 rounded-2xl border border-line px-4 py-3", c.used && "opacity-50")}>
                <code className="font-bold">{c.code}</code><span className="text-sm text-[#a3e68c]">{c.percentOff ? `${c.percentOff}%` : `${(c.amountOff ?? 0).toLocaleString()}원`} 할인</span>
                <span className="ml-auto text-xs text-muted">{c.used ? "사용함" : c.expiresAt ? `${day(c.expiresAt)}까지` : ""}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <Modal open={review} onClose={() => setReview(false)} title="후기 쓰기"><ReviewBox /></Modal>
    </div>
  );
}
