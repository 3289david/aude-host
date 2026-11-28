"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { StatusBadge, Loading, useApi, cx } from "@/components/ui";
import { mb, dt, krw } from "@/lib/api";
import { AdBanner } from "@/components/AdBanner";

type Srv = { id: string; name: string; status: string; category: string; expiresAt: string; owner: boolean; plan: { name: string; isFree: boolean; memoryMb: number; diskMb: number; cpuPercent: number }; egg: { name: string } | null };
type Me = { points: number; emailVerified: boolean; unreadMessages: number };
type Order = { id: string; type: string; status: string; amountKrw: number; createdAt: string };
type Msg = { id: string; title: string; body: string; readAt: string | null };
type Spec = { memoryMb: number; diskMb: number; cpuPercent: number };
type Pool = Spec & { id: string; expiresAt: string; used: Spec };
type Overview = {
  usage: Record<string, { hour: string; cpu: number; mem: number }[]>;
  uptime: Record<string, { ratio: number; lastOk: boolean }>;
  activity: { id: string; serverId: string | null; server: string; action: string; at: string; who: string | null }[];
};

const CATEGORY: Record<string, string> = { MINECRAFT: "마인크래프트", DISCORD_BOT: "디스코드 봇", TELEGRAM_BOT: "텔레그램 봇", GAME: "게임", APP: "앱", DATABASE: "DB", LAVALINK: "Lavalink", VOICE: "음성", GENERAL: "VPS" };
const ORDER_TYPE: Record<string, string> = { POOL: "사양 구매", POOL_RENEWAL: "사양 연장", POINT_CHARGE: "포인트 충전", NEW_SERVER: "서버 주문", RENEWAL: "서버 연장", UPGRADE: "플랜 변경", AI_CREDIT: "AI 크레딧" };
const ACTION: Record<string, string> = {
  "power.start": "켰어요", "power.stop": "껐어요", "power.restart": "재시작했어요", "power.kill": "강제 종료했어요",
  "server.crashed": "갑자기 꺼졌어요", "server.auto_restarted": "자동으로 다시 켰어요", "health.down": "응답이 없어요", "health.recovered": "다시 응답해요", "health.auto_restart": "응답이 없어 다시 켰어요",
  "server.created": "만들었어요", "server.reinstall": "재설치했어요", "server.expired": "기간이 끝났어요", "server.renewed": "연장했어요", "server.settings_updated": "설정을 바꿨어요",
  "backup.create": "백업했어요", "backup.delete": "백업을 지웠어요", "backup.restore": "백업을 되돌렸어요",
  "deploy.success": "배포했어요", "deploy.failed": "배포에 실패했어요", "deploy.queued": "배포를 시작했어요",
  "plugin.install": "플러그인을 설치했어요", "paper.install": "버전을 바꿨어요", "modpack.install": "모드팩을 설치했어요", "startup.update": "시작 설정을 바꿨어요",
  "file.write": "파일을 고쳤어요", "console.command": "명령어를 보냈어요", "member.invite": "멤버를 초대했어요", "member.joined": "멤버가 들어왔어요",
  "schedule.create": "예약 작업을 만들었어요", "schedule.execute": "예약 작업을 실행했어요", "ai.use": "AI 를 썼어요",
};
const BAD = new Set(["server.crashed", "health.down", "deploy.failed", "server.expired"]);
const daysLeft = (d: string) => Math.ceil((new Date(d).getTime() - Date.now()) / 86_400_000);
const ago = (d: string) => {
  const m = Math.floor((Date.now() - new Date(d).getTime()) / 60000);
  return m < 1 ? "방금" : m < 60 ? `${m}분 전` : m < 1440 ? `${Math.floor(m / 60)}시간 전` : `${Math.floor(m / 1440)}일 전`;
};

function Tile({ href, label, value, sub, tone }: { href?: string; label: string; value: React.ReactNode; sub?: React.ReactNode; tone?: "warn" }) {
  const body = (
    <>
      <div className="text-sm text-muted">{label}</div>
      <div className={cx("mt-1 text-2xl font-extrabold tracking-tight", tone === "warn" && "text-warn")}>{value}</div>
      {sub && <div className="mt-1 text-xs text-muted">{sub}</div>}
    </>
  );
  const cls = cx("block rounded-2xl border bg-white/[0.02] px-5 py-4 transition", tone === "warn" ? "border-warn/40" : "border-line", href && "hover:border-accent/50");
  return href ? <Link href={href} className={cls}>{body}</Link> : <div className={cls}>{body}</div>;
}

/** 최근 24시간 RAM (한 시간에 막대 하나) + 아래 줄은 CPU 진하기 */
function Usage({ rows, s }: { rows: { hour: string; cpu: number; mem: number }[]; s: Srv }) {
  const [hover, setHover] = useState<number | null>(null);
  if (rows.length < 2) return <div className="grid h-[76px] place-items-center rounded-xl bg-white/[0.02] text-xs text-muted">사용량 기록을 모으는 중</div>;
  const memMax = s.plan.memoryMb || Math.max(...rows.map((r) => r.mem), 1);
  const cpuMax = s.plan.cpuPercent || 100;
  const h = hover ?? rows.length - 1;
  const r = rows[h]!;
  return (
    <div onMouseLeave={() => setHover(null)}>
      <div className="mb-1.5 flex justify-between text-xs text-muted">
        <span>RAM <b className="text-white">{mb(r.mem)}</b> · CPU <b className="text-white">{r.cpu}%</b></span>
        <span>{hover === null ? "지금" : `${Number(r.hour.slice(11))}시`}</span>
      </div>
      <div className="flex h-12 items-end gap-[2px]">
        {rows.map((x, i) => (
          <div key={x.hour} onMouseEnter={() => setHover(i)} className="flex h-full flex-1 items-end">
            <div className={cx("w-full rounded-t-[3px] transition-colors", hover === i ? "bg-[#b4a0ff]" : "bg-accent/70")} style={{ height: `${Math.max(4, Math.min(100, (x.mem / memMax) * 100))}%` }} />
          </div>
        ))}
      </div>
      <div className="mt-1 flex h-1.5 gap-[2px]">
        {rows.map((x) => <div key={x.hour} className="flex-1 rounded-full" style={{ background: `rgba(139,107,255,${0.12 + Math.min(1, x.cpu / cpuMax) * 0.8})` }} />)}
      </div>
    </div>
  );
}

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
  const total = (pools.data ?? []).reduce((a, p) => a + p.memoryMb, 0);
  const used = (pools.data ?? []).reduce((a, p) => a + p.used.memoryMb, 0);
  const soonest = [...(pools.data ?? []).map((p) => p.expiresAt), ...list.filter((s) => !s.plan.isFree).map((s) => s.expiresAt)].map(daysLeft).sort((a, b) => a - b)[0];
  const expiring = list.filter((s) => daysLeft(s.expiresAt) <= 3);
  const hasPool = (pools.data?.length ?? 0) > 0;
  const fresh = servers.data && pools.data && list.length === 0 && !hasPool;
  const onlyFree = list.length > 0 && list.every((s) => s.plan.isFree);

  // 같은 일이 연달아 있으면 한 줄로 묶는다
  const activity = (ov.data?.activity ?? []).reduce<(Overview["activity"][number] & { n: number })[]>((acc, a) => {
    const last = acc[acc.length - 1];
    if (last && last.serverId === a.serverId && last.action === a.action && last.who === a.who) last.n++;
    else acc.push({ ...a, n: 1 });
    return acc;
  }, []).slice(0, 6);

  const todo: { href: string; label: string; n?: number }[] = [
    ...(pending.length ? [{ href: `/orders/${pending[0]!.id}`, label: "결제 대기", n: pending.length }] : []),
    ...(expiring.length ? [{ href: `/servers/${expiring[0]!.id}`, label: "곧 끝나는 서버", n: expiring.length }] : []),
    ...(me.data && !me.data.emailVerified ? [{ href: "/account", label: "이메일 인증하기" }] : []),
  ];

  return (
    <div className="space-y-6">
      {fresh && (
        <div className="grid gap-3 md:grid-cols-3">
          {[
            ["1", "사양 고르기", "무료로 먼저 시작해도 돼요.", "/order?mode=pool", "사양 고르기"],
            ["2", "서버 만들기", "마크 · 봇 · DB 뭐든지.", "/servers", "내 서버 보기"],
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

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Tile href="/points" label="포인트" value={<>{me.data?.points.toLocaleString() ?? "-"}<span className="text-base text-muted"> P</span></>} sub="충전 · 내역 →" />
        <Tile href="/servers" label="켜진 서버" value={<>{on}<span className="text-base text-muted"> / {list.length}</span></>} sub={list.length ? "관리하기 →" : "서버 만들기 →"} />
        <Tile href={hasPool ? "/servers" : "/order?mode=pool"} label="내 사양 RAM" value={hasPool ? <>{mb(used)}<span className="text-base text-muted"> / {mb(total)}</span></> : <span className="text-muted">없음</span>} sub={hasPool ? <div className="mt-1.5 h-1.5 rounded-full bg-white/[0.06]"><div className="h-1.5 rounded-full bg-accent" style={{ width: `${total ? Math.min(100, (used / total) * 100) : 0}%` }} /></div> : "사양 구매 →"} />
        <Tile href="/servers" label="다음 만료" tone={soonest !== undefined && soonest <= 3 ? "warn" : undefined} value={soonest === undefined ? "-" : soonest <= 0 ? "만료됨" : `${soonest}일 뒤`} sub={soonest !== undefined ? "연장하기 →" : undefined} />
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

      <section>
        <div className="mb-3 flex items-end justify-between"><h2 className="text-xl font-bold">내 서버</h2>{list.length > 0 && <Link href="/servers" className="text-sm text-accent hover:underline">전체 →</Link>}</div>
        {!servers.data ? <Loading error={servers.error} /> : list.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-white/15 p-10 text-center text-sm text-muted">
            아직 없어요. <Link href={hasPool ? "/servers?new=MINECRAFT" : "/order?mode=free"} className="text-accent hover:underline">{hasPool ? "첫 서버 만들기" : "무료로 시작하기"} →</Link>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {list.map((s) => {
              const u = up(s.id);
              const left = daysLeft(s.expiresAt);
              const live = s.status !== "ACTIVE" ? null : u?.lastOk === false ? { label: "꺼짐", dot: "bg-bad" } : { label: "켜짐", dot: "bg-ok shadow-[0_0_8px_rgba(52,211,153,.8)]" };
              return (
                <Link key={s.id} href={`/servers/${s.id}`} className="group rounded-3xl border border-line bg-white/[0.02] p-5 transition hover:-translate-y-0.5 hover:border-accent/50">
                  <div className="flex items-center justify-between gap-2">
                    <b className="truncate text-lg">{s.name}</b>
                    {live ? <span className="flex shrink-0 items-center gap-1.5 text-xs text-muted"><i className={cx("h-2 w-2 rounded-full", live.dot)} />{live.label}</span> : <StatusBadge s={s.status} />}
                  </div>
                  <div className="mt-0.5 text-sm text-muted">{CATEGORY[s.category] ?? s.category}{s.egg ? ` · ${s.egg.name}` : ""}{!s.owner ? " · 공유됨" : ""}</div>
                  <div className="mt-4"><Usage rows={ov.data?.usage[s.id] ?? []} s={s} /></div>
                  <div className="mt-4 flex justify-between border-t border-line pt-3 text-xs text-muted">
                    <span>7일 가동률 <b className="text-white">{u ? `${(u.ratio * 100).toFixed(1)}%` : "-"}</b></span>
                    <span className={cx(left <= 3 && "text-warn")}>{s.plan.isFree ? "무료" : left <= 0 ? "만료" : `${left}일 남음`}</span>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </section>

      {onlyFree && <AdBanner />}

      <div className="grid items-start gap-5 lg:grid-cols-2">
        <section className="rounded-3xl border border-line bg-white/[0.02] p-6">
          <h2 className="mb-3 font-bold">최근 활동</h2>
          {!ov.data ? <Loading error={ov.error} /> : activity.length === 0 ? <p className="text-sm text-muted">아직 없어요.</p> : (
            <div className="divide-y divide-line">
              {activity.map((a) => (
                <Link key={a.id} href={a.serverId ? `/servers/${a.serverId}` : "/servers"} className="flex items-center gap-3 py-2.5 text-sm transition hover:text-accent">
                  <i className={cx("h-1.5 w-1.5 shrink-0 rounded-full", BAD.has(a.action) ? "bg-bad" : "bg-accent/60")} />
                  <span className="min-w-0 flex-1 truncate"><b>{a.server}</b> <span className={cx(BAD.has(a.action) ? "text-bad" : "text-muted")}>{a.who && !BAD.has(a.action) ? `${a.who}님이 ` : ""}{ACTION[a.action] ?? a.action}</span>{a.n > 1 && <span className="ml-1.5 rounded-full bg-white/[0.06] px-1.5 text-xs text-muted">×{a.n}</span>}</span>
                  <span className="shrink-0 text-xs text-muted">{ago(a.at)}</span>
                </Link>
              ))}
            </div>
          )}
        </section>
        <section className="rounded-3xl border border-line bg-white/[0.02] p-6">
          <div className="mb-3 flex items-center justify-between"><h2 className="font-bold">최근 주문</h2><Link href="/points" className="text-sm text-accent hover:underline">내역 →</Link></div>
          {(orders.data?.length ?? 0) === 0 ? <p className="text-sm text-muted">아직 없어요.</p> : (
            <div className="divide-y divide-line">
              {orders.data!.slice(0, 5).map((o) => (
                <Link key={o.id} href={`/orders/${o.id}`} className="flex items-center gap-3 py-2.5 text-sm transition hover:text-accent">
                  <div className="min-w-0 flex-1"><div className="truncate">{ORDER_TYPE[o.type] ?? o.type}</div><div className="text-xs text-muted">{dt(o.createdAt)}</div></div>
                  <b className="whitespace-nowrap">{krw(o.amountKrw)}</b>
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
