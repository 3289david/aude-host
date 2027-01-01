"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { DOMAIN_MENU } from "@/lib/domainNav";
import { Care } from "./Care";
import { Dns } from "./Dns";
import { BlockLog, Failover, Rules, type RuleSet } from "./Edge";
import { api, dt } from "@/lib/api";
import { Button, Input, Loading, useApi, useAction, Badge, Toggle, Copy, cx, ask, Select } from "@/components/ui";
import { Fold } from "@/components/Fold";
import { STATUS } from "../DomainList";
import { Name, Tile } from "../Tile";
import { Overview } from "./Overview";
import { CacheTab, Crawlers, Https, Ports, SpeedTab } from "./Perf";
import { Tools } from "./Tools";
import { Ddns } from "./Ddns";

type Extras = {
  firewall?: { blockIps?: string[]; allowIps?: string[]; blockCountries?: string[]; challengeCountries?: string[]; blockPaths?: string[] };
  rateLimit?: { on: boolean; path: string; requests: number; action: "block" | "managed_challenge"; bots?: boolean };
  redirects?: { from: string; to: string; code: 301 | 302 }[];
  protect?: boolean; dnssec?: "on"; rules?: RuleSet; failover?: { primary: string; backup: string; active: boolean };
  watch?: object;
  monitor?: { on: boolean; path?: string; lastOk?: boolean; lastAt?: string; lastMs?: number; lastStatus?: number };
};
export type Zone = { id: string; name: string; status: string; nameServers: string[]; purchased: boolean; verifiedAt: string | null; workspaceId: string | null; ownerId: string; expiresAt: string | null; extras: Extras };
type Tab = "overview" | "care" | "dns" | "security" | "speed" | "redirects" | "mail" | "analytics" | "backup" | "log" | "check" | "https" | "cache" | "crawlers" | "ddns";

const TABS: Tab[] = ["overview", "care", "dns", "security", "speed", "redirects", "backup", "log", "mail", "analytics", "check", "https", "cache", "crawlers", "ddns"];

function Box({ title, sub, actions, children }: { title: string; sub?: string; actions?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="rounded-3xl border border-line bg-white/[0.02] p-6">
      <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-lg font-bold">{title}</h2>{sub && <p className="mt-1 text-sm text-muted">{sub}</p>}</div>{actions}</div>
      <div className="mt-5">{children}</div>
    </section>
  );
}

export function DomainView({ id, home }: { id: string; /** 목록으로 돌아갈 주소 */ home: string }) {
  const z = useApi<Zone>(`/api/zones/${id}`);
  const want = useSearchParams().get("tab"), tab = TABS.find((k) => k === want) ?? "overview"; // 왼쪽 메뉴와 작은 메뉴가 주소를 바꾼다
  const subs = DOMAIN_MENU.find((m) => m.tabs.some(([k]) => k === tab))?.tabs ?? [];
  if (!z.data) return <Loading error={z.error} />;
  const d = z.data;
  const [label, tone] = STATUS[d.status] ?? [d.status, "warn"];
  const ready = d.status === "ACTIVE";
  return (
    <div className="space-y-6 pb-24">
      <div className="flex flex-wrap items-center gap-4">
        <Tile name={d.name} big />
        <div className="min-w-0 flex-1"><h1 className="truncate text-2xl md:text-3xl"><Name d={d.name} /></h1><div className="mt-1"><Badge tone={tone}>{label}</Badge></div></div>
        {ready && <a href={`https://${d.name}`} target="_blank" rel="noopener noreferrer" className="rounded-full border border-line px-5 py-2.5 text-sm font-semibold transition hover:border-white/40">사이트 열기 ↗</a>}
      </div>
      {subs.length > 1 && (
        <nav aria-label="작은 메뉴" className="flex w-fit max-w-full flex-wrap gap-1 rounded-3xl border border-line bg-white/[0.03] p-1">
          {subs.map(([k, l]) => <Link key={k} href={`/domains/${id}?tab=${k}`} scroll={false} aria-current={tab === k ? "page" : undefined} className={cx("whitespace-nowrap rounded-full px-4 py-2.5 text-sm font-semibold transition", tab === k ? "bg-accent text-white" : "text-white/70 hover:text-white")}>{l}</Link>)}
        </nav>
      )}
      <div key={tab} className={cx("tab-in-r", ["care", "security", "speed", "redirects", "mail", "check", "https", "cache", "crawlers"].includes(tab) && (ready || tab === "care") ? "divide-y divide-line overflow-hidden rounded-3xl border border-line bg-white/[0.02]" : "space-y-5")}>
        {tab === "overview" && <Overview z={d} reload={z.reload} home={home} />}
        {ready && tab === "backup" && <Failover id={id} now={d.extras.failover} reload={z.reload} />}
        {tab === "care" && <Care id={id} name={d.name} />}
        {!["overview", "care", "dns"].includes(tab) && !ready && <p className="rounded-2xl border border-warn/40 bg-warn/10 p-4 text-sm">네임서버를 바꾼 뒤에 쓸 수 있어요.</p>}
        {tab === "dns" && <Dns id={id} name={d.name} live={ready} locked={!!d.extras.protect} />}
        {tab === "ddns" && <Ddns id={id} name={d.name} live={ready} />}
        {ready && tab === "security" && <Security z={d} reload={z.reload} />}
        {ready && tab === "log" && <BlockLog id={id} blocked={d.extras.firewall?.blockIps ?? []} block={async (ip) => { await api(`/api/zones/${id}/security`, { method: "PUT", body: { kind: "firewall", ...d.extras.firewall, blockIps: [...(d.extras.firewall?.blockIps ?? []), ip] } }); await z.reload(); }} />}
        {ready && tab === "https" && <Https id={id} />}
        {ready && tab === "speed" && <SpeedTab id={id} />}
        {ready && tab === "cache" && <CacheTab id={id} name={d.name} rules={d.extras.rules} reload={z.reload} />}
        {ready && tab === "crawlers" && <Crawlers id={id} />}
        {ready && tab === "check" && <Tools id={id} watching={!!d.extras.watch} reload={z.reload} />}
        {ready && tab === "redirects" && <><Redirects z={d} reload={z.reload} /><Ports id={id} name={d.name} now={d.extras.rules?.ports} reload={z.reload} /><Rules id={id} now={d.extras.rules} reload={z.reload} /></>}
        {ready && tab === "mail" && <Mail id={id} name={d.name} />}
        {ready && tab === "analytics" && <Analytics id={id} />}
      </div>
    </div>
  );
}

type Settings = { settings: Record<string, unknown>; botFight: boolean; dnssec: { status: string; ds?: string } };
function useSettings(id: string) { return useApi<Settings>(`/api/zones/${id}/settings`); }
const setKind = (id: string, body: Record<string, unknown>) => api(`/api/zones/${id}/settings`, { method: "PATCH", body });

function Security({ z, reload }: { z: Zone; reload: () => Promise<unknown> }) {
  const s = useSettings(z.id);
  const { busy, run } = useAction();
  const fw = z.extras.firewall ?? {};
  const [f, setF] = useState({ blockIps: (fw.blockIps ?? []).join("\n"), allowIps: (fw.allowIps ?? []).join("\n"), blockCountries: (fw.blockCountries ?? []).join(", "), challengeCountries: (fw.challengeCountries ?? []).join(", "), blockPaths: (fw.blockPaths ?? []).join("\n") });
  const own = z.extras.rateLimit, rl = own && !own.bots ? own : { on: false, path: "/", requests: 100, action: "managed_challenge" as const };
  const [r, setR] = useState(rl);
  if (!s.data) return <Loading error={s.error} />;
  const level = String(s.data.settings.security_level ?? "medium");
  const split = (x: string) => x.split(/[\s,]+/).map((y) => y.trim()).filter(Boolean);
  return (
    <>
      <Fold title="공격 막기 (DDoS)" sub="프록시를 켠 레코드는 자동으로 막아요." value={level === "under_attack" ? "대응 모드" : "켜짐"}>
        <div className="space-y-4">
          <Toggle checked={level === "under_attack"} onChange={(v) => void run("ua", async () => { await setKind(z.id, { kind: "underAttack", on: v }); await s.reload(); }, v ? "공격 대응 모드를 켰어요. 방문자는 잠깐 확인 화면을 봐요." : "공격 대응 모드를 껐어요.")} label="공격 대응 모드 (모든 방문자를 잠깐 확인)" />
          <Toggle checked={s.data.botFight} onChange={(v) => void run("bot", async () => { await setKind(z.id, { kind: "botFight", on: v }); await s.reload(); }, v ? "나쁜 봇 막기를 켰어요." : "나쁜 봇 막기를 껐어요.")} label="나쁜 봇 막기" />
          <div className="flex flex-wrap items-center gap-3 text-sm"><span className="w-28">보안 단계</span>
            <Select aria-label="보안 단계" className="!w-36" value={level === "under_attack" ? "high" : level} onChange={(e) => void run("lvl", async () => { await setKind(z.id, { kind: "setting", key: "security_level", value: e.target.value }); await s.reload(); }, "보안 단계를 바꿨어요.")}>
              {[["essentially_off", "거의 끔"], ["low", "낮음"], ["medium", "보통"], ["high", "높음"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </Select>
          </div>
        </div>
      </Fold>
      <Fold title="이메일 주소 숨기기" sub="페이지에 적은 이메일을 수집 로봇이 읽지 못하게 해요." actions={<Toggle checked={s.data.settings.email_obfuscation === "on"} onChange={(v) => void run("eo", async () => { await setKind(z.id, { kind: "setting", key: "email_obfuscation", value: v ? "on" : "off" }); await s.reload(); }, "바꿨어요.")} label="" />} />
      <Fold title="그림 퍼가기 막기" sub="다른 사이트가 내 그림을 바로 가져다 쓰지 못하게 해요." actions={<Toggle checked={s.data.settings.hotlink_protection === "on"} onChange={(v) => void run("hl", async () => { await setKind(z.id, { kind: "setting", key: "hotlink_protection", value: v ? "on" : "off" }); await s.reload(); }, "바꿨어요.")} label="" />} />
      <Fold title="방화벽" sub="IP, 나라, 경로로 막아요." value={`규칙 ${Object.values(fw).reduce((a, x) => a + (x?.length ?? 0), 0)}개`}>
        <div className="grid gap-3 sm:grid-cols-2">
          {([["blockIps", "막을 IP (한 줄에 하나, 대역 가능)"], ["allowIps", "항상 허용할 IP"], ["blockCountries", "막을 나라 코드 (예: CN, RU)"], ["challengeCountries", "확인 화면을 보여 줄 나라 코드"], ["blockPaths", "막을 경로 (예: /wp-admin)"]] as const).map(([k, l]) => (
            <label key={k} className="block text-sm"><span className="text-xs text-muted">{l}</span>
              <textarea value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} rows={3} className="mt-1 w-full rounded-xl border border-line bg-white/[0.03] px-3 py-2 font-mono text-xs outline-none focus:border-accent" />
            </label>
          ))}
        </div>
        <Button className="mt-3" loading={busy === "fw"} onClick={() => run("fw", async () => {
          await api(`/api/zones/${z.id}/security`, { method: "PUT", body: { kind: "firewall", blockIps: split(f.blockIps), allowIps: split(f.allowIps), blockCountries: split(f.blockCountries), challengeCountries: split(f.challengeCountries), blockPaths: split(f.blockPaths) } });
          await reload();
        }, "방화벽 규칙을 적용했어요.")}>적용</Button>
      </Fold>
      <Fold title="요청 속도 제한" sub="같은 IP의 요청이 너무 많으면 막아요." value={rl.on ? "켜짐" : "꺼짐"}>{own?.on && own.bots && <p className="mb-4 rounded-2xl border border-warn/40 bg-warn/10 p-4 text-sm">지금은 '크롤러'에서 켠 로봇 속도 제한을 쓰고 있어요. 하나만 쓸 수 있어서, 여기서 적용하면 로봇 제한은 꺼져요.</p>}
        <div className="flex flex-wrap items-end gap-3">
          <Toggle checked={r.on} onChange={(v) => setR({ ...r, on: v })} label="켜기" />
          <label className="text-sm"><span className="block text-xs text-muted">경로</span><Input value={r.path} onChange={(e) => setR({ ...r, path: e.target.value })} className="w-40" /></label>
          <label className="text-sm"><span className="block text-xs text-muted">10초에 최대</span><Input type="number" value={r.requests} onChange={(e) => setR({ ...r, requests: Number(e.target.value) })} className="w-28" /></label>
          <Select aria-label="동작" className="!w-36" value={r.action} onChange={(e) => setR({ ...r, action: e.target.value as typeof r.action })}><option value="managed_challenge">확인 화면</option><option value="block">막기</option></Select>
          <Button loading={busy === "rl"} onClick={() => run("rl", async () => { await api(`/api/zones/${z.id}/security`, { method: "PUT", body: { kind: "rateLimit", ...r } }); await reload(); }, "속도 제한을 적용했어요.")}>적용</Button>
        </div>
      </Fold>
      <Fold title="DNSSEC" sub="가짜 주소로 빼돌리는 공격을 막아요." value={z.extras.dnssec === "on" ? "켜짐" : "꺼짐"}>
        <div className="space-y-3">
          <Toggle checked={z.extras.dnssec === "on"} onChange={(v) => void run("dnssec", async () => { if (!v && !z.purchased && !(await ask.confirm("도메인을 산 곳에서 DS 레코드를 먼저 지웠나요? 지우지 않고 끄면 이틀 뒤부터 사이트가 안 열려요."))) return; await setKind(z.id, { kind: "dnssec", on: v }); await Promise.all([s.reload(), reload()]); }, v ? "DNSSEC 를 켰어요." : "DNSSEC 를 끄고 있어요. 완전히 꺼지는 데 이틀이 걸려요.")} label="DNSSEC" />
          {z.extras.dnssec === "on" && s.data.dnssec.ds && !z.purchased && <div className="text-sm"><p className="text-muted">도메인을 산 곳에 아래 DS 레코드를 넣어 주세요.</p><div className="mt-1 flex items-center gap-2 rounded-xl bg-black/30 px-3 py-2 font-mono text-xs"><span className="min-w-0 flex-1 break-all">{s.data.dnssec.ds}</span><Copy text={s.data.dnssec.ds} /></div></div>}
        </div>
      </Fold>
    </>
  );
}

function Redirects({ z, reload }: { z: Zone; reload: () => Promise<unknown> }) {
  const { busy, run } = useAction();
  const [list, setList] = useState(z.extras.redirects ?? []);
  return (
    <Fold title="리디렉션" sub="예전 주소로 와도 새 주소로 보내요." value={`${(z.extras.redirects ?? []).length}개`}>
      <div className="space-y-2">
        {list.map((r, i) => (
          <div key={i} className="grid gap-2 sm:grid-cols-[1fr_2fr_130px_auto]">
            <Input value={r.from} onChange={(e) => setList(list.map((x, j) => (j === i ? { ...x, from: e.target.value } : x)))} placeholder="/old" />
            <Input value={r.to} onChange={(e) => setList(list.map((x, j) => (j === i ? { ...x, to: e.target.value } : x)))} placeholder="https://example.com/new" />
            <Select aria-label="종류" value={r.code} onChange={(e) => setList(list.map((x, j) => (j === i ? { ...x, code: Number(e.target.value) as 301 | 302 } : x)))}><option value={301}>영구 301</option><option value={302}>임시 302</option></Select>
            <button className="text-sm text-muted hover:text-bad" onClick={() => setList(list.filter((_, j) => j !== i))}>빼기</button>
          </div>
        ))}
      </div>
      <div className="mt-3 flex gap-2">
        {list.length < 10 && <Button variant="ghost" onClick={() => setList([...list, { from: "/", to: "https://", code: 301 }])}>+ 추가</Button>}
        <Button loading={busy === "rd"} onClick={() => run("rd", async () => { await api(`/api/zones/${z.id}/security`, { method: "PUT", body: { kind: "redirects", list } }); await reload(); }, "리디렉션을 적용했어요.")}>적용</Button>
      </div>
    </Fold>
  );
}

type MailState = {
  routing: { enabled: boolean; forwards: { id: string; from: string; to: string; enabled: boolean }[]; verified: string[] } | { error: string };
  sending: { domain: string; ready: boolean; sent: { id: string; from: string; to: string; subject: string; createdAt: string }[] };
};
function Mail({ id, name }: { id: string; name: string }) {
  const m = useApi<MailState>(`/api/zones/${id}/mail`);
  const { busy, run } = useAction();
  const [fw, setFw] = useState({ local: "", to: "" });
  const [catchAll, setCatchAll] = useState("");
  const [msg, setMsg] = useState({ fromLocal: "hello", fromName: "", to: "", subject: "", text: "" });
  if (!m.data) return <Loading error={m.error} />;
  const post = (body: Record<string, unknown>, ok: string, key: string) => run(key, async () => { await api(`/api/zones/${id}/mail`, { body }); await m.reload(); }, ok);
  const r = m.data.routing;
  return (
    <>
      <Fold title="메일함" actions={<a href="/domains/mail" className="rounded-full bg-white px-5 py-2.5 text-sm font-bold text-[#05060a]">열기</a>} />
      <Fold title="다른 메일 서비스"><div className="flex flex-wrap gap-2">{([["google", "Google Workspace"], ["microsoft", "Microsoft 365"], ["naver", "네이버웍스"], ["zoho", "Zoho Mail"]] as const).map(([k, l]) => <Button key={k} variant="ghost" loading={busy === k} onClick={() => void (async () => { if (await ask.confirm(`${l}(으)로 메일을 받을까요? 지금 쓰는 메일 받기(MX) 설정이 바뀌어요.`)) await run(k, async () => { await api("/api/mailbox", { body: { do: "provider", zoneId: id, id: k } }); await m.reload(); }, `${l} 설정을 넣었어요.`); })()}>{l}</Button>)}</div></Fold>
      <Fold title="메일 전달" sub={`hello@${name} 주소로 온 메일을 내 메일로 보내요.`}>
        {"error" in r ? <p className="text-sm text-bad">{r.error}</p> : !r.enabled ? (
          <Button loading={busy === "en"} onClick={() => post({ kind: "enableRouting" }, "메일 받기를 켰어요. 필요한 DNS(MX)를 넣었어요.", "en")}>메일 받기 켜기</Button>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1"><Input value={fw.local} onChange={(e) => setFw({ ...fw, local: e.target.value })} placeholder="hello" className="w-32" /><span className="text-sm text-muted">@{name}</span></div>
              <span className="text-muted">→</span>
              <Input value={fw.to} onChange={(e) => setFw({ ...fw, to: e.target.value })} placeholder="me@gmail.com" className="w-56" />
              <Button loading={busy === "fw"} disabled={!fw.local || !fw.to.includes("@")} onClick={() => post({ kind: "addForward", ...fw }, "전달 규칙을 넣었어요. 보낼 곳에 온 확인 메일을 눌러 주세요.", "fw")}>넣기</Button>
            </div>
            <ul className="divide-y divide-line text-sm">
              {r.forwards.map((f) => (
                <li key={f.id} className="flex items-center gap-3 py-2">
                  <span className="font-mono">{f.from}</span><span className="text-muted">→</span><span className="min-w-0 flex-1 truncate font-mono">{f.to}</span>
                  {!r.verified.includes(f.to) && <Badge tone="warn">확인 메일 기다리는 중</Badge>}
                  <button className="text-xs text-muted hover:text-bad" onClick={() => post({ kind: "removeForward", ruleId: f.id }, "지웠어요.", `rm${f.id}`)}>지우기</button>
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap items-center gap-2 border-t border-line pt-4 text-sm">
              <span className="text-muted">그 밖의 모든 주소(*@{name}) →</span>
              <Input value={catchAll} onChange={(e) => setCatchAll(e.target.value)} placeholder="me@gmail.com" className="w-56" />
              <Button size="sm" variant="ghost" loading={busy === "ca"} onClick={() => post({ kind: "catchAll", to: catchAll.trim() || null }, catchAll.trim() ? "나머지 주소도 받게 했어요." : "나머지 주소 받기를 껐어요.", "ca")}>{catchAll.trim() ? "적용" : "끄기"}</Button>
            </div>
          </div>
        )}
      </Fold>
      <Fold title="메일 보내기" sub={`${name} 주소로 보내요. 하루 200통까지예요.`}>
        {!m.data.sending.ready ? (
          <Button loading={busy === "su"} onClick={() => post({ kind: "setupSend" }, "메일 보내기를 켰어요.", "su")}>메일 보내기 켜기</Button>
        ) : (
          <div className="space-y-2">
            <div className="grid gap-2 sm:grid-cols-2">
              <div className="flex items-center gap-1"><Input value={msg.fromLocal} onChange={(e) => setMsg({ ...msg, fromLocal: e.target.value })} className="w-32" /><span className="truncate text-sm text-muted">@{name}</span></div>
              <Input value={msg.fromName} onChange={(e) => setMsg({ ...msg, fromName: e.target.value })} placeholder="보내는 이름 (선택)" />
            </div>
            <Input value={msg.to} onChange={(e) => setMsg({ ...msg, to: e.target.value })} placeholder="받는 사람 (쉼표로 여러 명)" />
            <Input value={msg.subject} onChange={(e) => setMsg({ ...msg, subject: e.target.value })} placeholder="제목" />
            <textarea value={msg.text} onChange={(e) => setMsg({ ...msg, text: e.target.value })} rows={6} placeholder="내용" className="w-full rounded-xl border border-line bg-white/[0.03] px-3 py-2 text-sm outline-none focus:border-accent" />
            <Button loading={busy === "send"} disabled={!msg.to || !msg.subject || !msg.text} onClick={() => post({ kind: "send", ...msg, fromName: msg.fromName || undefined }, "보냈어요.", "send").then(() => setMsg({ ...msg, to: "", subject: "", text: "" }))}>보내기</Button>
            {m.data.sending.sent.length > 0 && (
              <ul className="mt-4 divide-y divide-line text-sm">
                {m.data.sending.sent.map((x) => <li key={x.id} className="flex gap-3 py-1.5"><span className="w-32 shrink-0 text-xs text-muted">{dt(x.createdAt)}</span><span className="min-w-0 flex-1 truncate">{x.subject}</span><span className="truncate text-xs text-muted">{x.to}</span></li>)}
              </ul>
            )}
          </div>
        )}
      </Fold>
    </>
  );
}

type Stats = { days: { date: string; requests: number; cached: number; bytes: number; threats: number; visitors: number; pageViews: number }[]; countries: { code: string; requests: number }[]; error: string | null };
function Analytics({ id }: { id: string }) {
  const a = useApi<Stats>(`/api/zones/${id}/analytics`);
  const [hover, setHover] = useState<number | null>(null);
  useEffect(() => setHover(null), [a.data]);
  if (!a.data) return <Loading error={a.error} />;
  const d = a.data.days;
  const sum = (k: keyof Stats["days"][number]) => d.reduce((x, y) => x + Number(y[k]), 0);
  const max = Math.max(1, ...d.map((x) => x.requests));
  const gb = (b: number) => (b > 1e9 ? `${(b / 1e9).toFixed(1)}GB` : `${(b / 1e6).toFixed(1)}MB`);
  const total = sum("requests");
  return (
    <>
      <div className="stagger grid gap-3 sm:grid-cols-4">
        {[["요청", total.toLocaleString()], ["방문자", sum("visitors").toLocaleString()], ["캐시로 응답", total ? `${Math.round((sum("cached") / total) * 100)}%` : "-"], ["막은 위협", sum("threats").toLocaleString()]].map(([l, v]) => (
          <div key={l} className="rounded-2xl border border-line bg-white/[0.03] p-4"><div className="text-xs text-muted">{l} (7일)</div><div className="mt-1 text-2xl font-extrabold">{v}</div></div>
        ))}
      </div>
      <Box title="일별 요청" sub={a.data.error ? `통계를 일부 못 가져왔어요: ${a.data.error}` : `전송량 ${gb(sum("bytes"))}`}>
        {d.length === 0 ? <p className="text-sm text-muted">아직 데이터가 없어요.</p> : (
          <div className="flex h-40 items-end gap-2">
            {d.map((x, i) => (
              <div key={x.date} className="flex flex-1 flex-col items-center gap-1" onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
                <span className={cx("text-[10px] text-muted transition", hover === i ? "opacity-100" : "opacity-0")}>{x.requests.toLocaleString()}</span>
                <div className="w-full rounded-t-md bg-accent/70 transition-[height] duration-700" style={{ height: `${(x.requests / max) * 120}px` }} />
                <span className="text-[10px] text-muted">{x.date.slice(5)}</span>
              </div>
            ))}
          </div>
        )}
      </Box>
      {a.data.countries.length > 0 && (
        <Box title="나라별 요청">
          <ul className="space-y-2 text-sm">{a.data.countries.map((c) => <li key={c.code} className="flex items-center gap-3"><span className="w-10 font-mono">{c.code}</span><div className="h-2 flex-1 rounded-full bg-line"><div className="h-2 rounded-full bg-accent" style={{ width: `${(c.requests / (a.data!.countries[0]!.requests || 1)) * 100}%` }} /></div><span className="w-20 text-right text-muted">{c.requests.toLocaleString()}</span></li>)}</ul>
        </Box>
      )}
    </>
  );
}
