"use client";
import { useState } from "react";
import { dt, krw } from "@/lib/api";
import { Loading, useApi, StatusBadge, STATUS_KO, cx } from "@/components/ui";
import { ko } from "./ko";

type Stat = {
  /** 맡은 영역 */ can: { billing: boolean; users: boolean };
  users: number; newUsers30d: number;
  serversByStatus: { status: string; n: number }[]; activeByCategory: { category: string; n: number }[];
  revenue30d: number; revenuePrev30d: number; revenue24h: number;
  daily: { day: string; krw: number; orders: number }[]; signups: { day: string; n: number }[];
  recentOrders: { id: string; type: string; status: string; amountKrw: number; createdAt: string; email: string }[];
  recentUsers: { id: string; email: string; name: string; createdAt: string }[];
  queues: Record<string, number>;
};

const QUEUE: Record<string, [string, string]> = { pendingOrders: ["결제 대기", "orders"], cryptoReview: ["코인 검수", "crypto"], preorders: ["선주문", "preorders"], grants: ["지급 승인", "grants"], openTickets: ["답변 대기 문의", "tickets"], storage: ["저장공간 신청", "storage"], taxDocs: ["세금 증빙 발행", "taxDocs"], reviews: ["후기 확인", "reviews"] };

/** 최근 30일 날짜 (서울 기준), 빈 날은 0 으로 채운다 */
function last30() {
  return Array.from({ length: 30 }, (_, i) => new Date(Date.now() + 9 * 3600_000 - (29 - i) * 86400_000).toISOString().slice(0, 10));
}
const short = (day: string) => `${Number(day.slice(5, 7))}/${Number(day.slice(8))}`;
const won = (n: number) => (n >= 10000 ? `${Math.round(n / 1000) / 10}만` : n.toLocaleString());

function Tile({ label, value, sub, tone }: { label: string; value: string; sub?: React.ReactNode; tone?: "warn" }) {
  return (
    <div className={cx("rounded-2xl border bg-white/[0.02] px-5 py-4", tone === "warn" ? "border-warn/40" : "border-line")}>
      <div className="text-sm text-muted">{label}</div>
      <div className="mt-1 text-2xl font-extrabold tracking-tight">{value}</div>
      {sub && <div className="mt-1 text-xs text-muted">{sub}</div>}
    </div>
  );
}

/** 하루 단위 막대 (한 계열) + 마우스를 올리면 그날 값 */
function Bars({ days, values, fmt, detail, height = 150 }: { days: string[]; values: number[]; fmt: (n: number) => string; detail?: (i: number) => string; height?: number }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(...values, 1);
  const h = hover ?? values.length - 1;
  return (
    <div>
      <div className="mb-3 flex items-baseline gap-2 text-sm">
        <b className="text-white">{fmt(values[h] ?? 0)}</b>
        <span className="text-muted">{short(days[h]!)}{detail ? ` · ${detail(h)}` : ""}{hover === null ? " (오늘)" : ""}</span>
      </div>
      <div className="relative" style={{ height }} onMouseLeave={() => setHover(null)}>
        <div className="absolute inset-x-0 top-0 border-t border-dashed border-white/10" />
        <span className="absolute -top-2.5 right-0 bg-[#0b0b12] pl-1 text-[10px] text-muted">{fmt(max)}</span>
        <div className="absolute inset-0 flex items-end gap-[2px]">
          {values.map((v, i) => (
            <div key={days[i]} onMouseEnter={() => setHover(i)} className="flex h-full flex-1 items-end">
              <div className={cx("w-full rounded-t-[4px] transition-colors", v === 0 ? "bg-white/[0.06]" : hover === i ? "bg-[#b4a0ff]" : "bg-accent")} style={{ height: v === 0 ? 2 : `${Math.max(3, (v / max) * 100)}%` }} />
            </div>
          ))}
        </div>
      </div>
      <div className="mt-2 flex justify-between text-[11px] text-muted"><span>{short(days[0]!)}</span><span>{short(days[days.length - 1]!)}</span></div>
    </div>
  );
}

/** 가로 막대 목록 (종류별 · 상태별 개수) */
function Breakdown({ rows }: { rows: { label: React.ReactNode; n: number }[] }) {
  const max = Math.max(...rows.map((r) => r.n), 1);
  if (rows.length === 0) return <p className="text-sm text-muted">아직 없어요.</p>;
  return (
    <div className="space-y-2.5">
      {rows.sort((a, b) => b.n - a.n).map((r, i) => (
        <div key={i} className="grid grid-cols-[110px_1fr_36px] items-center gap-3 text-sm">
          <span className="truncate">{r.label}</span>
          <div className="h-2 rounded-full bg-white/[0.05]"><div className="h-2 rounded-full bg-accent" style={{ width: `${(r.n / max) * 100}%` }} /></div>
          <span className="text-right font-semibold">{r.n}</span>
        </div>
      ))}
    </div>
  );
}

function Panel({ title, right, children }: { title: string; right?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="rounded-3xl border border-line bg-white/[0.02] p-6">
      <div className="mb-4 flex items-center justify-between gap-3"><h2 className="font-bold">{title}</h2>{right}</div>
      {children}
    </section>
  );
}

export function AdminDashboard({ go }: { go: (id: string) => void }) {
  const d = useApi<Stat>("/api/admin/stats");
  if (!d.data) return <Loading error={d.error} />;
  const s = d.data;
  const days = last30();
  const rev = new Map(s.daily.map((x) => [x.day, x]));
  const sign = new Map(s.signups.map((x) => [x.day, x.n]));
  const revVals = days.map((x) => rev.get(x)?.krw ?? 0);
  const active = s.serversByStatus.find((x) => x.status === "ACTIVE")?.n ?? 0;
  const allServers = s.serversByStatus.filter((x) => x.status !== "DELETED").reduce((a, x) => a + x.n, 0);
  const change = s.revenuePrev30d ? Math.round(((s.revenue30d - s.revenuePrev30d) / s.revenuePrev30d) * 100) : null;
  const todo = Object.entries(s.queues).filter(([, n]) => n > 0);

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {s.can.billing && <><Tile label="오늘 매출" value={krw(s.revenue24h)} sub="최근 24시간" />
        <Tile label="30일 매출" value={krw(s.revenue30d)} sub={change === null ? "지난 30일 기록 없음" : <span className={change >= 0 ? "text-ok" : "text-bad"}>{change >= 0 ? "▲" : "▼"} {Math.abs(change)}% <span className="text-muted">지난 30일 대비</span></span>} />
        </>}
        <Tile label="회원" value={s.users.toLocaleString()} sub={`30일 동안 +${s.newUsers30d}`} />
        <Tile label="켜진 서버" value={`${active}`} sub={`전체 ${allServers}대`} />
      </div>

      {todo.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {todo.map(([k, n]) => (
            <button key={k} onClick={() => QUEUE[k] && go(QUEUE[k]![1])} className="flex items-center gap-2 rounded-full border border-warn/40 bg-warn/10 px-4 py-2 text-sm text-white transition hover:border-warn">
              {QUEUE[k]?.[0] ?? k}<b className="text-warn">{n}</b><span className="text-muted">→</span>
            </button>
          ))}
        </div>
      ) : <div className="w-fit rounded-full border border-ok/30 bg-ok/10 px-4 py-2 text-sm text-ok">✓ 처리할 일이 없어요</div>}

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[1.6fr_1fr]">
        {s.can.billing && <Panel title="매출 · 30일">
          <Bars days={days} values={revVals} fmt={(n) => `${won(n)}원`} detail={(i) => `주문 ${rev.get(days[i]!)?.orders ?? 0}건`} />
        </Panel>}
        <Panel title="가입 · 30일">
          <Bars days={days} values={days.map((x) => sign.get(x) ?? 0)} fmt={(n) => `${n}명`} />
        </Panel>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        {s.can.billing && <Panel title="최근 주문" right={<button onClick={() => go("orders")} className="text-sm text-accent hover:underline">전체 →</button>}>
          {s.recentOrders.length === 0 ? <p className="text-sm text-muted">아직 없어요.</p> : (
            <div className="divide-y divide-line">
              {s.recentOrders.map((o) => (
                <div key={o.id} className="flex items-center gap-3 py-2.5 text-sm">
                  <div className="min-w-0 flex-1"><div className="truncate">{ko(o.type)} <span className="text-muted">· {o.email}</span></div><div className="text-xs text-muted">{dt(o.createdAt)}</div></div>
                  <b className="whitespace-nowrap">{krw(o.amountKrw)}</b>
                  <StatusBadge s={o.status} />
                </div>
              ))}
            </div>
          )}
        </Panel>}
        {s.can.users && <Panel title="최근 가입" right={<button onClick={() => go("users")} className="text-sm text-accent hover:underline">전체 →</button>}>
          <div className="divide-y divide-line">
            {s.recentUsers.map((u) => (
              <div key={u.id} className="flex items-center gap-3 py-2.5 text-sm">
                <div className="min-w-0 flex-1"><div className="truncate font-semibold">{u.name}</div><div className="truncate text-xs text-muted">{u.email}</div></div>
                <span className="whitespace-nowrap text-xs text-muted">{dt(u.createdAt)}</span>
              </div>
            ))}
          </div>
        </Panel>}
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Panel title="종류별 켜진 서버"><Breakdown rows={s.activeByCategory.map((x) => ({ label: ko(x.category), n: x.n }))} /></Panel>
        <Panel title="서버 상태"><Breakdown rows={s.serversByStatus.filter((x) => x.status !== "DELETED").map((x) => ({ label: STATUS_KO[x.status] ?? x.status, n: x.n }))} /></Panel>
      </div>
    </div>
  );
}
