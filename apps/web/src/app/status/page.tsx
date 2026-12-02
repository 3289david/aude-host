import { db, t, eq, gte, sql } from "@aude/db";
import { tcpPing } from "@aude/core/health";
import { tunnelRelay } from "@aude/core/tunnels";
import { Shell } from "@/components/Shell";

export const dynamic = "force-dynamic";
export const metadata = { title: "서비스 상태", description: "Aude Host 서비스가 잘 돌아가고 있는지 확인하세요." };

type State = "ok" | "warn" | "bad";
const LABEL: Record<State, string> = { ok: "정상", warn: "점검 중", bad: "문제 있음" };
const DOT: Record<State, string> = { ok: "bg-ok", warn: "bg-warn", bad: "bg-bad" };

async function safe<T>(f: () => Promise<T>, d: T) { try { return await f(); } catch { return d; } }

/** Aude Host 전체 상태 (로그인 없이 보는 페이지) */
export default async function StatusPage() {
  const since = new Date(Date.now() - 90 * 86_400_000);
  const [nodes, gateways, days, relayOk] = await Promise.all([
    safe(() => db.select({ name: t.nodes.name, location: t.nodes.location, maintenance: t.nodes.maintenance }).from(t.nodes), []),
    safe(() => db.select({ enabled: t.shieldGateways.enabled, lastSeenAt: t.shieldGateways.lastSeenAt }).from(t.shieldGateways).where(eq(t.shieldGateways.enabled, true)), []),
    safe(() => db.select({
      day: sql<string>`to_char(date_trunc('day', ${t.uptimeChecks.createdAt}), 'YYYY-MM-DD')`,
      ok: sql<number>`count(*) filter (where ${t.uptimeChecks.ok})::int`,
      all: sql<number>`count(*)::int`,
    }).from(t.uptimeChecks).where(gte(t.uptimeChecks.createdAt, since)).groupBy(sql`1`).orderBy(sql`1`), []),
    safe(async () => { const r = tunnelRelay(); const i = r.lastIndexOf(":"); await tcpPing(r.slice(0, i), Number(r.slice(i + 1)), 2000); return true; }, false),
  ]);

  // 지역별 (같은 지역 노드를 묶는다)
  const regions = new Map<string, State>();
  for (const n of nodes) {
    const s: State = n.maintenance ? "warn" : "ok";
    const prev = regions.get(n.location);
    regions.set(n.location, prev === "warn" || s === "warn" ? "warn" : "ok");
  }
  const fresh = (d: Date | null) => !!d && Date.now() - d.getTime() < 3 * 60_000;
  const shield: State = gateways.length === 0 || gateways.some((g) => fresh(g.lastSeenAt)) ? "ok" : "bad";

  const rows: { name: string; state: State }[] = [
    { name: "웹사이트 · 대시보드", state: "ok" },
    { name: "결제", state: "ok" },
    ...[...regions].map(([loc, s]) => ({ name: `게임 서버 · ${loc}`, state: s })),
    { name: "Aude Shield", state: shield },
    { name: "Aude Link", state: relayOk ? "ok" : "bad" },
  ];
  const worst: State = rows.some((r) => r.state === "bad") ? "bad" : rows.some((r) => r.state === "warn") ? "warn" : "ok";

  // 최근 90일 막대 (기록 없는 날은 회색)
  const byDay = new Map(days.map((d) => [d.day, d.all ? d.ok / d.all : 1]));
  const bars = Array.from({ length: 90 }, (_, i) => {
    const d = new Date(Date.now() - (89 - i) * 86_400_000).toISOString().slice(0, 10);
    return { d, r: byDay.get(d) };
  });
  const known = bars.filter((b) => b.r !== undefined);
  const avg = known.length ? known.reduce((a, b) => a + (b.r ?? 0), 0) / known.length : null;

  return (
    <Shell bare dark stars>
      <div className="mx-auto max-w-3xl px-5 py-16">
        <h1 className="fp-h font-extrabold tracking-tight">서비스 상태</h1>

        <div className={`mt-10 flex items-center gap-4 rounded-3xl border p-6 ${worst === "ok" ? "border-ok/40 bg-ok/[0.06]" : worst === "warn" ? "border-warn/40 bg-warn/[0.06]" : "border-bad/40 bg-bad/[0.06]"}`}>
          <i className={`h-3.5 w-3.5 rounded-full ${DOT[worst]}`} />
          <span className="text-xl font-bold">{worst === "ok" ? "모두 정상이에요" : worst === "warn" ? "일부 점검 중이에요" : "일부 서비스에 문제가 있어요"}</span>
        </div>

        <div className="mt-6 divide-y divide-line rounded-3xl border border-line bg-white/[0.02]">
          {rows.map((r) => (
            <div key={r.name} className="flex items-center gap-3 px-6 py-4">
              <span className="min-w-0 flex-1 font-semibold">{r.name}</span>
              <span className={`text-sm ${r.state === "ok" ? "text-ok" : r.state === "warn" ? "text-warn" : "text-bad"}`}>{LABEL[r.state]}</span>
              <i className={`h-2.5 w-2.5 rounded-full ${DOT[r.state]}`} />
            </div>
          ))}
        </div>

        <div className="mt-6 rounded-3xl border border-line bg-white/[0.02] p-6">
          <div className="flex items-baseline justify-between text-sm"><span className="font-semibold">최근 90일 서버 가동률</span><b>{avg === null ? "기록 모으는 중" : `${(avg * 100).toFixed(2)}%`}</b></div>
          <div className="mt-4 flex h-9 gap-[2px]">
            {bars.map((b) => <div key={b.d} title={b.r === undefined ? `${b.d} 기록 없음` : `${b.d} ${(b.r * 100).toFixed(1)}%`} className={`flex-1 rounded-sm ${b.r === undefined ? "bg-white/10" : b.r >= 0.99 ? "bg-ok" : b.r >= 0.9 ? "bg-warn" : "bg-bad"}`} />)}
          </div>
          <div className="mt-2 flex justify-between text-xs text-muted"><span>90일 전</span><span>오늘</span></div>
        </div>
      </div>
    </Shell>
  );
}
