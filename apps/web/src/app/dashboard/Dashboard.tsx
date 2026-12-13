"use client";
import Link from "next/link";
import { useEffect } from "react";
import { StatusBadge, STATUS_KO, Loading, useApi, cx } from "@/components/ui";
import { mb, krw } from "@/lib/api";
import { AdBanner } from "@/components/AdBanner";
import { ReviewBox } from "@/components/ReviewBox";
import { InviteBanner } from "@/components/InviteBanner";
import { KINDS } from "../pools/shared";
import { Quick } from "../servers/ServersView";
import { tiersFor } from "@/lib/plans";

type Srv = { id: string; name: string; address?: string | null; status: string; category: string; expiresAt: string; owner: boolean; plan: { name: string; isFree: boolean; memoryMb: number; diskMb: number; cpuPercent: number }; egg: { name: string } | null };
type Me = { points: number; emailVerified: boolean; unreadMessages: number };
type Order = { id: string; type: string; status: string; amountKrw: number; createdAt: string };
type Msg = { id: string; title: string; body: string; readAt: string | null };
type Spec = { memoryMb: number; diskMb: number; cpuPercent: number };
type Pool = Spec & { id: string; expiresAt: string; used: Spec; servers?: { name: string }[]; autoRenew?: boolean; isOwner?: boolean };
type Overview = {
  uptime: Record<string, { ratio: number; lastOk: boolean }>;
};

const ORDER_TYPE: Record<string, string> = { DOMAIN: "도메인 구매", POOL: "유료 서버 구매", POOL_RENEWAL: "유료 서버 연장", POOL_UPGRADE: "업그레이드", POINT_CHARGE: "포인트 충전", NEW_SERVER: "서버 주문", RENEWAL: "서버 연장", UPGRADE: "플랜 변경", AI_CREDIT: "AI 크레딧" };
const daysLeft = (d: string) => Math.ceil((new Date(d).getTime() - Date.now()) / 86_400_000);

/** 오늘 / 어제 / 11월 25일 */
const dayLabel = (d: string) => {
  const k = (x: Date) => x.toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul" });
  const t = new Date();
  if (k(new Date(d)) === k(t)) return "오늘";
  if (k(new Date(d)) === k(new Date(t.getTime() - 86_400_000))) return "어제";
  return new Date(d).toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul", month: "long", day: "numeric" });
};
/** 서버 받기 (복셀 이미지 카드 · 종류마다 시작 가격) */
const MAKE: { href: string; img: string; label: string; from?: number }[] = [
  { href: "/order?mode=pool&line=MINECRAFT", img: "minecraft", label: "마크 서버", from: tiersFor("MINECRAFT")[0]?.priceKrw },
  { href: "/order?mode=pool&line=DISCORD_BOT", img: "discord-bot", label: "디스코드 봇", from: tiersFor("DISCORD_BOT")[0]?.priceKrw },
  { href: "/order?mode=pool&line=DATABASE", img: "database", label: "데이터베이스", from: tiersFor("DATABASE")[0]?.priceKrw },
  { href: "/order?mode=pool&line=APP", img: "apps", label: "앱", from: tiersFor("APP")[0]?.priceKrw },
  { href: "/sites", img: "sites", label: "주소 달기" },
];

export function Dashboard() {
  const servers = useApi<Srv[]>("/api/servers");
  const me = useApi<Me>("/api/me");
  const pools = useApi<Pool[]>("/api/pools");
  const orders = useApi<Order[]>("/api/orders");
  const msgs = useApi<Msg[]>("/api/me/messages");
  const ov = useApi<Overview>("/api/me/overview");
  useEffect(() => { if (me.data?.unreadMessages) void fetch("/api/me/messages", { method: "POST" }); }, [me.data?.unreadMessages]);

  const list = servers.data ?? [];
  const up = (id: string) => ov.data?.uptime[id];
  const on = list.filter((s) => s.status === "ACTIVE" && up(s.id)?.lastOk !== false).length;
  const pending = (orders.data ?? []).filter((o) => o.status === "PENDING");
  const unread = (msgs.data ?? []).filter((m) => !m.readAt);
  const soonest = [...(pools.data ?? []).map((p) => p.expiresAt), ...list.filter((s) => !s.plan.isFree).map((s) => s.expiresAt)].map(daysLeft).sort((a, b) => a - b)[0];
  const expiring = list.filter((s) => daysLeft(s.expiresAt) <= 3);
  const hasPool = (pools.data?.length ?? 0) > 0;
  // 샀지만 아직 설치 안 한 서버 (내 서버 화면의 '설치 전')
  const waiting = (pools.data ?? []).filter((p) => !p.servers?.length && daysLeft(p.expiresAt) > 0).length;
  const fresh = servers.data && pools.data && list.length === 0 && !hasPool;
  const onlyFree = list.length > 0 && list.every((s) => s.plan.isFree);

  const paid = (orders.data ?? []).filter((o) => o.status === "PAID" || o.status === "FULFILLED");
  const monthKey = (d: string) => new Date(d).toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul", year: "numeric", month: "numeric" });
  const thisMonth = paid.filter((o) => monthKey(o.createdAt) === monthKey(new Date().toISOString())).reduce((a, o) => a + o.amountKrw, 0);

  const todo: { href: string; label: string; n?: number }[] = [
    ...(pending.length ? [{ href: `/orders/${pending[0]!.id}`, label: "결제 대기", n: pending.length }] : []),
    ...(waiting ? [{ href: "/servers", label: "설치를 기다리는 서버", n: waiting }] : []),
    ...(expiring.length ? [{ href: `/servers/${expiring[0]!.id}`, label: "곧 끝나는 서버", n: expiring.length }] : []),
    ...(me.data && !me.data.emailVerified ? [{ href: "/account", label: "이메일 인증하기" }] : []),
  ];

  // 3일 안에 끝나는 유료 서버 중 자동 연장을 안 켠 것: 맨 위에 알려 준다
  const due = (pools.data ?? []).filter((p) => p.isOwner && !p.autoRenew && daysLeft(p.expiresAt) <= 3 && daysLeft(p.expiresAt) > -7);

  return (
    <div className="space-y-6">
      {due.length > 0 && (
        <div className="pop-in flex flex-wrap items-center gap-4 rounded-3xl border border-warn/40 bg-warn/10 px-5 py-4">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-warn/20 text-lg text-warn">⏰</span>
          <div className="min-w-0 flex-1">
            <div className="font-bold">{due[0]!.servers?.[0]?.name ? `"${due[0]!.servers[0].name}" 서버` : "설치 전 유료 서버"}{due.length > 1 ? ` 외 ${due.length - 1}개` : ""}가 {daysLeft(due[0]!.expiresAt) <= 0 ? "기간이 끝났어요" : `${daysLeft(due[0]!.expiresAt)}일 뒤에 끝나요`}</div>
            <div className="text-sm text-muted">지금 연장하거나, 포인트로 자동 연장을 켜 두면 다음부터 알아서 연장돼요.</div>
          </div>
          <Link href={`/servers?renew=${due[0]!.id}`} className="shrink-0 rounded-full bg-white px-4 py-2 text-sm font-bold text-[#05060a] transition hover:-translate-y-px">연장 · 자동 연장</Link>
        </div>
      )}
      {fresh && (
        <div className="grid gap-3 md:grid-cols-3">
          {[
            ["1", "서버 받기", "무료 · 유료 중에 골라요.", "/order", "서버 받기"],
            ["2", "관리하기", "웹에서 켜고 끄고 파일도 올려요.", "/servers", "내 서버 보기"],
            ["3", "접속하기", "주소로 접속하거나 웹에서 관리해요.", "/order?mode=free", "무료 서버 받기"],
          ].map(([n, t, d, href, cta]) => (
            <Link key={n} href={href!} className="group rounded-3xl border border-line bg-white/[0.02] p-6 transition hover:border-accent/50">
              <div className="text-4xl font-extrabold text-accent/40">{n}</div>
              <div className="mt-2 text-lg font-bold">{t}</div>
              <p className="mt-1 text-sm text-muted">{d}</p>
              <div className="mt-4 text-sm font-semibold text-accent">{cta} →</div>
            </Link>
          ))}
        </div>
      )}

      <div className="rounded-3xl border border-line bg-[radial-gradient(60%_120%_at_0%_0%,rgba(139,107,255,.18),transparent)] p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="text-xs font-semibold tracking-widest text-muted">보유 포인트</div>
            <div className="mt-1 text-3xl font-extrabold tracking-tight">{me.data?.points.toLocaleString() ?? "-"}<span className="text-lg text-muted"> P</span></div>
            <div className={cx("mt-1 text-sm", soonest !== undefined && soonest <= 3 ? "text-warn" : "text-muted")}>
              서버 {list.length + waiting}개 · 켜짐 {on}개{soonest !== undefined && ` · ${soonest <= 0 ? "기간이 끝난 서버가 있어요" : `가장 빨리 끝나는 서버 ${soonest}일 뒤`}`}
            </div>
          </div>
          <div className="flex flex-wrap gap-2 text-sm">
            <Link href="/points" className="rounded-full border border-line px-4 py-2 font-semibold transition hover:border-white/40">충전</Link>
          </div>
        </div>
      </div>

      {todo.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {todo.map((x) => (
            <Link key={x.label} href={x.href} className="flex items-center gap-2 rounded-full border border-warn/40 bg-warn/10 px-4 py-2 text-sm transition hover:border-warn">
              {x.label}{x.n !== undefined && <b className="text-warn">{x.n}</b>}<span className="text-muted">→</span>
            </Link>
          ))}
        </div>
      )}

      {unread.length > 0 && (
        <div className="space-y-2">
          {unread.slice(0, 3).map((m) => (
            <div key={m.id} className="rounded-2xl border border-accent/30 bg-accent/[0.06] px-5 py-3 text-sm"><b>{m.title}</b> <span className="text-muted">{m.body}</span></div>
          ))}
        </div>
      )}

      <InviteBanner />

      <section>
        <div className="mb-3 flex items-end justify-between"><h2 className="text-sm font-semibold tracking-widest text-muted">내 서버</h2>{list.length > 0 && <Link href="/servers" className="text-sm text-accent hover:underline">전체 →</Link>}</div>
        {!servers.data ? <Loading error={servers.error} /> : list.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-white/15 p-10 text-center text-sm text-muted">
            아직 없어요. <Link href="/order" className="text-accent hover:underline">서버 받기 →</Link>
          </div>
        ) : (
          <div className="stagger grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {list.map((s) => {
              const u = up(s.id);
              const left = daysLeft(s.expiresAt);
              const k = KINDS.find((x) => x.id === s.category);
              const off = s.status === "ACTIVE" && u?.lastOk === false;
              const [label, dot] = s.status !== "ACTIVE" ? [STATUS_KO[s.status] ?? s.status, "bg-bad"] : off ? ["꺼짐", "bg-bad"] : ["실행 중", "bg-ok animate-pulse"];
              return (
                <div key={s.id} className="group overflow-hidden rounded-3xl border border-line bg-white/[0.03] transition hover:-translate-y-0.5 hover:border-accent/60">
                  <Link href={`/servers/${s.id}`} className="block">
                    <div className="relative overflow-hidden">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      {k && <img loading="lazy" decoding="async" src={`/img/thumb/${k.img}.webp`} alt="" className="aspect-[16/8] w-full object-cover transition duration-500 group-hover:scale-105" />}
                      <span className="absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-black/60 px-2.5 py-1 text-xs font-semibold backdrop-blur"><i className={cx("h-2 w-2 rounded-full", dot)} />{label}</span>
                      {u && <span className="absolute right-3 top-3 rounded-full bg-black/60 px-2.5 py-1 text-xs backdrop-blur">가동률 {(u.ratio * 100).toFixed(1)}%</span>}
                    </div>
                    <div className="px-5 pt-4">
                      <div className="truncate text-lg font-bold group-hover:text-accent">{s.name}</div>
                      <div className="mt-0.5 text-sm text-muted">{k?.name ?? s.category} · RAM {mb(s.plan.memoryMb)} · <span className={cx(left <= 3 && "text-warn")}>{s.plan.isFree ? "무료" : left <= 0 ? "만료" : `${left}일 남음`}</span></div>
                    </div>
                  </Link>
                  <div className="flex items-center gap-2 px-5 pb-5 pt-4">
                    {s.owner && <Quick id={s.id} status={s.status} address={s.address} />}
                    <Link href={`/servers/${s.id}`} className="ml-auto rounded-full bg-white px-5 py-2 text-center text-sm font-bold text-[#05060a] transition hover:-translate-y-px">관리하기</Link>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {onlyFree && <AdBanner />}

      <div id="review" className="scroll-mt-20"><ReviewBox /></div>

      <section>
        <h2 className="mb-3 text-sm font-semibold tracking-widest text-muted">서버 받기</h2>
        <div className="no-bar -mx-5 flex gap-3 overflow-x-auto px-5 sm:mx-0 sm:grid sm:grid-cols-5 sm:px-0">
          {MAKE.map((m) => (
            <Link key={m.href} href={m.href} className="group w-40 shrink-0 overflow-hidden rounded-3xl border border-line bg-white/[0.03] transition hover:-translate-y-0.5 hover:border-accent/60 sm:w-auto">
              <div className="overflow-hidden">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img loading="lazy" decoding="async" src={`/img/thumb/${m.img}.webp`} alt="" className="aspect-[4/3] w-full object-cover transition duration-500 group-hover:scale-105" />
              </div>
              <div className="px-4 py-3">
                <div className="flex items-center justify-between text-sm font-bold">{m.label}<span className="text-muted transition group-hover:translate-x-0.5 group-hover:text-white">+</span></div>
                {m.from !== undefined && <div className="mt-0.5 text-xs text-muted">{m.from.toLocaleString()}원부터</div>}
              </div>
            </Link>
          ))}
        </div>
      </section>

      <div className="grid items-start gap-5">
        <section className="overflow-hidden rounded-3xl border border-line bg-white/[0.02]">
          <div className="bg-[radial-gradient(80%_140%_at_100%_0%,rgba(139,107,255,.16),transparent)] p-6">
            <div className="flex items-center justify-between"><h2 className="font-bold">결제</h2><Link href="/account?tab=pay" className="text-sm text-accent hover:underline">내역 →</Link></div>
            <div className="mt-4 text-xs font-semibold tracking-widest text-muted">이번 달 쓴 돈</div>
            <div className="mt-1 text-3xl font-extrabold tracking-tight">{krw(thisMonth)}</div>
          </div>
          {paid.length === 0 ? <p className="px-6 pb-6 text-sm text-muted">아직 없어요.</p> : (
            <div className="divide-y divide-line border-t border-line px-6">
              {/* 끝난 결제만 최근 3개. 나머지(대기 · 취소 포함)는 내역에서 */}
              {paid.slice(0, 3).map((o) => (
                <Link key={o.id} href={`/orders/${o.id}`} className="flex items-center gap-3 py-3 text-sm transition hover:text-accent">
                  <div className="min-w-0 flex-1"><div className="truncate font-semibold">{ORDER_TYPE[o.type] ?? o.type}</div><div className="text-xs text-muted">{dayLabel(o.createdAt)}</div></div>
                  <b className="whitespace-nowrap tabular-nums">{krw(o.amountKrw)}</b>
                  <StatusBadge s={o.status} />
                </Link>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
