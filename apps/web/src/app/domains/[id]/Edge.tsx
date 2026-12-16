"use client";
import { useState } from "react";
import { api, dt } from "@/lib/api";
import { Badge, Button, Copy, Input, Select, Toggle, useApi, useAction, ask } from "@/components/ui";

export type RuleSet = { cache?: { path: string; ttl: number }[]; headers?: { name: string; value: string }[]; secure?: boolean; rewrites?: { from: string; to: string }[] };
function Box({ title, sub, actions, children }: { title: string; sub?: string; actions?: React.ReactNode; children?: React.ReactNode }) {
  return <section className="rounded-3xl border border-line bg-white/[0.02] p-6"><div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-lg font-bold">{title}</h2>{sub && <p className="mt-1 text-sm text-muted">{sub}</p>}</div>{actions}</div>{children && <div className="mt-5">{children}</div>}</section>;
}
const post = (id: string, b: Record<string, unknown>) => api<never>(`/api/zones/${id}/edge`, { body: b });
const TTL: [number, string][] = [[0, "캐시하지 않기"], [7200, "2시간"], [86_400, "하루"], [604_800, "7일"], [2_592_000, "30일"], [31_536_000, "1년"]];

/** 여러 줄을 넣고 빼는 규칙 칸 */
function Rows<T>({ list, set, blank, max, children, save, busy }: { list: T[]; set: (l: T[]) => void; blank: T; max: number; children: (x: T, edit: (p: Partial<T>) => void) => React.ReactNode; save: () => void; busy: boolean }) {
  return (
    <>
      <div className="space-y-2">{list.map((x, i) => <div key={i} className="flex flex-wrap items-center gap-2 sm:flex-nowrap">{children(x, (p) => set(list.map((y, j) => (j === i ? { ...y, ...p } : y))))}<button className="shrink-0 px-2 text-sm text-muted hover:text-bad" onClick={() => set(list.filter((_, j) => j !== i))}>빼기</button></div>)}</div>
      <div className="mt-3 flex gap-2">{list.length < max && <Button variant="ghost" onClick={() => set([...list, blank])}>추가</Button>}<Button loading={busy} onClick={save}>적용</Button></div>
    </>
  );
}
export function Rules({ id, now, reload }: { id: string; now?: RuleSet; reload: () => Promise<unknown> }) {
  const { busy, run } = useAction(), [cache, setCache] = useState(now?.cache ?? []), [heads, setHeads] = useState(now?.headers ?? []), [rw, setRw] = useState(now?.rewrites ?? []);
  const save = (k: string, b: Record<string, unknown>) => void run(k, async () => { await post(id, { do: "rules", ...b }); await reload(); }, "적용했어요.");
  return (
    <>
      <Box title="캐시" sub="파일을 방문자 가까이에 저장해서 빨리 보여 줘요. *는 아무 글자나 뜻해요.">
        <Rows list={cache} set={setCache} blank={{ path: "/images/*", ttl: 86_400 }} max={10} busy={busy === "cache"} save={() => save("cache", { cache })}>{(x, edit) => <><Input aria-label="경로" value={x.path} onChange={(e) => edit({ path: e.target.value })} placeholder="/images/*" /><Select aria-label="저장 기간" className="!w-44 shrink-0" value={x.ttl} onChange={(e) => edit({ ttl: Number(e.target.value) })}>{TTL.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select></>}</Rows>
      </Box>
      <Box title="주소 바꿔 열기" sub="방문자에게 보이는 주소는 그대로 두고 다른 경로를 열어요.">
        <Rows list={rw} set={setRw} blank={{ from: "/", to: "/" }} max={10} busy={busy === "rw"} save={() => save("rw", { rewrites: rw })}>{(x, edit) => <><Input aria-label="들어온 경로" value={x.from} onChange={(e) => edit({ from: e.target.value })} placeholder="/shop" /><span className="text-muted">→</span><Input aria-label="열 경로" value={x.to} onChange={(e) => edit({ to: e.target.value })} placeholder="/pages/shop.html" /></>}</Rows>
      </Box>
      <Box title="응답 헤더" actions={<Toggle checked={!!now?.secure} onChange={(v) => save("secure", { secure: v })} label="보안 헤더" />}>
        <Rows list={heads} set={setHeads} blank={{ name: "", value: "" }} max={20} busy={busy === "heads"} save={() => save("heads", { headers: heads })}>{(x, edit) => <><Input aria-label="이름" value={x.name} onChange={(e) => edit({ name: e.target.value })} placeholder="X-Robots-Tag" /><Input aria-label="값" value={x.value} onChange={(e) => edit({ value: e.target.value })} placeholder="noindex" /></>}</Rows>
      </Box>
    </>
  );
}

/** 집 인터넷처럼 IP 가 바뀌는 곳을 내 주소에 이어 둔다 */
export function Ddns({ id, name }: { id: string; name: string }) {
  const d = useApi<{ ddns: { id: string; hostname: string; lastIp: string | null; lastAt: string | null }[]; url: string }>(`/api/zones/${id}/edge`), { busy, run } = useAction(), [sub, setSub] = useState(""), [made, setMade] = useState<{ key: string; hostname: string } | null>(null);
  if (!d.data) return null; const url = made && `${d.data.url}?key=${made.key}`, line = (l: string, v: string) => <div><div className="mb-1 text-xs text-muted">{l}</div><div className="flex items-center gap-3 rounded-xl bg-black/40 px-4 py-3 font-mono text-xs"><span className="min-w-0 flex-1 break-all">{v}</span><Copy text={v} /></div></div>;
  return (
    <Box title="집 IP 자동 연결 (DDNS)" sub="인터넷 IP가 바뀌어도 주소가 따라가요.">
      <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); void run("mk", async () => { setMade(await api<{ key: string; hostname: string }>(`/api/zones/${id}/edge`, { body: { do: "ddns", name: sub } })); setSub(""); await d.reload(); }); }}><Input aria-label="이름" className="!w-40" value={sub} onChange={(e) => setSub(e.target.value)} placeholder="home" maxLength={60} /><span className="font-mono text-sm text-muted">.{name}</span><Button type="submit" loading={busy === "mk"} disabled={!sub.trim()}>만들기</Button></form>
      {made && url && <div className="pop-in mt-4 space-y-3 rounded-2xl border border-accent/40 bg-accent/10 p-5"><b>{made.hostname} 업데이트 주소예요. 지금 한 번만 보여요.</b>{line("주소", url)}{line("리눅스 (crontab -e)", `*/5 * * * * curl -fsS "${url}" >/dev/null`)}{line("윈도우 (PowerShell, 관리자)", `schtasks /create /tn AudestDDNS /sc minute /mo 5 /ru SYSTEM /tr "curl.exe -fsS ${url}"`)}</div>}
      {d.data.ddns.length > 0 && <ul className="mt-4 divide-y divide-line text-sm">{d.data.ddns.map((x) => <li key={x.id} className="flex flex-wrap items-center gap-3 py-3"><span className="font-mono">{x.hostname}</span><span className="font-mono text-muted">{x.lastIp ?? "아직 연결 안 됨"}</span><span className="ml-auto text-xs text-muted">{x.lastAt && dt(x.lastAt)}</span><button className="text-xs text-muted hover:text-bad" onClick={() => void (async () => { if (await ask.confirm(`${x.hostname} 자동 연결을 지울까요? DNS 레코드는 그대로 남아요.`)) await run("rm", async () => { await post(id, { do: "dropDdns", ddns: x.id }); await d.reload(); }, "지웠어요."); })()}>지우기</button></li>)}</ul>}
    </Box>
  );
}

/** 원래 서버가 멈추면 예비 서버로 */
export function Failover({ id, now, reload }: { id: string; now?: { primary: string; backup: string; active: boolean }; reload: () => Promise<unknown> }) {
  const { busy, run } = useAction(), [ip, setIp] = useState(now?.backup ?? ""), save = (on: boolean) => void run("fo", async () => { await post(id, { do: "failover", on, backup: ip }); await reload(); }, on ? "켰어요." : "껐어요.");
  return (
    <Box title="예비 서버" sub="서버가 멈추면 다른 서버로 자동으로 넘겨요." actions={now && <Badge tone={now.active ? "warn" : "ok"}>{now.active ? "예비 서버 사용 중" : "대기 중"}</Badge>}>
      {now ? <div className="flex flex-wrap items-center gap-4 font-mono text-sm"><span className={now.active ? "text-muted" : "font-bold"}>{now.primary}</span><span className="text-muted">→</span><span className={now.active ? "font-bold" : "text-muted"}>{now.backup}</span><Button variant="ghost" className="ml-auto font-sans" loading={busy === "fo"} onClick={() => save(false)}>끄기</Button></div>
        : <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); save(true); }}><Input aria-label="예비 서버 IP" className="!w-56" value={ip} onChange={(e) => setIp(e.target.value)} placeholder="예비 서버 IP" maxLength={60} /><Button type="submit" loading={busy === "fo"} disabled={!ip.trim()}>켜기</Button></form>}
    </Box>
  );
}

const ACT: Record<string, string> = { block: "막음", managed_challenge: "확인 요청", jschallenge: "확인 요청", challenge: "확인 요청", managed_challenge_bypassed: "통과", jschallenge_solved: "통과", challenge_solved: "통과", skip: "허용", log: "기록", link_maze_injected: "봇 유인" };
/** 최근 하루 동안 막은 요청 */
export function BlockLog({ id, blocked, block }: { id: string; blocked: string[]; block: (ip: string) => Promise<void> }) {
  const d = useApi<{ events: { at: string; action: string; ip: string; country: string; host: string; path: string; method: string }[] }>(`/api/zones/${id}/edge?s=events`), { busy, run } = useAction();
  return (
    <Box title="막은 요청" sub="최근 하루 동안의 기록이에요." actions={<Button variant="ghost" onClick={() => void d.reload()}>새로고침</Button>}>
      {d.error ? <p className="text-sm text-muted">기록을 불러오지 못했어요.</p> : !d.data ? <div className="skeleton h-24 rounded-2xl" /> : !d.data.events.length ? <p className="text-sm text-muted">막은 요청이 없어요.</p> : (
        <ul className="max-h-[28rem] divide-y divide-line overflow-y-auto text-sm">{d.data.events.map((e, i) => <li key={i} className="flex items-center gap-3 py-2.5"><Badge tone={e.action === "block" ? "bad" : "warn"}>{ACT[e.action] ?? e.action}</Badge><span className="w-8 shrink-0 text-xs text-muted">{e.country}</span><span className="w-36 shrink-0 truncate font-mono text-xs" title={e.ip}>{e.ip}</span><span className="min-w-0 flex-1 truncate font-mono text-xs text-muted" title={`${e.method} ${e.host}${e.path}`}>{e.method} {e.host}{e.path}</span><span className="hidden shrink-0 text-xs text-muted sm:inline">{dt(e.at)}</span>{blocked.includes(e.ip) ? <span className="shrink-0 text-xs text-muted">차단됨</span> : <button disabled={!!busy} className="shrink-0 text-xs text-accent hover:text-white" onClick={() => void run(e.ip, () => block(e.ip), `${e.ip} 를 막았어요.`)}>IP 막기</button>}</li>)}</ul>)}
    </Box>
  );
}
