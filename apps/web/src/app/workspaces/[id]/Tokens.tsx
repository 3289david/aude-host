"use client";
import { useState } from "react";
import { api, dt } from "@/lib/api";
import { Button, Input, Field, Loading, Select, Copy, useApi, useAction, Badge, ask, cx } from "@/components/ui";

type T = { id: string; name: string; prefix: string; scopes: string[]; lastUsedAt: string | null; expiresAt: string | null; createdAt: string; createdBy: string | null };
const SCOPE: Record<string, string> = { "servers:read": "서버 보기", "servers:power": "전원 켜기 · 끄기", "servers:console": "콘솔 · 로그", "servers:backup": "백업", "domains:read": "도메인 보기", "domains:write": "DNS 바꾸기", "servers:deploy": "배포", "usage:read": "사용량 보기" };
const DAYS: [string, string][] = [["30", "30일"], ["90", "90일"], ["180", "180일"], ["365", "1년"]];

/** 회사 API 토큰: 사람이 아니라 회사로 움직인다. 만든 직원이 나가도 그대로 */
export function Tokens({ workspaceId }: { workspaceId: string }) {
  const url = `/api/workspaces/${workspaceId}/tokens`;
  const d = useApi<{ tokens: T[]; scopes: string[] }>(url);
  const { busy, run } = useAction();
  const [f, setF] = useState({ name: "", days: "90", scopes: ["servers:read"] as string[] }), [token, setToken] = useState("");
  if (!d.data) return <Loading error={d.error} />;
  const toggle = (s: string) => setF({ ...f, scopes: f.scopes.includes(s) ? f.scopes.filter((x) => x !== s) : [...f.scopes, s] });
  return (
    <>
      <section className="rounded-3xl border border-line bg-white/[0.02] p-6">
        <h2 className="text-lg font-bold">회사 API 토큰</h2>
        <p className="mt-1 text-sm text-muted">CI · 사내 도구에서 이 워크스페이스 서버를 다룰 때 써요. 만든 사람이 나가도 계속 동작하고, IP 허용 목록도 똑같이 적용돼요.</p>
        <form className="mt-5 space-y-3" onSubmit={(e) => { e.preventDefault(); void run("new", async () => { const r = await api<{ token: string }>(url, { body: { name: f.name, scopes: f.scopes, days: Number(f.days) } }); setToken(r.token); setF({ ...f, name: "" }); await d.reload(); }, "토큰을 만들었어요."); }}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="이름"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="GitHub Actions 배포" maxLength={50} /></Field>
            <Field label="만료"><Select aria-label="만료" value={f.days} onChange={(e) => setF({ ...f, days: e.target.value })}>{DAYS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select></Field>
          </div>
          <div className="flex flex-wrap gap-2">{d.data.scopes.map((s) => <button type="button" key={s} onClick={() => toggle(s)} className={cx("rounded-full border px-3 py-1.5 text-xs font-semibold transition", f.scopes.includes(s) ? "border-accent bg-accent/20 text-white" : "border-line text-muted hover:text-white")}>{SCOPE[s] ?? s}</button>)}</div>
          <Button loading={busy === "new"} disabled={!f.name.trim() || !f.scopes.length}>만들기</Button>
        </form>
        {token && <div className="pop-in mt-4 rounded-2xl border border-accent/40 bg-accent/10 p-4 text-sm"><b>토큰</b>이에요. 지금 한 번만 보여요.<div className="mt-2 flex items-center gap-2 font-mono text-xs"><span className="min-w-0 flex-1 break-all">{token}</span><Copy text={token} /></div></div>}
      </section>
      {d.data.tokens.length > 0 && (
        <section className="rounded-3xl border border-line bg-white/[0.02] p-6">
          <ul className="divide-y divide-line text-sm">
            {d.data.tokens.map((x) => {
              const expired = !!x.expiresAt && new Date(x.expiresAt) < new Date();
              return (
                <li key={x.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 font-semibold">{x.name}{expired && <Badge tone="bad">만료됨</Badge>}</div>
                    <div className="text-xs text-muted"><code>{x.prefix}…</code> · {x.scopes.map((s) => SCOPE[s] ?? s).join(", ")} · {x.createdBy ?? "알 수 없음"} · {x.expiresAt ? `${dt(x.expiresAt)}까지` : "만료 없음"} · 마지막 사용 {x.lastUsedAt ? dt(x.lastUsedAt) : "없음"}</div>
                  </div>
                  <button className="text-xs text-muted hover:text-bad" onClick={() => void (async () => { if (!(await ask.confirm(`"${x.name}" 토큰을 지울까요? 이 토큰을 쓰는 곳은 바로 멈춰요.`))) return; await run(x.id, async () => { await api(url, { method: "DELETE", body: { tokenId: x.id } }); await d.reload(); }, "토큰을 지웠어요."); })()}>지우기</button>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </>
  );
}
