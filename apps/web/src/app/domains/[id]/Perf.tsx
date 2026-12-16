"use client";
import { useEffect, useState } from "react";
import { BOT_GROUPS, BOTS } from "@aude/core/crawlers";
import { api, dt } from "@/lib/api";
import { Fold } from "@/components/Fold";
import { ask, Button, cx, Input, Loading, Select, Toggle, useAction, useApi } from "@/components/ui";
import { CacheRules, type RuleSet } from "./Edge";

const post = <T,>(id: string, b: Record<string, unknown>) => api<T>(`/api/zones/${id}/speed`, { body: b });
type Settings = { settings: Record<string, unknown> };
/** 설정 하나를 읽고 바꾸는 줄들이 함께 쓴다 */
function useSet(id: string) {
  const s = useApi<Settings>(`/api/zones/${id}/settings`), { busy, run } = useAction(), v = s.data?.settings ?? {};
  const set = (key: string, value: string | number) => void run(key, async () => { await api(`/api/zones/${id}/settings`, { method: "PATCH", body: { kind: "setting", key, value } }); await s.reload(); }, "바꿨어요.");
  const on = (k: string) => v[k] === "on", tog = (k: string, label = "") => <Toggle checked={on(k)} disabled={busy === k} onChange={(x) => set(k, x ? "on" : "off")} label={label} />;
  return { s, v, on, set, tog, busy, run };
}

// ───── HTTPS ─────
const DAYS = [[30, "30일"], [180, "6개월"], [365, "1년"]] as const;
function Hsts({ id }: { id: string }) {
  const d = useApi<{ on: boolean; days: number; subs: boolean }>(`/api/zones/${id}/speed?s=hsts`), { busy, run } = useAction(), [f, setF] = useState({ days: 30, subs: false });
  useEffect(() => { if (d.data?.on) setF({ days: DAYS.find(([x]) => x >= d.data!.days)?.[0] ?? 365, subs: d.data.subs }); }, [d.data]);
  const send = (on: boolean) => void (async () => {
    if (on && !(await ask.confirm(`켜면 방문자의 브라우저가 ${DAYS.find(([x]) => x === f.days)![1]} 동안 https로만 열어요. 그동안 https가 멈추면 사이트를 열 수 없어요. 켤까요?`, { ok: "켜기", danger: false }))) return;
    await run(on ? "on" : "off", async () => { await post(id, { do: "hsts", on, ...f }); await d.reload(); }, on ? "켰어요." : "껐어요.");
  })();
  return (
    <Fold title="HTTPS 기억시키기" sub="한 번 온 방문자는 다음부터 늘 https로 열어요 (HSTS)." value={d.data ? (d.data.on ? "켜짐" : "꺼짐") : undefined}>
      <div className="space-y-5 text-sm">
        <label className="flex items-center gap-4"><span className="w-28 text-muted">기억할 기간</span><Select aria-label="기억할 기간" className="!w-36" value={f.days} onChange={(e) => setF({ ...f, days: Number(e.target.value) })}>{DAYS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select></label>
        <Toggle checked={f.subs} onChange={(subs) => setF({ ...f, subs })} label="blog 같은 하위 주소에도 적용" />
        <div className="flex gap-2"><Button className="flex-1" loading={busy === "on"} onClick={() => send(true)}>{d.data?.on ? "적용" : "켜기"}</Button>{d.data?.on && <Button variant="ghost" loading={busy === "off"} onClick={() => send(false)}>끄기</Button>}</div>
      </div>
    </Fold>
  );
}
const SSL = [["off", "끔"], ["flexible", "유연"], ["full", "전체"], ["strict", "엄격"]] as const;
export function Https({ id }: { id: string }) {
  const { s, v, set, tog } = useSet(id); if (!s.data) return <Loading error={s.error} />;
  return (
    <>
      <Fold title="항상 HTTPS로 보내기" sub="http로 온 방문자를 https로 옮겨요." actions={tog("always_use_https")} />
      <Fold title="서버와 암호화" sub="우리와 내 서버 사이의 연결 방식이에요." value={SSL.find(([x]) => x === v.ssl)?.[1]}>
        <div className="space-y-2">{([["strict", "서버에 올바른 인증서가 있을 때. 가장 안전해요."], ["full", "서버에 인증서가 있을 때. 직접 만든 것도 돼요."], ["flexible", "서버에 인증서가 없을 때. 서버까지는 암호화되지 않아요."], ["off", "암호화하지 않아요."]] as const).map(([k, t]) => <button key={k} type="button" role="radio" aria-checked={v.ssl === k} onClick={() => set("ssl", k)} className={cx("block w-full rounded-2xl border px-5 py-4 text-left transition", v.ssl === k ? "border-accent bg-accent/15" : "border-line hover:border-white/30")}><b>{SSL.find(([x]) => x === k)![1]}</b><span className="mt-0.5 block text-sm text-muted">{t}</span></button>)}</div>
      </Fold>
      <Hsts id={id} />
      <Fold title="최소 TLS 버전" sub="오래된 기기의 약한 연결을 막아요." actions={<Select aria-label="최소 TLS 버전" className="!w-24" value={String(v.min_tls_version ?? "1.2")} onChange={(e) => set("min_tls_version", e.target.value)}>{["1.0", "1.1", "1.2", "1.3"].map((x) => <option key={x}>{x}</option>)}</Select>} />
      <Fold title="TLS 1.3" sub="더 빠르고 안전한 연결을 써요." actions={tog("tls_1_3")} />
      <Fold title="http 주소 고치기" sub="페이지 안의 http 그림과 링크를 https로 열어요." actions={tog("automatic_https_rewrites")} />
    </>
  );
}

// ───── 속도 ─────
type Side = { state: "running" | "done" | "failed"; score: number; ttfb: number; lcp: number; tbt: number; cls: number };
type Test = { id: string; date: string; mobile: Side; desktop: Side };
type Speed = { brain: boolean; fonts: boolean; originH2: boolean; tests: Test[] };
const sec = (ms: number) => (ms >= 1000 ? `${(ms / 1000).toFixed(1)}초` : `${Math.round(ms)}ms`);
const Score = ({ name, s }: { name: string; s: Side }) => (
  <div className="rounded-2xl border border-line p-5">
    <div className="text-sm text-muted">{name}</div>
    {s.state === "running" ? <div className="mt-3 flex items-center gap-3 text-sm" role="status"><span className="h-6 w-6 animate-spin rounded-full border-2 border-white/15 border-t-accent" />재고 있어요</div> : s.state === "failed" ? <p className="mt-3 text-sm">사이트를 열지 못했어요.</p> : <>
      <div className={cx("mt-1 text-4xl font-extrabold tabular-nums", s.score >= 90 ? "text-ok" : s.score >= 50 ? "text-warn" : "text-bad")}>{s.score}<span className="text-base font-semibold text-muted">점</span></div>
      <dl className="mt-4 space-y-1.5 text-sm">{[["서버 응답", sec(s.ttfb), s.ttfb <= 800], ["큰 내용이 보일 때까지", sec(s.lcp), s.lcp <= 2500], ["눌러도 멈춰 있는 시간", sec(s.tbt), s.tbt <= 200], ["화면 흔들림", s.cls.toFixed(2), s.cls <= 0.1]].map(([l, v, ok]) => <div key={String(l)} className="flex justify-between gap-3"><dt className="text-muted">{l}</dt><dd className={cx("tabular-nums", !ok && "text-warn")}>{v}</dd></div>)}</dl></>}
  </div>
);
function SpeedTest({ id, first, reload }: { id: string; first?: Test; reload: () => Promise<unknown> }) {
  const [t, setT] = useState(first), [n, setN] = useState(0), { busy, run } = useAction(), waiting = !!t && (t.mobile.state === "running" || t.desktop.state === "running");
  useEffect(() => { if (!waiting || n > 40) return; const x = setTimeout(async () => { const d = await api<Speed>(`/api/zones/${id}/speed?s=speed`).catch(() => null); const now = d?.tests.find((y) => y.id === t!.id); if (now) setT(now); setN((y) => y + 1); }, 5000); return () => clearTimeout(x); }, [waiting, n]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="space-y-5">
      {t ? <><div className="grid gap-3 sm:grid-cols-2"><Score name="휴대폰" s={t.mobile} /><Score name="PC" s={t.desktop} /></div><p className="text-xs text-muted">{dt(t.date)}, 도쿄에서 쟀어요.</p></> : <p className="py-8 text-center text-sm text-muted">첫 화면을 실제로 열어서 점수를 매겨요. 1분쯤 걸려요.</p>}
      <Button className="w-full" loading={busy === "t" || (waiting && n <= 40)} onClick={() => void run("t", async () => { setN(0); setT(await post<Test>(id, { do: "test" })); await reload(); })}>{t ? "다시 재기" : "지금 재기"}</Button>
    </div>
  );
}
export function SpeedTab({ id }: { id: string }) {
  const { s, on, tog } = useSet(id), d = useApi<Speed>(`/api/zones/${id}/speed?s=speed`), { busy, run } = useAction();
  if (!s.data || !d.data) return <Loading error={s.error ?? d.error} />;
  const x = d.data, last = x.tests[0], flip = (key: string, v: boolean) => <Toggle checked={v} disabled={busy === key} onChange={(o) => void run(key, async () => { await post(id, { do: "speed", key, on: o }); await d.reload(); }, "바꿨어요.")} label="" />;
  const links = ["http3", "0rtt", "early_hints", "websockets", "ipv6"].filter(on).length;
  return (
    <>
      <Fold title="속도 재기" sub="휴대폰과 PC에서 얼마나 빨리 열리는지 봐요." value={last?.mobile.state === "done" ? `휴대폰 ${last.mobile.score}점` : undefined} button="재기"><SpeedTest id={id} first={last} reload={d.reload} /></Fold>
      <Fold title="다음 페이지 미리 불러오기" sub="방문자가 누를 것 같은 페이지를 먼저 준비해요." actions={flip("speed_brain", x.brain)} />
      <Fold title="압축해서 보내기" sub="글과 코드를 줄여서 보내요 (Brotli)." actions={tog("brotli")} />
      <Fold title="글꼴 빨리 보내기" sub="구글 글꼴을 내 도메인에서 바로 보내요." actions={flip("fonts", x.fonts)} />
      <Fold title="스크립트 나중에 불러오기" sub="글과 그림을 먼저 보여 줘요. 화면이 이상해지면 꺼 주세요." actions={tog("rocket_loader")} />
      <Fold title="빠른 연결" sub="HTTP/3 같은 새 연결 방식을 골라요." value={`${links}개 켜짐`}>
        <div className="space-y-5">{tog("http3", "HTTP/3: 이동 중에도 끊기지 않아요")}{tog("0rtt", "0-RTT: 다시 온 방문자를 바로 연결해요")}{tog("early_hints", "Early Hints: 필요한 파일을 미리 알려 줘요")}{flip("origin_h2", x.originH2)}<p className="!mt-1 text-sm text-muted">위 스위치는 내 서버와 HTTP/2로 연결해요.</p>{tog("websockets", "웹소켓: 채팅처럼 계속 이어지는 연결")}{tog("ipv6", "IPv6")}</div>
      </Fold>
    </>
  );
}

// ───── 캐시 ─────
type Cache = { tiered: boolean; stats: { hit: number; miss: number; skipped: number; rate: number | null; top: { path: string; count: number }[] } | null };
const LEVEL: [string, string, string][] = [["aggressive", "보통", "?v=1 처럼 뒤에 붙는 값이 다르면 따로 저장해요."], ["simplified", "뒤에 붙는 값 무시", "?utm 같은 값이 달라도 같은 파일로 봐요."], ["basic", "최소", "뒤에 붙는 값이 없는 파일만 저장해요."]];
const TTL: [number, string][] = [[0, "내 서버가 정한 대로"], [1800, "30분"], [3600, "1시간"], [14_400, "4시간"], [86_400, "하루"], [691_200, "8일"], [2_678_400, "한 달"], [31_536_000, "1년"]];
function Purge({ id, name }: { id: string; name: string }) {
  const { busy, run } = useAction(), [kind, setKind] = useState<"url" | "folder">("url"), [text, setText] = useState(""), list = text.split(/\s+/).filter(Boolean);
  const purge = (body: Record<string, unknown>) => api(`/api/zones/${id}/settings`, { method: "PATCH", body: { kind: "purge", ...body } });
  return (
    <div className="space-y-5">
      <div role="radiogroup" aria-label="비울 것" className="grid grid-cols-2 gap-1.5 rounded-2xl bg-black/30 p-1.5">{([["url", "파일 하나씩"], ["folder", "폴더째"]] as const).map(([k, l]) => <button key={k} type="button" role="radio" aria-checked={kind === k} onClick={() => setKind(k)} className={cx("rounded-xl py-2.5 text-sm font-semibold transition", kind === k ? "bg-white text-[#05060a]" : "text-muted hover:text-white")}>{l}</button>)}</div>
      <textarea aria-label="비울 주소" rows={4} value={text} onChange={(e) => setText(e.target.value)} placeholder={kind === "url" ? `https://${name}/style.css` : "/images/"} className="w-full rounded-xl border border-line bg-white/[0.03] px-4 py-3 font-mono text-sm outline-none focus:border-accent" />
      <Button className="w-full" disabled={!list.length} loading={busy === "some"} onClick={() => void run("some", async () => { if (kind === "folder") await post(id, { do: "purge", folders: list }); else await purge({ files: list }); setText(""); }, "비웠어요.")}>적은 것만 비우기</Button>
      <div className="flex items-center justify-between gap-4 border-t border-line pt-5"><p className="text-sm text-muted">모두 비우면 잠깐 느려질 수 있어요.</p><Button variant="ghost" loading={busy === "all"} onClick={() => void (async () => { if (await ask.confirm("캐시를 모두 비울까요?")) await run("all", () => purge({}), "모두 비웠어요."); })()}>모두 비우기</Button></div>
    </div>
  );
}
export function CacheTab({ id, name, rules, reload }: { id: string; name: string; rules?: RuleSet; reload: () => Promise<unknown> }) {
  const { s, v, set, tog } = useSet(id), d = useApi<Cache>(`/api/zones/${id}/speed?s=cache`), { busy, run } = useAction();
  if (!s.data || !d.data) return <Loading error={s.error ?? d.error} />;
  const c = d.data, st = c.stats, ttl = Number(v.browser_cache_ttl ?? 14_400), level = LEVEL.find(([k]) => k === v.cache_level);
  return (
    <>
      <Fold title="캐시 현황" sub="하루 동안 서버 대신 보낸 비율이에요." value={st?.rate != null ? <b className={st.rate >= 70 ? "text-ok" : "text-warn"}>{st.rate}%</b> : "기록 없음"} button="보기">
        {!st ? <p className="py-6 text-center text-sm text-muted">통계를 불러오지 못했어요.</p> : (
          <div className="space-y-6">
            <div className="grid grid-cols-3 gap-3 text-center">{[["캐시에서 보냄", st.hit], ["서버에서 가져옴", st.miss], ["저장하지 않음", st.skipped]].map(([l, n]) => <div key={l} className="rounded-2xl border border-line p-4"><div className="text-2xl font-extrabold tabular-nums">{n!.toLocaleString()}</div><div className="mt-0.5 text-xs text-muted">{l}</div></div>)}</div>
            {st.top.length > 0 && <section><b className="text-sm">서버까지 자주 가는 주소</b><ul className="mt-2 divide-y divide-line text-sm">{st.top.map((x) => <li key={x.path} className="flex gap-4 py-2.5"><span className="min-w-0 flex-1 truncate font-mono">{x.path}</span><span className="tabular-nums text-muted">{x.count.toLocaleString()}번</span></li>)}</ul><p className="mt-2 text-xs text-muted">바뀌지 않는 파일이라면 캐시 규칙에 넣어 보세요.</p></section>}
          </div>)}
      </Fold>
      <Fold title="캐시 비우기" sub="고친 파일이 예전 모습으로 보일 때 써요." button="비우기"><Purge id={id} name={name} /></Fold>
      <CacheRules id={id} now={rules} reload={reload} />
      <Fold title="저장 방식" sub="주소 뒤에 붙는 값을 어떻게 볼지 정해요." value={level?.[1]}><div className="space-y-2">{LEVEL.map(([k, l, t]) => <button key={k} type="button" role="radio" aria-checked={v.cache_level === k} onClick={() => set("cache_level", k)} className={cx("block w-full rounded-2xl border px-5 py-4 text-left transition", v.cache_level === k ? "border-accent bg-accent/15" : "border-line hover:border-white/30")}><b>{l}</b><span className="mt-0.5 block text-sm text-muted">{t}</span></button>)}</div></Fold>
      <Fold title="브라우저에 저장할 시간" sub="다시 온 방문자는 저장된 파일을 써요." actions={<Select aria-label="브라우저에 저장할 시간" className="!w-48" value={ttl} onChange={(e) => set("browser_cache_ttl", Number(e.target.value))}>{[...TTL, ...(TTL.some(([x]) => x === ttl) ? [] : [[ttl, `${Math.round(ttl / 60)}분`] as [number, string]])].map(([x, l]) => <option key={x} value={x}>{l}</option>)}</Select>} />
      <Fold title="계층 캐시" sub="내 서버 대신 가까운 큰 캐시에 먼저 물어봐서 서버가 덜 바빠요." actions={<Toggle checked={c.tiered} disabled={busy === "t"} onChange={(on) => void run("t", async () => { await post(id, { do: "tiered", on }); await d.reload(); }, "바꿨어요.")} label="" />} />
      <Fold title="서버가 꺼져도 보여 주기" sub="마지막으로 저장한 페이지를 대신 보여 줘요." actions={tog("always_online")} />
      <Fold title="개발 모드" sub="3시간 동안 캐시를 쓰지 않아요." actions={tog("development_mode")} />
    </>
  );
}

// ───── 크롤러 ─────
type Crawl = { blocked: string[]; seen: Record<string, number> | null; noTrain: boolean; noindex: string[]; limit: number | null; limitTaken: boolean };
function Noindex({ id, now, done }: { id: string; now: string[]; done: () => Promise<unknown> }) {
  const [text, setText] = useState(now.join("\n")), { busy, run } = useAction();
  return <div className="space-y-4"><textarea aria-label="검색에서 뺄 경로" rows={5} value={text} onChange={(e) => setText(e.target.value)} placeholder={"/admin\n/test/"} className="w-full rounded-xl border border-line bg-white/[0.03] px-4 py-3 font-mono text-sm outline-none focus:border-accent" /><p className="text-sm text-muted">한 줄에 하나씩 적어요. 이미 검색에 나온 페이지는 로봇이 다시 온 뒤에 빠져요. 사이트 전체는 /만 적으면 돼요.</p><Button className="w-full" loading={busy === "n"} onClick={() => void run("n", async () => { await api(`/api/zones/${id}/edge`, { body: { do: "rules", noindex: text.split(/\s+/).filter(Boolean) } }); await done(); }, "적용했어요.")}>적용</Button></div>;
}
export function Crawlers({ id }: { id: string }) {
  const d = useApi<Crawl>(`/api/zones/${id}/speed?s=crawlers`), { busy, run } = useAction(), [per, setPer] = useState(20);
  useEffect(() => { if (d.data?.limit) setPer(d.data.limit); }, [d.data]);
  if (!d.data) return <Loading error={d.error} />;
  const c = d.data, save = (ids: string[], key: string) => run(key, async () => { await post(id, { do: "crawlers", ids }); await d.reload(); }, "바꿨어요.");
  const limit = (on: boolean) => void (async () => {
    if (on && c.limitTaken && !(await ask.confirm("속도 제한은 하나만 쓸 수 있어요. '보안'에서 켠 요청 속도 제한을 끄고 로봇에게만 쓸까요?", { ok: "바꾸기", danger: false }))) return;
    await run("l", async () => { await api(`/api/zones/${id}/security`, { method: "PUT", body: { kind: "rateLimit", on, path: "/", requests: per, action: "block", bots: on } }); await d.reload(); }, on ? "로봇의 속도를 제한해요." : "제한을 풀었어요.");
  })();
  return (
    <>
      {BOT_GROUPS.map(([g, name, sub]) => {
        const list = BOTS.filter((b) => b.group === g), off = list.filter((b) => c.blocked.includes(b.id)), seen = list.reduce((a, b) => a + (c.seen?.[b.id] ?? 0), 0);
        const all = async (block: boolean) => { if (block && g === "search" && !(await ask.confirm("검색 로봇을 모두 막으면 구글과 네이버 검색에서 사이트가 사라져요. 막을까요?", { ok: "막기", danger: true }))) return; await save(block ? [...new Set([...c.blocked, ...list.map((b) => b.id)])] : c.blocked.filter((x) => !list.some((b) => b.id === x)), g); };
        return (
          <Fold key={g} title={`${name} 로봇`} sub={sub} value={!off.length ? "모두 허용" : off.length === list.length ? <b className="text-warn">모두 막음</b> : `${off.length}개 막음`}>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3"><span className="text-sm text-muted">{c.seen ? `하루 동안 ${seen.toLocaleString()}번 왔어요` : ""}</span><div className="flex gap-2"><Button variant="ghost" loading={busy === g} disabled={!off.length} onClick={() => void all(false)}>모두 허용</Button><Button variant="ghost" loading={busy === g} disabled={off.length === list.length} onClick={() => void all(true)}>모두 막기</Button></div></div>
            <ul className="divide-y divide-line">{list.map((b) => { const no = c.blocked.includes(b.id); return (
              <li key={b.id} className="flex items-center gap-4 py-3.5"><div className="min-w-0 flex-1"><b>{b.name}</b><div className="truncate font-mono text-xs text-muted">{b.ua.replace("/", "")}</div></div>{!!c.seen?.[b.id] && <span className="text-sm tabular-nums text-muted">{c.seen[b.id]!.toLocaleString()}번</span>}<Toggle checked={!no} disabled={busy === b.id} onChange={(ok) => void (async () => { if (!ok && g === "search" && !(await ask.confirm(`${b.name} 검색에서 사이트가 사라져요. 막을까요?`, { ok: "막기", danger: true }))) return; await save(ok ? c.blocked.filter((x) => x !== b.id) : [...c.blocked, b.id], b.id); })()} label={no ? "막음" : "허용"} /></li>); })}</ul>
          </Fold>
        );
      })}
      <Fold title="로봇 속도 제한" sub="너무 자주 오는 로봇을 잠깐 돌려보내요." value={c.limit ? `10초에 ${c.limit}번` : "꺼짐"}>
        <div className="space-y-5 text-sm"><label className="flex items-center gap-3"><span className="text-muted">10초에 최대</span><Input type="number" min={5} max={10_000} className="!w-28" value={per} onChange={(e) => setPer(Number(e.target.value))} /><span className="text-muted">번</span></label><p className="text-muted">구글과 네이버처럼 확인된 로봇에만 걸려요. 사람에게는 걸리지 않아요.</p><div className="flex gap-2"><Button className="flex-1" loading={busy === "l"} onClick={() => limit(true)}>{c.limit ? "적용" : "켜기"}</Button>{c.limit && <Button variant="ghost" onClick={() => limit(false)}>끄기</Button>}</div></div>
      </Fold>
      <Fold title="검색에서 뺄 경로" sub="검색 결과에 나오지 않게 할 페이지를 정해요." value={c.noindex.length ? `${c.noindex.length}개` : "없음"}><Noindex id={id} now={c.noindex} done={d.reload} /></Fold>
      <Fold title="AI 학습 거부 알리기" sub="학습에 쓰지 말라고 알려요. 검색에는 그대로 나와요." actions={<Toggle checked={c.noTrain} disabled={busy === "nt"} onChange={(on) => void run("nt", async () => { await post(id, { do: "noTrain", on }); await d.reload(); }, on ? "학습에 쓰지 말라고 알려요." : "껐어요.")} label="" />} />
    </>
  );
}

// ───── 서버 포트 (규칙 탭의 한 줄) ─────
export function Ports({ id, name, now, reload }: { id: string; name: string; now?: { host: string; port: number }[]; reload: () => Promise<unknown> }) {
  const short = (h: string) => (h === name ? "@" : h.slice(0, -(name.length + 1))), [list, setList] = useState((now ?? []).map((x) => ({ host: short(x.host), port: String(x.port) }))), { busy, run } = useAction();
  const edit = (i: number, p: Partial<{ host: string; port: string }>) => setList(list.map((x, j) => (j === i ? { ...x, ...p } : x)));
  return (
    <Fold title="서버 포트 바꾸기" sub="방문자가 포트를 적지 않아도 8080 같은 포트로 이어 줘요." value={`${now?.length ?? 0}개`}>
      <div className="space-y-2">{list.map((x, i) => <div key={i} className="flex flex-wrap items-center gap-2 text-sm sm:flex-nowrap"><Input aria-label="이름" className="!w-32" value={x.host} onChange={(e) => edit(i, { host: e.target.value })} placeholder="app" autoCapitalize="none" /><span className="min-w-0 flex-1 truncate text-muted">.{name} → 포트</span><Input aria-label="포트" inputMode="numeric" className="!w-28" value={x.port} onChange={(e) => edit(i, { port: e.target.value.replace(/\D/g, "").slice(0, 5) })} placeholder="8080" /><button className="shrink-0 px-2 text-muted hover:text-bad" onClick={() => setList(list.filter((_, j) => j !== i))}>빼기</button></div>)}</div>
      <p className="mt-3 text-sm text-muted">도메인 그대로면 @를 적어요. 웹사이트에만 쓸 수 있고, 게임 서버는 DNS의 SRV 레코드를 써요.</p>
      <div className="mt-4 flex gap-2">{list.length < 10 && <Button variant="ghost" onClick={() => setList([...list, { host: "", port: "" }])}>추가</Button>}<Button loading={busy === "p"} onClick={() => void run("p", async () => { await post(id, { do: "ports", list: list.map((x) => ({ host: x.host, port: Number(x.port) })) }); await reload(); }, "적용했어요.")}>적용</Button></div>
    </Fold>
  );
}
