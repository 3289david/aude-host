"use client";
import Link from "next/link";
import { useEffect } from "react";
import { Card, StatusBadge, Empty, Loading, useApi, Meter, cx } from "@/components/ui";
import { mb, dt, krw } from "@/lib/api";
import { AdBanner } from "@/components/AdBanner";

type Srv = { id: string; name: string; status: string; category: string; backend: string; expiresAt: string; owner: boolean; plan: { name: string; isFree: boolean; memoryMb: number; diskMb: number; cpuPercent: number }; egg: { name: string } | null; node: { name: string; location: string } | null };
type Me = { name: string; points: number; level: number; unreadMessages: number; emailVerified: boolean };
type Order = { id: string; type: string; status: string; amountKrw: number; createdAt: string };
type Msg = { id: string; title: string; body: string; readAt: string | null; createdAt: string };
type Spec = { memoryMb: number; diskMb: number; cpuPercent: number };
type Pool = Spec & { id: string; expiresAt: string; used: Spec; servers: { id: string }[] };

const CATEGORY: Record<string, string> = { MINECRAFT: "마인크래프트", DISCORD_BOT: "디스코드 봇", TELEGRAM_BOT: "텔레그램 봇", GAME: "게임 서버", APP: "애플리케이션", DATABASE: "데이터베이스", LAVALINK: "Lavalink", VOICE: "TeamSpeak", GENERAL: "VPS" };
const ORDER_TYPE: Record<string, string> = { POOL: "사양 구매", POOL_RENEWAL: "사양 갱신", POINT_CHARGE: "포인트 충전", NEW_SERVER: "서버 주문", RENEWAL: "서버 갱신", UPGRADE: "플랜 변경", AI_CREDIT: "AI 크레딧" };
const STATUS: Record<string, { label: string; dot: string }> = {
  ACTIVE: { label: "실행 중", dot: "bg-ok" }, PROVISIONING: { label: "만드는 중", dot: "bg-warn" }, SUSPENDED: { label: "정지됨", dot: "bg-bad" },
  EXPIRED: { label: "만료됨", dot: "bg-bad" }, INSTALL_FAILED: { label: "설치 실패", dot: "bg-bad" },
};
const daysLeft = (d: string) => Math.ceil((new Date(d).getTime() - Date.now()) / 86_400_000);

export function Dashboard() {
  const servers = useApi<Srv[]>("/api/servers");
  const me = useApi<Me>("/api/me");
  const pools = useApi<Pool[]>("/api/pools");
  const orders = useApi<Order[]>("/api/orders");
  const msgs = useApi<Msg[]>("/api/me/messages");
  useEffect(() => { if (me.data?.unreadMessages) void fetch("/api/me/messages", { method: "POST" }); }, [me.data?.unreadMessages]);

  const list = servers.data ?? [];
  const running = list.filter((s) => s.status === "ACTIVE").length;
  const pending = (orders.data ?? []).filter((o) => o.status === "PENDING");
  const unread = (msgs.data ?? []).filter((m) => !m.readAt);
  const total = (pools.data ?? []).reduce((a, p) => ({ memoryMb: a.memoryMb + p.memoryMb, cpuPercent: a.cpuPercent + p.cpuPercent }), { memoryMb: 0, cpuPercent: 0 });
  const used = (pools.data ?? []).reduce((a, p) => ({ memoryMb: a.memoryMb + p.used.memoryMb, cpuPercent: a.cpuPercent + p.used.cpuPercent }), { memoryMb: 0, cpuPercent: 0 });
  const soonest = (pools.data ?? []).map((p) => daysLeft(p.expiresAt)).sort((a, b) => a - b)[0];
  const hasPool = (pools.data?.length ?? 0) > 0;
  const fresh = servers.data && pools.data && list.length === 0 && !hasPool;
  const onlyFree = list.length > 0 && list.every((s) => s.plan.isFree);

  return (
    <div className="space-y-8">

      {/* 처음 온 사람: 3단계 안내 */}
      {fresh && (
        <div className="grid gap-4 md:grid-cols-3">
          {[
            ["1", "사양 고르기", "RAM · CPU 묶음을 골라 결제해요. 무료 서버로 먼저 시작해도 돼요.", "/order?mode=pool", "사양 고르기"],
            ["2", "서버 만들기", "산 사양 안에서 마크, 봇, DB 등 원하는 서버를 만들어요.", "/servers", "내 서버 보기"],
            ["3", "접속하기", "만들어진 주소로 접속하거나 웹 콘솔에서 바로 관리해요.", "/order?mode=free", "무료 서버 받기"],
          ].map(([n, t, d, href, cta]) => (
            <Card key={n} className="relative overflow-hidden">
              <div className="text-5xl font-extrabold text-accent/40">{n}</div>
              <div className="mt-2 text-lg font-bold">{t}</div>
              <p className="mt-1 text-sm text-muted">{d}</p>
              <Link href={href!} className="mt-4 inline-block text-sm font-semibold text-accent hover:underline">{cta} →</Link>
            </Card>
          ))}
        </div>
      )}

      {/* 한눈에 보기 */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Link href="/points" className="group"><Card className="h-full transition group-hover:border-accent/50">
          <div className="text-sm text-muted">보유 포인트</div>
          <div className="mt-1 text-3xl font-extrabold">{me.data?.points.toLocaleString() ?? "-"}<span className="text-base text-muted"> P</span></div>
          <div className="mt-2 text-xs text-accent">충전 · 내역 →</div>
        </Card></Link>
        <Link href="/servers" className="group"><Card className="h-full transition group-hover:border-accent/50">
          <div className="text-sm text-muted">내 사양 RAM</div>
          {hasPool ? <div className="mt-3"><Meter label={`${mb(used.memoryMb)} / ${mb(total.memoryMb)}`} value={used.memoryMb} max={total.memoryMb} unit={mb} /></div> : <div className="mt-1 text-3xl font-extrabold text-muted">없음</div>}
          <div className="mt-2 text-xs text-accent">{hasPool ? "나눠 쓰기 →" : "사양 구매 →"}</div>
        </Card></Link>
        <Card>
          <div className="text-sm text-muted">서버</div>
          <div className="mt-1 text-3xl font-extrabold">{running}<span className="text-base text-muted"> / {list.length} 실행 중</span></div>
          {hasPool && <div className="mt-2 text-xs text-muted">CPU {used.cpuPercent}% / {total.cpuPercent}% 사용</div>}
        </Card>
        <Card className={cx(soonest !== undefined && soonest <= 3 && "border-warn/50")}>
          <div className="text-sm text-muted">다음 만료</div>
          <div className="mt-1 text-3xl font-extrabold">{soonest === undefined ? "-" : soonest <= 0 ? "만료됨" : `${soonest}일`}</div>
          {soonest !== undefined && <Link href="/servers" className="mt-2 inline-block text-xs text-accent">갱신하기 →</Link>}
        </Card>
      </div>

      {/* 해야 할 일 */}
      {(pending.length > 0 || unread.length > 0) && (
        <div className="grid gap-4 md:grid-cols-2">
          {pending.length > 0 && <Card title={`결제 대기 ${pending.length}건`} className="border-warn/40">{pending.map((o) => <Link key={o.id} href={`/orders/${o.id}`} className="flex justify-between border-b border-line py-2.5 text-sm last:border-0"><span>{ORDER_TYPE[o.type] ?? o.type} · {krw(o.amountKrw)}</span><span className="text-accent">결제하기 →</span></Link>)}</Card>}
          {unread.length > 0 && <Card title={`새 알림 ${unread.length}개`}>{unread.map((m) => <div key={m.id} className="border-b border-line py-2.5 text-sm last:border-0"><b>{m.title}</b> <span className="text-muted">{m.body}</span></div>)}</Card>}
        </div>
      )}

      {/* 내 서버 */}
      <section>
        <div className="mb-4 flex items-end justify-between"><h2 className="text-xl font-bold">내 서버</h2>{list.length > 0 && <Link href="/servers" className="text-sm text-accent">크기 나누기 →</Link>}</div>
        {!servers.data ? <Loading error={servers.error} /> : list.length === 0 ? (
          <Empty>아직 서버가 없어요. <Link href={hasPool ? "/servers?new=MINECRAFT" : "/order?mode=free"} className="text-accent underline">{hasPool ? "사양 안에서 첫 서버 만들기" : "무료 서버로 시작하기"}</Link></Empty>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {list.map((s) => {
              const st = STATUS[s.status] ?? { label: s.status, dot: "bg-muted" };
              const left = daysLeft(s.expiresAt);
              return (
                <Link key={s.id} href={`/servers/${s.id}`} className="group rounded-2xl border border-line bg-white/[0.03] p-5 transition hover:-translate-y-0.5 hover:border-accent/60">
                  <div className="flex items-center justify-between gap-2">
                    <b className="truncate text-lg">{s.name}</b>
                    <span className="flex shrink-0 items-center gap-1.5 text-xs text-muted"><i className={cx("h-2 w-2 rounded-full", st.dot)} />{st.label}</span>
                  </div>
                  <div className="mt-1 text-sm text-muted">{CATEGORY[s.category] ?? s.category}{s.egg ? ` · ${s.egg.name}` : ""}{!s.owner ? " · 공유됨" : ""}</div>
                  <div className="mt-4 grid grid-cols-3 gap-2 text-center text-xs">
                    <div className="rounded-lg bg-panel2 py-2"><div className="text-muted">RAM</div><div className="font-bold">{mb(s.plan.memoryMb)}</div></div>
                    <div className="rounded-lg bg-panel2 py-2"><div className="text-muted">CPU</div><div className="font-bold">{s.plan.cpuPercent}%</div></div>
                    <div className="rounded-lg bg-panel2 py-2"><div className="text-muted">남은 기간</div><div className={cx("font-bold", left <= 3 && "text-warn")}>{left <= 0 ? "만료" : `${left}일`}</div></div>
                  </div>
                  <div className="mt-4 text-sm font-semibold text-accent opacity-0 transition group-hover:opacity-100">관리하기 →</div>
                </Link>
              );
            })}
          </div>
        )}
      </section>

      {onlyFree && <AdBanner />}

      {/* 최근 주문 */}
      {(orders.data?.length ?? 0) > 0 && (
        <Card title="최근 주문">
          <div className="divide-y divide-line">
            {orders.data!.slice(0, 6).map((o) => (
              <Link key={o.id} href={`/orders/${o.id}`} className="flex items-center justify-between gap-3 py-2.5 text-sm hover:text-accent">
                <span>{ORDER_TYPE[o.type] ?? o.type}</span>
                <span className="flex items-center gap-3"><span className="font-semibold">{krw(o.amountKrw)}</span><StatusBadge s={o.status} /><span className="hidden text-xs text-muted sm:inline">{dt(o.createdAt)}</span></span>
              </Link>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
