"use client";
import Link from "next/link";
import { Loading, useApi, cx } from "@/components/ui";

type Item = { id: string; name: string; category: string; mode: string; label: string; underAttack: boolean; protected: boolean; blocked24h: number; gateway: string | null };
type D = { items: Item[]; emergency: boolean; totals: { services: number; protected: number; blocked24h: number; gatewaysOnline: number; gateways: number } };

export const MODE: Record<string, { name: string; tone: string }> = {
  CLOUDFLARE: { name: "Cloudflare", tone: "bg-[#f38020]/15 text-[#ffb36b]" },
  GATEWAY: { name: "Gateway", tone: "bg-accent/15 text-accent" },
  AGENT: { name: "Agent", tone: "bg-ok/15 text-ok" },
  PRIVATE: { name: "비공개", tone: "bg-white/10 text-white/70" },
};
const IMG: Record<string, string> = { MINECRAFT: "minecraft", DISCORD_BOT: "discord-bot", TELEGRAM_BOT: "telegram-bot", DATABASE: "database", APP: "apps", GAME: "games", GENERAL: "vps", LAVALINK: "lavalink", VOICE: "teamspeak" };

function Tile({ label, value, sub, tone }: { label: string; value: React.ReactNode; sub?: string; tone?: "ok" | "warn" | "bad" }) {
  return (
    <div className="rounded-3xl border border-line bg-white/[0.02] p-5">
      <div className="text-sm text-muted">{label}</div>
      <div className={cx("mt-1 text-3xl font-extrabold tracking-tight", tone === "ok" && "text-ok", tone === "warn" && "text-warn", tone === "bad" && "text-bad")}>{value}</div>
      {sub && <div className="mt-1 text-xs text-muted">{sub}</div>}
    </div>
  );
}

/** 고객용: 웹 · 게임 · 봇 · VPS 보호를 한 화면에서 */
export function ShieldOverview() {
  const d = useApi<D>("/api/shield");
  if (!d.data) return <Loading error={d.error} />;
  const { items, totals } = d.data;
  const all = totals.services > 0 && totals.protected === totals.services;
  return (
    <div className="space-y-6">
      {d.data.emergency && <div className="rounded-2xl border border-bad/40 bg-bad/10 px-5 py-3 text-sm text-bad">⚠️ 지금 공격에 대비해 모든 서비스를 더 엄격하게 지키고 있어요.</div>}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Tile label="보호 중인 서비스" value={`${totals.protected}/${totals.services}`} tone={all ? "ok" : totals.services ? "warn" : undefined} />
        <Tile label="최근 24시간 막은 것" value={totals.blocked24h.toLocaleString()} sub="차단 · 속도 제한 · 자동 차단" />
        <Tile label="게이트웨이" value={`${totals.gatewaysOnline}/${totals.gateways}`} sub="온라인" tone={totals.gateways && totals.gatewaysOnline === totals.gateways ? "ok" : "warn"} />
        <Tile label="보안 상태" value={d.data.emergency ? "방어 중" : all ? "정상" : totals.services ? "확인 필요" : "-"} tone={d.data.emergency ? "bad" : all ? "ok" : "warn"} />
      </div>

      <section>
        <h2 className="mb-3 text-sm font-semibold tracking-widest text-muted">서비스별 보호</h2>
        {items.length === 0 ? <div className="rounded-3xl border border-dashed border-white/15 p-10 text-center text-sm text-muted">아직 서비스가 없어요.</div> : (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {items.map((x) => (
              <Link key={x.id} href={`/servers/${x.id}?tab=shield`} className="group flex items-center gap-4 rounded-3xl border border-line bg-white/[0.02] p-4 transition hover:-translate-y-0.5 hover:border-accent/50">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/img/thumb/${IMG[x.category] ?? "sites"}.webp`} alt="" className="h-14 w-16 shrink-0 rounded-2xl object-cover" />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2"><b className="truncate">{x.name}</b><span className={cx("shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold", MODE[x.mode]?.tone)}>{MODE[x.mode]?.name ?? x.mode}</span></span>
                  <span className="block truncate text-xs text-muted">{x.label}{x.gateway ? ` · ${x.gateway}` : ""}</span>
                  <span className="mt-1 flex items-center gap-2 text-xs">
                    <i className={cx("h-2 w-2 rounded-full", x.protected ? "bg-ok" : "bg-warn")} />{x.protected ? "보호 중" : "게이트웨이 확인 중"}
                    {x.underAttack && <span className="text-bad">· 공격 모드</span>}
                    <span className="ml-auto text-muted">24시간 {x.blocked24h.toLocaleString()} 차단</span>
                  </span>
                </span>
              </Link>
            ))}
          </div>
        )}
      </section>

      <section className="grid gap-3 md:grid-cols-4">
        {[
          ["🌐", "웹 · API", "Cloudflare 프록시 · Tunnel 로 원본 IP 를 숨기고, 사이트마다 IP · 나라 · 요청 수 규칙"],
          ["🎮", "게임 · TCP/UDP", "게이트웨이에서 새 연결 · 동시 연결 · UDP 폭주를 막고, 넘으면 자동 차단"],
          ["🤖", "봇", "들어오는 연결 없이 프로세스와 트래픽을 지켜봐요"],
          ["🗄️", "DB", "공개하지 않고 허용한 IP 만 들어올 수 있어요"],
        ].map(([i, t, x]) => (
          <div key={t} className="rounded-3xl border border-line bg-white/[0.02] p-5"><div className="text-2xl">{i}</div><div className="mt-2 font-bold">{t}</div><p className="mt-1 text-xs leading-relaxed text-muted">{x}</p></div>
        ))}
      </section>
    </div>
  );
}
