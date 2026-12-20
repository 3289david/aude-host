"use client";
import { Loading, useApi } from "@/components/ui";

type M = { id: string; mfa: boolean; lastLogin: string | null; companyDomain: boolean; scim: boolean };

/** 접근 권한 점검: 2단계 인증 없는 사람 · 오래 안 들어온 사람 · 회사 밖 이메일 */
export function AccessReport({ workspaceId }: { workspaceId: string }) {
  const d = useApi<{ members: M[] }>(`/api/workspaces/${workspaceId}/report`);
  if (!d.data) return <Loading error={d.error} />;
  const m = d.data.members, old = Date.now() - 90 * 86400_000;
  const stats: [string, number, boolean][] = [
    ["멤버", m.length, false],
    ["2단계 인증 없음", m.filter((x) => !x.mfa).length, true],
    ["90일 넘게 안 들어옴", m.filter((x) => !x.lastLogin || new Date(x.lastLogin).getTime() < old).length, true],
    ["회사 밖 이메일", m.filter((x) => !x.companyDomain).length, true],
  ];
  return (
    <section className="rounded-3xl border border-line bg-white/[0.02] p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-bold">접근 권한 점검</h2>
        <a href={`/api/workspaces/${workspaceId}/report?format=csv`} className="rounded-full border border-line px-4 py-2 text-sm font-semibold hover:bg-white/5">보고서 받기 (CSV)</a>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {stats.map(([l, n, warn]) => <div key={l} className="rounded-2xl border border-line p-4"><div className="text-xs text-muted">{l}</div><div className={`text-2xl font-extrabold ${warn && n > 0 ? "text-warn" : ""}`}>{n}</div></div>)}
      </div>
    </section>
  );
}
