"use client";
import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Care, DnsTools } from "./Care";
import { api, dt } from "@/lib/api";
import { navTo } from "@/components/TopLoader";
import { Button, Input, Loading, useApi, useAction, Badge, Toggle, Copy, cx, ask, Select } from "@/components/ui";
import { STATUS } from "../DomainList";

type Extras = {
  firewall?: { blockIps?: string[]; allowIps?: string[]; blockCountries?: string[]; challengeCountries?: string[]; blockPaths?: string[] };
  rateLimit?: { on: boolean; path: string; requests: number; action: "block" | "managed_challenge" };
  redirects?: { from: string; to: string; code: 301 | 302 }[];
  protect?: boolean; dnssec?: "on";
  monitor?: { on: boolean; path?: string; lastOk?: boolean; lastAt?: string; lastMs?: number; lastStatus?: number };
};
type Zone = { id: string; name: string; status: string; nameServers: string[]; purchased: boolean; workspaceId: string | null; ownerId: string; expiresAt: string | null; extras: Extras };
type Rec = { id: string; type: string; name: string; content: string; proxied: boolean; proxiable: boolean; ttl: number; priority?: number };
type Tab = "overview" | "care" | "dns" | "security" | "speed" | "redirects" | "mail" | "analytics";

const TABS: [Tab, string][] = [["overview", "개요"], ["care", "등록 · 보호"], ["dns", "DNS"], ["security", "보안"], ["speed", "속도 · SSL"], ["redirects", "리디렉션"], ["mail", "메일"], ["analytics", "통계"]];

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
  const want = useSearchParams().get("tab");
  const [tab, setTab] = useState<Tab>(TABS.find(([k]) => k === want)?.[0] ?? "overview");
  if (!z.data) return <Loading error={z.error} />;
  const d = z.data;
  const [label, tone] = STATUS[d.status] ?? [d.status, "warn"];
  const ready = d.status === "ACTIVE";
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1"><div className="truncate font-mono text-2xl font-extrabold">{d.name}</div><div className="mt-1"><Badge tone={tone}>{label}</Badge></div></div>
      </div>
      <div className="no-bar -mx-1 flex gap-1 overflow-x-auto px-1">
        {TABS.map(([k, l]) => <button key={k} onClick={() => setTab(k)} className={cx("shrink-0 rounded-full px-4 py-2 text-sm font-semibold transition", tab === k ? "bg-white text-[#05060a]" : "text-muted hover:bg-white/5 hover:text-white")}>{l}</button>)}
      </div>
      <div key={tab} className="tab-in-r space-y-5">
        {tab === "overview" && <Overview z={d} reload={z.reload} home={home} />}
        {tab === "care" && <Care id={id} name={d.name} />}
        {!["overview", "care", "dns"].includes(tab) && !ready && <p className="rounded-2xl border border-warn/40 bg-warn/10 p-4 text-sm">네임서버를 바꾼 뒤에 쓸 수 있어요.</p>}
        {tab === "dns" && <Dns id={id} name={d.name} live={ready} locked={!!d.extras.protect} />}
        {ready && tab === "security" && <Security z={d} reload={z.reload} />}
        {ready && tab === "speed" && <Speed id={id} />}
        {ready && tab === "redirects" && <Redirects z={d} reload={z.reload} />}
        {ready && tab === "mail" && <Mail id={id} name={d.name} />}
        {ready && tab === "analytics" && <Analytics id={id} />}
      </div>
    </div>
  );
}

function Overview({ z, reload, home }: { z: Zone; reload: () => Promise<unknown>; home: string }) {
  const router = useRouter();
  const { busy, run } = useAction();
  const wss = useApi<{ id: string; name: string }[]>("/api/workspaces");
  const m = z.extras.monitor;
  return (
    <>
      {z.status === "REGISTERING" && <Box title="도메인 등록 처리 중" sub="1~2 영업일 안에 끝나고, 메일로 알려 드려요.">{null}</Box>}
      <Box title="네임서버" sub={z.status === "ACTIVE" ? "연결됐어요." : "도메인을 산 곳에서 아래 두 개로 바꿔 주세요. 하루까지 걸려요."}
        actions={z.status !== "ACTIVE" && <Button variant="ghost" loading={busy === "chk"} onClick={() => run("chk", async () => { const r = await api<Zone>(`/api/zones/${z.id}`, { method: "POST" }); await reload(); return r; }, "다시 확인했어요.")}>다시 확인</Button>}>
        <div className="grid gap-2 sm:grid-cols-2">
          {z.nameServers.map((ns) => <div key={ns} className="flex items-center gap-2 rounded-xl bg-black/30 px-3 py-2.5 font-mono text-sm"><span className="min-w-0 flex-1 truncate">{ns}</span><Copy text={ns} /></div>)}
          {z.nameServers.length === 0 && <p className="text-sm text-muted">네임서버를 준비하고 있어요.</p>}
        </div>
      </Box>
      <Box title="상태 확인" sub="5분마다 확인하고, 멈추면 메일로 알려 드려요.">
        <div className="flex flex-wrap items-center gap-4">
          <Toggle checked={!!m?.on} onChange={(v) => void run("mon", async () => { await api(`/api/zones/${z.id}/security`, { method: "PUT", body: { kind: "monitor", on: v, path: m?.path ?? "/" } }); await reload(); }, v ? "상태 확인을 켰어요." : "상태 확인을 껐어요.")} label="사이트 상태 확인" />
          {m?.lastAt && <span className="text-sm text-muted">마지막 확인 {dt(m.lastAt)} · {m.lastOk ? <span className="text-ok">정상 ({m.lastMs}ms)</span> : <span className="text-bad">응답 없음 ({m.lastStatus || "연결 실패"})</span>}</span>}
        </div>
      </Box>
      {(wss.data ?? []).length > 0 && (
        <Box title="워크스페이스" sub="옮기면 멤버도 관리할 수 있어요.">
          <Select aria-label="워크스페이스" className="!w-64" value={z.workspaceId ?? ""} onChange={(e) => void run("ws", async () => { await api(`/api/zones/${z.id}`, { method: "PATCH", body: { workspaceId: e.target.value || null } }); await reload(); }, "옮겼어요.")}>
            <option value="">내 개인 도메인</option>
            {wss.data!.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
          </Select>
        </Box>
      )}
      {!z.purchased && (
        <button className="text-sm text-muted hover:text-bad" onClick={() => void (async () => {
          if (!(await ask.confirm(`${z.name} 을(를) Audest 에서 뺄까요? DNS 레코드도 함께 지워져요. 네임서버를 원래대로 돌려 두세요.`))) return;
          await run("del", async () => { await api(`/api/zones/${z.id}`, { method: "DELETE" }); navTo(router, home); }, "뺐어요.");
        })()}>Audest 에서 이 도메인 빼기</button>
      )}
    </>
  );
}

const EMPTY = { type: "A", name: "", content: "", proxied: true, priority: 10, ttl: 1 };
const HINT: Record<string, string> = { A: "IPv4 주소", AAAA: "IPv6 주소", CNAME: "대상 도메인", MX: "메일 서버", SRV: "0 5 25565 play.example.com", CAA: "0 issue letsencrypt.org", NS: "네임서버" };
function Dns({ id, name, live, locked }: { id: string; name: string; live: boolean; locked: boolean }) {
  const list = useApi<Rec[]>(`/api/zones/${id}/records`);
  const { busy, run } = useAction();
  const [f, setF] = useState(EMPTY);
  const [edit, setEdit] = useState<string | null>(null);
  if (!list.data) return <Loading error={list.error} />;
  const proxiable = ["A", "AAAA", "CNAME"].includes(f.type);
  const save = () => run("save", async () => {
    await api(`/api/zones/${id}/records`, { method: edit ? "PUT" : "POST", body: { ...f, ttl: proxiable && f.proxied ? 1 : f.ttl, proxied: proxiable ? f.proxied : undefined, priority: f.type === "MX" ? f.priority : undefined, ...(edit ? { recordId: edit } : {}) } });
    setF(EMPTY); setEdit(null); await list.reload();
  }, edit ? "레코드를 고쳤어요." : "레코드를 넣었어요.");
  const short = (n: string) => (n === name ? "@" : n.replace(`.${name}`, ""));
  return (
    <>
    {locked && <p className="rounded-2xl border border-warn/40 bg-warn/10 p-4 text-sm">관리 잠금이 켜져 있어요. &apos;등록 · 보호&apos;에서 풀 수 있어요.</p>}
    {!locked && <DnsTools id={id} name={name} reload={list.reload} live={live} />}
    <Box title={`DNS 레코드 ${list.data.length}개`} sub="프록시를 켜면 서버 IP를 숨기고 공격을 막아요.">
      <div className="grid gap-2 rounded-2xl border border-line bg-white/[0.02] p-3 sm:grid-cols-[120px_1fr_2fr_auto]">
        <Select aria-label="레코드 종류" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}>{["A", "AAAA", "CNAME", "TXT", "MX", "SRV", "CAA", "NS"].map((t) => <option key={t}>{t}</option>)}</Select>
        <Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="이름 (@ 는 루트)" />
        <Input value={f.content} onChange={(e) => setF({ ...f, content: e.target.value })} placeholder={HINT[f.type] ?? "값"} />
        <Button loading={busy === "save"} disabled={!f.content.trim()} onClick={() => void save()}>{edit ? "고치기" : "넣기"}</Button>
        <div className="flex flex-wrap items-center gap-4 sm:col-span-4">
          {proxiable && <Toggle checked={f.proxied} onChange={(v) => setF({ ...f, proxied: v })} label="프록시 (IP 숨기기 · 공격 막기)" />}
          {f.type === "MX" && <label className="flex items-center gap-2 text-sm text-muted">우선순위 <input type="number" value={f.priority} onChange={(e) => setF({ ...f, priority: Number(e.target.value) })} className="w-20 rounded-lg border border-line bg-[#0d0f18] px-2 py-1 text-white" /></label>}
          <div className="flex items-center gap-3 text-sm text-muted">TTL <Select aria-label="TTL" className="!w-28 !py-1.5 text-white" value={f.ttl} disabled={proxiable && f.proxied} onChange={(e) => setF({ ...f, ttl: Number(e.target.value) })}>{[[1, "자동"], [60, "1분"], [300, "5분"], [3600, "1시간"], [86400, "하루"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select></div>
          {edit && <button className="text-sm text-muted" onClick={() => { setEdit(null); setF(EMPTY); }}>취소</button>}
        </div>
      </div>
      <ul className="mt-4 divide-y divide-line">
        {list.data.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center gap-3 py-2.5 text-sm">
            <span className="w-14 shrink-0 rounded-md bg-white/10 px-2 py-0.5 text-center font-mono text-xs">{r.type}</span>
            <span className="w-32 shrink-0 truncate font-mono">{short(r.name)}</span>
            <span className="min-w-0 flex-1 truncate font-mono text-muted">{r.type === "MX" ? `${r.priority} ` : ""}{r.content}</span>
            {r.proxiable && <span title={r.proxied ? "프록시 켜짐: IP 숨김" : "DNS 만"} className={cx("text-lg", r.proxied ? "text-[#f6821f]" : "text-white/30")}>☁</span>}
            <button className="text-xs text-muted hover:text-white" onClick={() => { setEdit(r.id); setF({ type: r.type, name: short(r.name), content: r.content, proxied: r.proxied, priority: r.priority ?? 10, ttl: [60, 300, 3600, 86400].includes(r.ttl) ? r.ttl : 1 }); }}>고치기</button>
            <button className="text-xs text-muted hover:text-bad" onClick={() => void (async () => { if (await ask.confirm(`${r.type} ${short(r.name)} 레코드를 지울까요?`)) await run(`d${r.id}`, async () => { await api(`/api/zones/${id}/records`, { method: "DELETE", body: { recordId: r.id } }); await list.reload(); }, "지웠어요."); })()}>지우기</button>
          </li>
        ))}
      </ul>
    </Box>
    </>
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
  const rl = z.extras.rateLimit ?? { on: false, path: "/", requests: 100, action: "managed_challenge" as const };
  const [r, setR] = useState(rl);
  if (!s.data) return <Loading error={s.error} />;
  const level = String(s.data.settings.security_level ?? "medium");
  const split = (x: string) => x.split(/[\s,]+/).map((y) => y.trim()).filter(Boolean);
  return (
    <>
      <Box title="공격 막기 (DDoS)" sub="프록시를 켠 레코드는 자동으로 막아요.">
        <div className="space-y-4">
          <Toggle checked={level === "under_attack"} onChange={(v) => void run("ua", async () => { await setKind(z.id, { kind: "underAttack", on: v }); await s.reload(); }, v ? "공격 대응 모드를 켰어요. 방문자는 잠깐 확인 화면을 봐요." : "공격 대응 모드를 껐어요.")} label="공격 대응 모드 (모든 방문자를 잠깐 확인)" />
          <Toggle checked={s.data.botFight} onChange={(v) => void run("bot", async () => { await setKind(z.id, { kind: "botFight", on: v }); await s.reload(); }, v ? "나쁜 봇 막기를 켰어요." : "나쁜 봇 막기를 껐어요.")} label="나쁜 봇 막기" />
          <div className="flex flex-wrap items-center gap-3 text-sm"><span className="w-28">보안 단계</span>
            <Select aria-label="보안 단계" className="!w-36" value={level === "under_attack" ? "high" : level} onChange={(e) => void run("lvl", async () => { await setKind(z.id, { kind: "setting", key: "security_level", value: e.target.value }); await s.reload(); }, "보안 단계를 바꿨어요.")}>
              {[["essentially_off", "거의 끔"], ["low", "낮음"], ["medium", "보통"], ["high", "높음"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </Select>
          </div>
        </div>
      </Box>
      <Box title="방화벽" sub="허용 IP는 다른 규칙보다 먼저 통과해요.">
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
      </Box>
      <Box title="요청 속도 제한" sub="같은 IP의 요청이 너무 많으면 막아요.">
        <div className="flex flex-wrap items-end gap-3">
          <Toggle checked={r.on} onChange={(v) => setR({ ...r, on: v })} label="켜기" />
          <label className="text-sm"><span className="block text-xs text-muted">경로</span><Input value={r.path} onChange={(e) => setR({ ...r, path: e.target.value })} className="w-40" /></label>
          <label className="text-sm"><span className="block text-xs text-muted">10초에 최대</span><Input type="number" value={r.requests} onChange={(e) => setR({ ...r, requests: Number(e.target.value) })} className="w-28" /></label>
          <Select aria-label="동작" className="!w-36" value={r.action} onChange={(e) => setR({ ...r, action: e.target.value as typeof r.action })}><option value="managed_challenge">확인 화면</option><option value="block">막기</option></Select>
          <Button loading={busy === "rl"} onClick={() => run("rl", async () => { await api(`/api/zones/${z.id}/security`, { method: "PUT", body: { kind: "rateLimit", ...r } }); await reload(); }, "속도 제한을 적용했어요.")}>적용</Button>
        </div>
      </Box>
      <Box title="DNSSEC" sub="가짜 주소로 빼돌리는 공격을 막아요.">
        <div className="space-y-3">
          <Toggle checked={z.extras.dnssec === "on"} onChange={(v) => void run("dnssec", async () => { if (!v && !z.purchased && !(await ask.confirm("도메인을 산 곳에서 DS 레코드를 먼저 지웠나요? 지우지 않고 끄면 이틀 뒤부터 사이트가 안 열려요."))) return; await setKind(z.id, { kind: "dnssec", on: v }); await Promise.all([s.reload(), reload()]); }, v ? "DNSSEC 를 켰어요." : "DNSSEC 를 끄고 있어요. 완전히 꺼지는 데 이틀이 걸려요.")} label="DNSSEC" />
          {z.extras.dnssec === "on" && s.data.dnssec.ds && !z.purchased && <div className="text-sm"><p className="text-muted">도메인을 산 곳에 아래 DS 레코드를 넣어 주세요.</p><div className="mt-1 flex items-center gap-2 rounded-xl bg-black/30 px-3 py-2 font-mono text-xs"><span className="min-w-0 flex-1 break-all">{s.data.dnssec.ds}</span><Copy text={s.data.dnssec.ds} /></div></div>}
        </div>
      </Box>
    </>
  );
}

function Speed({ id }: { id: string }) {
  const s = useSettings(id);
  const { busy, run } = useAction();
  const [files, setFiles] = useState("");
  if (!s.data) return <Loading error={s.error} />;
  const v = s.data.settings;
  const set = (key: string, value: string) => run(key, async () => { await setKind(id, { kind: "setting", key, value }); await s.reload(); }, "바꿨어요.");
  const on = (k: string) => v[k] === "on";
  const tog = (k: string, label: string) => <Toggle checked={on(k)} onChange={(x) => void set(k, x ? "on" : "off")} label={label} />;
  return (
    <>
      <Box title="SSL · HTTPS">
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3 text-sm"><span className="w-28">SSL 모드</span>
            <Select aria-label="SSL 모드" className="!w-64" value={String(v.ssl ?? "full")} onChange={(e) => void set("ssl", e.target.value)}>
              {[["off", "끔"], ["flexible", "유연 (서버에 인증서 없음)"], ["full", "전체 (서버 인증서 있음)"], ["strict", "엄격 (서버 인증서 검증)"]].map(([a, b]) => <option key={a} value={a}>{b}</option>)}
            </Select>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-sm"><span className="w-28">최소 TLS 버전</span>
            <Select aria-label="최소 TLS 버전" className="!w-28" value={String(v.min_tls_version ?? "1.2")} onChange={(e) => void set("min_tls_version", e.target.value)}>{["1.0", "1.1", "1.2", "1.3"].map((x) => <option key={x}>{x}</option>)}</Select>
          </div>
          {tog("always_use_https", "항상 HTTPS 로 보내기")}
          {tog("automatic_https_rewrites", "페이지 안의 http 주소를 https 로 고치기")}
          {tog("tls_1_3", "TLS 1.3")}
        </div>
      </Box>
      <Box title="속도">
        <div className="grid gap-4 sm:grid-cols-2">
          {tog("http3", "HTTP/3 (QUIC)")}{tog("brotli", "Brotli 압축")}{tog("early_hints", "Early Hints")}{tog("0rtt", "0-RTT 연결")}
          {tog("always_online", "서버가 꺼져도 저장된 페이지 보여 주기")}{tog("rocket_loader", "자바스크립트 나중에 불러오기 (Rocket Loader)")}
          {tog("ipv6", "IPv6")}{tog("websockets", "웹소켓")}{tog("email_obfuscation", "페이지의 이메일 주소 숨기기")}{tog("hotlink_protection", "다른 사이트의 이미지 퍼가기 막기")}
        </div>
      </Box>
      <Box title="캐시" sub="예전 화면이 보이면 비워 주세요.">
        <div className="space-y-3">
          {tog("development_mode", "개발 모드 (3시간 동안 캐시 끄기)")}
          <div className="flex flex-wrap gap-2">
            <Button variant="ghost" loading={busy === "purge"} onClick={() => run("purge", () => setKind(id, { kind: "purge" }), "캐시를 모두 비웠어요.")}>모두 비우기</Button>
          </div>
          <textarea value={files} onChange={(e) => setFiles(e.target.value)} rows={2} placeholder="특정 주소만 비우기 (한 줄에 하나, https:// 로)" className="w-full rounded-xl border border-line bg-white/[0.03] px-3 py-2 font-mono text-xs outline-none focus:border-accent" />
          <Button size="sm" variant="ghost" disabled={!files.trim()} loading={busy === "purgef"} onClick={() => run("purgef", () => setKind(id, { kind: "purge", files: files.split(/\s+/).filter(Boolean) }), "적은 주소의 캐시를 비웠어요.")}>적은 주소만 비우기</Button>
        </div>
      </Box>
    </>
  );
}

function Redirects({ z, reload }: { z: Zone; reload: () => Promise<unknown> }) {
  const { busy, run } = useAction();
  const [list, setList] = useState(z.extras.redirects ?? []);
  return (
    <Box title="리디렉션" sub={`${z.name} 의 주소를 다른 주소로 보내요. (10개까지)`}>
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
    </Box>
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
      <Box title="메일함" sub="Audest에서 바로 받고 답장해요."><a href="/domains/mail" className="inline-block rounded-full bg-white px-5 py-2.5 text-sm font-bold text-[#05060a] transition hover:-translate-y-px">메일함 열기</a></Box>
      <Box title="다른 메일 서비스" sub="필요한 DNS를 대신 넣어요."><div className="flex flex-wrap gap-2">{([["google", "Google Workspace"], ["microsoft", "Microsoft 365"], ["naver", "네이버웍스"], ["zoho", "Zoho Mail"]] as const).map(([k, l]) => <Button key={k} variant="ghost" loading={busy === k} onClick={() => void (async () => { if (await ask.confirm(`${l}(으)로 메일을 받을까요? 지금 쓰는 메일 받기(MX) 설정이 바뀌어요.`)) await run(k, async () => { await api("/api/mailbox", { body: { do: "provider", zoneId: id, id: k } }); await m.reload(); }, `${l} 설정을 넣었어요.`); })()}>{l}</Button>)}</div></Box>
      <Box title="메일 전달" sub={`hello@${name} 주소로 온 메일을 내 메일로 보내요.`}>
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
      </Box>
      <Box title="메일 보내기" sub={`${name} 주소로 보내요. 하루 200통까지예요.`}>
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
      </Box>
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
