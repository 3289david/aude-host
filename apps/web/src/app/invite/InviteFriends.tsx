"use client";
import { Loading, useApi, Badge, cx } from "@/components/ui";
import { ShareButtons } from "@/components/ShareButtons";
import { dt } from "@/lib/api";

type Data = {
  code: string; link: string; invitedBy: boolean; config: { percent: number; days: number; monthlyCap: number };
  friends: { name: string; status: string; createdAt: string }[];
  coupons: { code: string; percentOff: number | null; expiresAt: string | null; used: boolean }[];
};

const ST: Record<string, [string, "ok" | "warn" | "muted"]> = { JOINED: ["가입함 · 서버 만들기 전", "warn"], REWARDED: ["쿠폰 받음", "ok"], CAPPED: ["이번 달 한도라 쿠폰 없음", "muted"] };

export function InviteFriends() {
  const q = useApi<Data>("/api/me/referrals");
  if (!q.data) return <Loading error={q.error} />;
  const d = q.data;
  const link = d.link;
  const p = d.config.percent;
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <section className="relative overflow-hidden rounded-3xl border border-accent/30 bg-[radial-gradient(120%_90%_at_0%_0%,rgba(139,92,246,.25),transparent)] p-7 md:p-9">
        <div className="text-sm font-bold text-accent">친구 초대</div>
        <h1 className="mt-2 text-3xl font-extrabold leading-tight md:text-4xl">친구가 서버를 만들면<br />둘 다 <span className="text-[#a3e68c]">{p}% 할인 쿠폰</span></h1>
        <p className="mt-3 text-muted">친구가 이 링크로 가입하고 휴대폰 인증 후 첫 서버를 만들면, 나와 친구에게 유료 서버 {p}% 할인 쿠폰을 하나씩 드려요. 쿠폰은 {d.config.days}일 동안 쓸 수 있어요.</p>
        <div className="mt-6 flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-black/30 p-2 pl-4">
          <code className="min-w-0 flex-1 truncate text-[15px]">{link}</code>
        </div>
        <ShareButtons url={link} text={`마크 서버 무료로 열 수 있는 곳이에요. 이 링크로 가입하면 ${p}% 할인 쿠폰도 받아요.`} className="mt-3" big />
      </section>

      <section className="grid gap-3 sm:grid-cols-3">
        {[["1", "링크 보내기", "디스코드 · 카톡으로 링크를 보내요"], ["2", "친구가 가입 · 인증", "친구가 가입하고 휴대폰 인증을 해요"], ["3", "첫 서버를 만들면", `둘 다 ${p}% 쿠폰이 들어와요`]].map(([n, a, b]) => (
          <div key={n} className="rounded-2xl border border-line bg-white/[0.02] p-5">
            <div className="grid h-8 w-8 place-items-center rounded-full bg-accent/20 text-sm font-bold text-accent">{n}</div>
            <div className="mt-3 font-bold">{a}</div><div className="mt-1 text-sm text-muted">{b}</div>
          </div>
        ))}
      </section>

      <section className="rounded-3xl border border-line bg-white/[0.02] p-6">
        <h2 className="text-lg font-bold">내 쿠폰</h2>
        {d.coupons.length === 0 ? <p className="mt-2 text-sm text-muted">아직 받은 쿠폰이 없어요.</p> : (
          <ul className="mt-3 space-y-2">
            {d.coupons.map((c) => (
              <li key={c.code} className={cx("flex flex-wrap items-center gap-3 rounded-2xl border border-line px-4 py-3", c.used && "opacity-50")}>
                <code className="font-bold">{c.code}</code><span className="text-sm text-[#a3e68c]">{c.percentOff}% 할인</span>
                <span className="ml-auto text-xs text-muted">{c.used ? "사용함" : c.expiresAt ? `${dt(c.expiresAt)}까지` : ""}</span>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-xs text-muted">결제할 때 쿠폰 칸에 넣으면 돼요. 새 서버 · 연장 · 업그레이드에 쓸 수 있어요.</p>
      </section>

      <section className="rounded-3xl border border-line bg-white/[0.02] p-6">
        <h2 className="text-lg font-bold">초대한 친구 <span className="text-muted">{d.friends.length}</span></h2>
        {d.friends.length === 0 ? <p className="mt-2 text-sm text-muted">아직 없어요. 링크를 보내 보세요.</p> : (
          <ul className="mt-3 divide-y divide-line">
            {d.friends.map((f, i) => (
              <li key={i} className="flex items-center gap-3 py-2.5 text-sm"><b>{f.name}</b><Badge tone={ST[f.status]?.[1] ?? "muted"}>{ST[f.status]?.[0] ?? f.status}</Badge><span className="ml-auto text-xs text-muted">{dt(f.createdAt)}</span></li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-xs text-muted">한 사람이 계정을 여러 개 만드는 걸 막으려고 휴대폰 인증을 한 친구만 인정돼요. 내 쿠폰은 한 달에 {d.config.monthlyCap}장까지 받을 수 있어요.</p>
      </section>
    </div>
  );
}
