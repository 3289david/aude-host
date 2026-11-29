"use client";
import Link from "next/link";
import { useEffect } from "react";
import { StatusBadge, STATUS_KO, Loading, useApi, cx } from "@/components/ui";
import { mb, krw } from "@/lib/api";
import { AdBanner } from "@/components/AdBanner";
import { KINDS } from "../pools/shared";

type Srv = { id: string; name: string; status: string; category: string; expiresAt: string; owner: boolean; plan: { name: string; isFree: boolean; memoryMb: number; diskMb: number; cpuPercent: number }; egg: { name: string } | null };
type Me = { points: number; emailVerified: boolean; unreadMessages: number };
type Order = { id: string; type: string; status: string; amountKrw: number; createdAt: string };
type Msg = { id: string; title: string; body: string; readAt: string | null };
type Spec = { memoryMb: number; diskMb: number; cpuPercent: number };
type Pool = Spec & { id: string; expiresAt: string; used: Spec };
type Overview = {
  uptime: Record<string, { ratio: number; lastOk: boolean }>;
  activity: { id: string; serverId: string | null; server: string; action: string; at: string; who: string | null }[];
};

const CATEGORY: Record<string, string> = { MINECRAFT: "마인크래프트", DISCORD_BOT: "디스코드 봇", TELEGRAM_BOT: "텔레그램 봇", GAME: "게임", APP: "앱", DATABASE: "DB", LAVALINK: "Lavalink", VOICE: "음성", GENERAL: "VPS" };
const ORDER_TYPE: Record<string, string> = { POOL: "사양 구매", POOL_RENEWAL: "사양 연장", POOL_UPGRADE: "사양 늘리기", POINT_CHARGE: "포인트 충전", NEW_SERVER: "서버 주문", RENEWAL: "서버 연장", UPGRADE: "플랜 변경", AI_CREDIT: "AI 크레딧" };
const ACTION: Record<string, string> = {
  "power.start": "켰어요", "power.stop": "껐어요", "power.restart": "재시작했어요", "power.kill": "강제 종료했어요",
  "server.crashed": "갑자기 꺼졌어요", "server.auto_restarted": "자동으로 다시 켰어요", "health.down": "응답이 없어요", "health.recovered": "다시 응답해요", "health.auto_restart": "응답이 없어 다시 켰어요",
  "server.created": "만들었어요", "server.reinstall": "재설치했어요", "server.expired": "기간이 끝났어요", "server.renewed": "연장했어요", "server.settings_updated": "설정을 바꿨어요",
  "backup.create": "백업했어요", "backup.delete": "백업을 지웠어요", "backup.restore": "백업을 되돌렸어요",
  "deploy.success": "배포했어요", "deploy.failed": "배포에 실패했어요", "deploy.queued": "배포를 시작했어요",
  "plugin.install": "플러그인을 설치했어요", "paper.install": "버전을 바꿨어요", "modpack.install": "모드팩을 설치했어요", "startup.update": "시작 설정을 바꿨어요",
  "file.write": "파일을 고쳤어요", "console.command": "명령어를 보냈어요", "member.invite": "멤버를 초대했어요", "member.joined": "멤버가 들어왔어요",
  "domain.removed": "도메인을 뺐어요", "domain.custom_added": "도메인을 연결했어요", "domain.subdomain_created": "주소를 만들었어요", "member.remove": "멤버를 뺐어요", "member.role": "멤버 권한을 바꿨어요",
  "bedrock.enable": "Bedrock 접속을 켰어요", "bedrock.ready": "Bedrock 접속이 준비됐어요",
  "schedule.create": "예약 작업을 만들었어요", "schedule.execute": "예약 작업을 실행했어요", "ai.use": "AI 를 썼어요",
};
const BAD = new Set(["server.crashed", "health.down", "deploy.failed", "server.expired"]);
const daysLeft = (d: string) => Math.ceil((new Date(d).getTime() - Date.now()) / 86_400_000);
const ago = (d: string) => {
  const m = Math.floor((Date.now() - new Date(d).getTime()) / 60000);
  return m < 1 ? "방금" : m < 60 ? `${m}분 전` : m < 1440 ? `${Math.floor(m / 60)}시간 전` : `${Math.floor(m / 1440)}일 전`;
};

/** 오늘 / 어제 / 11월 25일 */
const dayLabel = (d: string) => {
  const k = (x: Date) => x.toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul" });
  const t = new Date();
  if (k(new Date(d)) === k(t)) return "오늘";
  if (k(new Date(d)) === k(new Date(t.getTime() - 86_400_000))) return "어제";
  return new Date(d).toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul", month: "long", day: "numeric" });
};
const time = (d: string) => new Date(d).toLocaleTimeString("ko-KR", { timeZone: "Asia/Seoul", hour: "numeric", minute: "2-digit" });
/** 새로 만들 수 있는 것 (복셀 이미지 카드) */
const MAKE = [
  { href: "/servers?new=MINECRAFT", img: "minecraft", label: "마크 서버" },
  { href: "/servers?new=DISCORD_BOT", img: "discord-bot", label: "디스코드 봇" },
  { href: "/servers?new=DATABASE", img: "database", label: "데이터베이스" },
  { href: "/servers?new=APP", img: "apps", label: "Node.js · Python 앱" },
  { href: "/sites", img: "sites", label: "주소 달기" },
];

/** 얇은 사용량 막대 (내 서버 화면과 같은 모양) */
function Bar({ label, used, total, fmt }: { label: string; used: number; total: number; fmt: (n: number) => string }) {
  const pct = total ? Math.min(100, (used / total) * 100) : 0;
  return (
    <div>
      <div className="flex items-baseline justify-between text-xs"><span className="text-muted">{label}</span><span className="tabular-nums"><b>{fmt(used)}</b><span className="text-muted"> / {fmt(total)}</span></span></div>
      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/10"><div className={cx("h-full rounded-full", pct > 90 ? "bg-warn" : "bg-gradient-to-r from-accent to-[#c4b2ff]")} style={{ width: `${pct}%` }} /></div>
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
  const sum = (k: keyof Spec, used?: boolean) => (pools.data ?? []).reduce((a, p) => a + (used ? p.used[k] : p[k]), 0);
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
  }, []).slice(0, 8);
  const byDay = activity.reduce<{ day: string; items: typeof activity }[]>((acc, a) => {
    const d = dayLabel(a.at);
    if (acc[acc.length - 1]?.day === d) acc[acc.length - 1]!.items.push(a);
    else acc.push({ day: d, items: [a] });
    return acc;
  }, []);
  const catOf = new Map(list.map((x) => [x.id, x.category]));
  const paid = (orders.data ?? []).filter((o) => o.status === "PAID" || o.status === "FULFILLED");
  const monthKey = (d: string) => new Date(d).toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul", year: "numeric", month: "numeric" });
  const thisMonth = paid.filter((o) => monthKey(o.createdAt) === monthKey(new Date().toISOString())).reduce((a, o) => a + o.amountKrw, 0);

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

      <div className="rounded-3xl border border-line bg-[radial-gradient(60%_120%_at_0%_0%,rgba(139,107,255,.18),transparent)] p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="text-xs font-semibold tracking-widest text-muted">보유 포인트</div>
            <div className="mt-1 text-3xl font-extrabold tracking-tight">{me.data?.points.toLocaleString() ?? "-"}<span className="text-lg text-muted"> P</span></div>
            <div className={cx("mt-1 text-sm", soonest !== undefined && soonest <= 3 ? "text-warn" : "text-muted")}>
              켜진 서버 {on} / {list.length}{soonest !== undefined && ` · ${soonest <= 0 ? "만료된 게 있어요" : `${soonest}일 뒤 만료`}`}
            </div>
          </div>
          <div className="flex flex-wrap gap-2 text-sm">
            <Link href="/points" className="rounded-full border border-line px-4 py-2 font-semibold transition hover:border-white/40">충전</Link>
            <Link href="/servers" className={cx("rounded-full px-4 py-2 font-semibold transition", soonest !== undefined && soonest <= 3 ? "bg-accent text-white" : "border border-line hover:border-white/40")}>연장</Link>
          </div>
        </div>
        {hasPool && (
          <div className="mt-6 grid gap-5 sm:grid-cols-3">
            <Bar label="RAM" used={sum("memoryMb", true)} total={sum("memoryMb")} fmt={mb} />
            <Bar label="CPU" used={sum("cpuPercent", true)} total={sum("cpuPercent")} fmt={(n) => `${n}%`} />
            <Bar label="저장공간" used={sum("diskMb", true)} total={sum("diskMb")} fmt={mb} />
          </div>
        )}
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
        <div className="mb-3 flex items-end justify-between"><h2 className="text-sm font-semibold tracking-widest text-muted">내 서버</h2>{list.length > 0 && <Link href="/servers" className="text-sm text-accent hover:underline">전체 →</Link>}</div>
        {!servers.data ? <Loading error={servers.error} /> : list.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-white/15 p-10 text-center text-sm text-muted">
            아직 없어요. <Link href={hasPool ? "/servers?new=MINECRAFT" : "/order?mode=free"} className="text-accent hover:underline">{hasPool ? "첫 서버 만들기" : "무료로 시작하기"} →</Link>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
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
                      {k && <img src={`/img/thumb/${k.img}.webp`} alt="" className="aspect-[16/8] w-full object-cover transition duration-500 group-hover:scale-105" />}
                      <span className="absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-black/60 px-2.5 py-1 text-xs font-semibold backdrop-blur"><i className={cx("h-2 w-2 rounded-full", dot)} />{label}</span>
                      {u && <span className="absolute right-3 top-3 rounded-full bg-black/60 px-2.5 py-1 text-xs backdrop-blur">가동률 {(u.ratio * 100).toFixed(1)}%</span>}
                    </div>
                    <div className="px-5 pt-4">
                      <div className="truncate text-lg font-bold group-hover:text-accent">{s.name}</div>
                      <div className="mt-0.5 text-sm text-muted">{k?.name ?? s.category} · RAM {mb(s.plan.memoryMb)} · <span className={cx(left <= 3 && "text-warn")}>{s.plan.isFree ? "무료" : left <= 0 ? "만료" : `${left}일 남음`}</span></div>
                    </div>
                  </Link>
                  <div className="px-5 pb-5 pt-4">
                    <Link href={`/servers/${s.id}`} className="block rounded-full bg-white py-2 text-center text-sm font-bold text-[#05060a] transition hover:-translate-y-px">관리하기</Link>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {onlyFree && <AdBanner />}

      <section>
        <h2 className="mb-3 text-sm font-semibold tracking-widest text-muted">새로 만들기</h2>
        <div className="no-bar -mx-5 flex gap-3 overflow-x-auto px-5 sm:mx-0 sm:grid sm:grid-cols-5 sm:px-0">
          {MAKE.map((m) => (
            <Link key={m.href} href={m.href} className="group w-40 shrink-0 overflow-hidden rounded-3xl border border-line bg-white/[0.03] transition hover:-translate-y-0.5 hover:border-accent/60 sm:w-auto">
              <div className="overflow-hidden">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/img/thumb/${m.img}.webp`} alt="" className="aspect-[4/3] w-full object-cover transition duration-500 group-hover:scale-105" />
              </div>
              <div className="flex items-center justify-between px-4 py-3 text-sm font-bold">{m.label}<span className="text-muted transition group-hover:translate-x-0.5 group-hover:text-white">+</span></div>
            </Link>
          ))}
        </div>
      </section>

      <div className="grid items-start gap-5 lg:grid-cols-[1.4fr_1fr]">
        <section className="rounded-3xl border border-line bg-white/[0.02] p-6">
          <h2 className="mb-4 font-bold">최근 활동</h2>
          {!ov.data ? <Loading error={ov.error} /> : byDay.length === 0 ? <p className="text-sm text-muted">아직 없어요.</p> : (
            <div className="space-y-5">
              {byDay.map((g) => (
                <div key={g.day}>
                  <div className="mb-2 text-xs font-semibold text-muted">{g.day}</div>
                  <div className="relative space-y-1 before:absolute before:bottom-3 before:left-[19px] before:top-3 before:w-px before:bg-white/10">
                    {g.items.map((a) => {
                      const k = KINDS.find((x) => x.id === catOf.get(a.serverId ?? ""));
                      const bad = BAD.has(a.action);
                      return (
                        <Link key={a.id} href={a.serverId ? `/servers/${a.serverId}` : "/servers"} className="relative flex items-center gap-3 rounded-2xl px-1 py-1.5 transition hover:bg-white/[0.03]">
                          <span className={cx("relative grid h-[38px] w-[38px] shrink-0 place-items-center overflow-hidden rounded-xl border", bad ? "border-bad/60" : "border-line")}>
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            {k ? <img src={`/img/thumb/${k.img}.webp`} alt="" className="h-full w-full object-cover" /> : <i className="h-2 w-2 rounded-full bg-accent" />}
                            {bad && <i className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-[#0b0b12] bg-bad" />}
                          </span>
                          <span className="min-w-0 flex-1 text-sm">
                            <span className="block truncate"><b>{a.server}</b> <span className={bad ? "text-bad" : "text-muted"}>{a.who && !bad ? `${a.who}님이 ` : ""}{ACTION[a.action] ?? a.action}</span>{a.n > 1 && <span className="ml-1.5 rounded-full bg-white/[0.06] px-1.5 text-xs text-muted">×{a.n}</span>}</span>
                          </span>
                          <span className="shrink-0 text-xs text-muted">{g.day === "오늘" ? ago(a.at) : time(a.at)}</span>
                        </Link>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="overflow-hidden rounded-3xl border border-line bg-white/[0.02]">
          <div className="bg-[radial-gradient(80%_140%_at_100%_0%,rgba(139,107,255,.16),transparent)] p-6">
            <div className="flex items-center justify-between"><h2 className="font-bold">결제</h2><Link href="/points" className="text-sm text-accent hover:underline">내역 →</Link></div>
            <div className="mt-4 text-xs font-semibold tracking-widest text-muted">이번 달 쓴 돈</div>
            <div className="mt-1 text-3xl font-extrabold tracking-tight">{krw(thisMonth)}</div>
          </div>
          {(orders.data?.length ?? 0) === 0 ? <p className="px-6 pb-6 text-sm text-muted">아직 없어요.</p> : (
            <div className="divide-y divide-line border-t border-line px-6">
              {orders.data!.slice(0, 4).map((o) => (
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
