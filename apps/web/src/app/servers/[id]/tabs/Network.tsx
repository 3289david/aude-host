"use client";
import { useState } from "react";
import { api } from "@/lib/api";
import { Loading, useApi, useAction, Copy, ask, cx } from "@/components/ui";
import { Folds, Fold } from "@/components/Fold";
import { RowButton } from "@/components/FileIcon";
import type { TabProps } from "../types";

type Alloc = { id: number; ip: string; ip_alias: string | null; port: number; notes: string | null; is_default: boolean };
type Dom = { id: string; type: "SUBDOMAIN" | "CUSTOM"; hostname: string; sslStatus: string | null; verified: boolean };
type Net = { allocations: Alloc[]; domains: Dom[]; needsPort?: boolean; portStart: number | null; portCount: number | null; dedicatedIp: string | null };
const MAX_ADDR = 10;
type Rec = { type: string; name: string; value: string; port?: number; target?: string };

/** 주소: 기본은 이름.mine.pub. 이름을 바꾸거나 내 도메인을 붙일 수 있다. 포트는 고급에 */
export function Network({ s, buyDomain }: TabProps & { buyDomain: string }) {
  const net = useApi<Net>(`/api/servers/${s.id}/network`);
  const { busy, run } = useAction();
  const [renaming, setRenaming] = useState<string | null>(null);
  const [custom, setCustom] = useState("");
  const [recs, setRecs] = useState<{ host: string; list: Rec[] } | null>(null);
  const [extra, setExtra] = useState("");
  const [extraBase, setExtraBase] = useState("");
  const sites = useApi<{ bases: string[] }>("/api/sites");
  if (!net.data) return <Loading error={net.error} />;
  const d = net.data;
  const subs = d.domains.filter((x) => x.type === "SUBDOMAIN");
  const main = subs[0] ?? null;
  const customs = d.domains.filter((x) => x.type === "CUSTOM");
  const def = d.allocations.find((a) => a.is_default);
  const port = d.needsPort ? def?.port ?? d.portStart ?? undefined : undefined;
  const [name, base] = main ? [main.hostname.split(".")[0]!, main.hostname.split(".").slice(1).join(".")] : ["", "mine.pub"];

  const rename = () => run("rename", async () => {
    if (!main || !renaming) return;
    await api(`/api/servers/${s.id}/domains/${main.id}`, { method: "PATCH", body: { name: renaming } });
    setRenaming(null); await net.reload();
  }, "주소를 바꿨어요. 1~2분 뒤부터 새 주소로 들어와요.");
  const bases = sites.data?.bases ?? [], homeBase = bases.includes(base) ? base : bases[0] ?? base;
  const addSub = () => run("sub", async () => {
    const b = extraBase || homeBase;
    await api(`/api/servers/${s.id}/domains`, { body: { type: "SUBDOMAIN", name: b ? `${extra}.${b}` : extra } });
    setExtra(""); await net.reload();
  }, "주소를 만들었어요. 1~2분 뒤부터 들어올 수 있어요.");
  const addCustom = () => run("custom", async () => {
    const r = await api<{ records?: Rec[] }>(`/api/servers/${s.id}/domains`, { body: { type: "CUSTOM", name: custom.trim() } });
    setRecs({ host: custom.trim(), list: r.records ?? [] }); setCustom(""); await net.reload();
  }, "추가했어요. 아래 값을 도메인 회사 DNS 에 넣어 주세요.");

  return (
    <div className="space-y-5">
      {/* 기본 주소 */}
      <section className="rounded-3xl border border-line bg-[radial-gradient(70%_140%_at_0%_0%,rgba(139,107,255,.18),transparent)] p-4 md:p-6">
        <div className="flex items-center gap-2 text-sm font-semibold text-muted">서버 주소 <span className="rounded-full bg-accent/20 px-2 py-0.5 text-[11px] text-accent">기본</span></div>
        {main ? (
          renaming === null ? (
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <span className="font-mono text-2xl font-extrabold md:text-3xl">{main.hostname}{port ? <span className="text-muted">:{port}</span> : null}</span>
              <Copy text={port ? `${main.hostname}:${port}` : main.hostname} />
              {s.permissions.network && <RowButton icon="rename" onClick={() => setRenaming(name)}>이름 바꾸기</RowButton>}
            </div>
          ) : (
            <form className="mt-3 flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); void rename(); }}>
              <div className="flex items-center overflow-hidden rounded-2xl border border-white/20 bg-black/30 focus-within:border-accent">
                <input autoFocus value={renaming} onChange={(e) => setRenaming(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""))} maxLength={32}
                  className="w-44 bg-transparent px-4 py-3 font-mono text-lg font-bold outline-none" aria-label="새 이름" />
                <span className="pr-4 font-mono text-lg text-muted">.{base}</span>
              </div>
              <button disabled={renaming.length < 3 || busy === "rename"} className="rounded-full bg-white px-5 py-3 text-sm font-bold text-[#05060a] disabled:opacity-40">{busy === "rename" ? "바꾸는 중…" : "바꾸기"}</button>
              <button type="button" onClick={() => setRenaming(null)} className="rounded-full px-4 py-3 text-sm text-muted hover:text-white">취소</button>
              <p className="w-full text-xs text-muted">영문 소문자 · 숫자 · - 로 3자 이상. 바꾸면 옛 주소는 더 이상 쓸 수 없어요.</p>
            </form>
          )
        ) : <p className="mt-3 text-sm text-muted">주소를 만드는 중이에요. 잠시 뒤 새로고침해 주세요.</p>}
        <p className="mt-3 text-sm text-muted">{s.category === "DATABASE" ? "이 주소로 데이터베이스에 연결해요." : "이 주소로 서버에 접속해요."}</p>
      </section>

      {/* 접속 주소 더 만들기 (서버마다 10개까지) */}
      <section className="rounded-3xl border border-line bg-white/[0.02] p-4 md:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-bold">접속 주소 더 만들기</h2>
          <span className="text-sm text-muted">{subs.length} / {MAX_ADDR}</span>
        </div>
        <p className="mt-1 text-sm text-muted">서버 하나에 주소를 여러 개 연결할 수 있어요.</p>
        {s.permissions.network && subs.length < MAX_ADDR && (
          <form className="mt-4 flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); void addSub(); }}>
            <div className="flex min-w-0 flex-1 items-center overflow-hidden rounded-2xl border border-white/15 bg-black/30 focus-within:border-accent">
              <input value={extra} onChange={(e) => setExtra(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""))} maxLength={32} placeholder="새 이름" aria-label="새 주소 이름"
                className="min-w-0 flex-1 bg-transparent px-4 py-3 font-mono outline-none" />
              <span className="pr-4 font-mono text-muted">.{extraBase || homeBase}</span>
            </div>
            <button disabled={extra.length < 3 || busy === "sub"} className="rounded-full bg-white px-5 py-3 text-sm font-bold text-[#05060a] disabled:opacity-40">{busy === "sub" ? "만드는 중…" : "추가하기"}</button>
            {bases.length > 1 && (
              <div className="flex w-full flex-wrap gap-1">
                {bases.map((b) => <button key={b} type="button" onClick={() => setExtraBase(b)} className={cx("rounded-full px-3 py-1.5 font-mono text-xs font-semibold transition", (extraBase || homeBase) === b ? "bg-white text-[#05060a]" : "border border-white/15 text-white/75 hover:border-white/40")}>.{b}</button>)}
              </div>
            )}
          </form>
        )}
        {subs.length > 1 && (
          <div className="mt-4 divide-y divide-line">
            {subs.slice(1).map((x) => (
              <div key={x.id} className="flex flex-wrap items-center gap-2 py-3"><span className="min-w-0 flex-1 basis-48 break-all font-mono text-sm font-semibold">{x.hostname}</span><Copy text={x.hostname} />
                {s.permissions.network && <RowButton icon="trash" tone="bad" onClick={async () => { if (await ask.confirm(`${x.hostname} 을(를) 지울까요?`)) void run(x.id, async () => { await api(`/api/servers/${s.id}/domains/${x.id}`, { method: "DELETE" }); await net.reload(); }, "지웠어요."); }}>지우기</RowButton>}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 내 도메인 */}
      <section className="rounded-3xl border border-line bg-white/[0.02] p-4 md:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div><h2 className="text-lg font-bold">내 도메인으로 쓰기</h2><p className="mt-1 text-sm text-muted">갖고 있는 도메인을 이 서버에 붙여요.</p></div>
          <a href={buyDomain} className="rounded-full border border-white/20 px-5 py-2.5 text-sm font-bold transition hover:border-white/50">도메인 구매하기</a>
        </div>
        {s.permissions.network && (
          <form className="mt-4 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); if (custom.includes(".")) void addCustom(); }}>
            <input value={custom} onChange={(e) => setCustom(e.target.value.trim())} placeholder={s.category === "MINECRAFT" ? "play.mycraft.kr" : s.category === "DATABASE" ? "db.example.kr" : "app.example.kr"}
              className="min-w-0 flex-1 rounded-2xl border border-white/15 bg-black/30 px-4 py-3 font-mono outline-none focus:border-accent" />
            <button disabled={!custom.includes(".") || busy === "custom"} className="rounded-full bg-white px-5 py-3 text-sm font-bold text-[#05060a] disabled:opacity-40">{busy === "custom" ? "추가하는 중…" : "연결하기"}</button>
          </form>
        )}
        {recs && recs.list.length > 0 && (
          <div className="mt-4 rounded-2xl border border-accent/40 bg-accent/10 p-4 text-sm">
            <div className="font-bold">{recs.host} 의 DNS 에 이렇게 넣어 주세요</div>
            <div className="mt-3 space-y-2">
              {recs.list.map((r, i) => (
                <div key={i} className="grid grid-cols-[56px_1fr] items-center gap-2 rounded-xl bg-black/30 px-3 py-2 font-mono text-xs sm:grid-cols-[56px_1fr_1fr]">
                  <b>{r.type}</b>
                  <span className="flex items-center gap-1 truncate">{r.name}<Copy text={r.name} /></span>
                  <span className="flex items-center gap-1 truncate">{r.type === "SRV" ? `${r.target} : ${r.port}` : r.value}<Copy text={r.type === "SRV" ? String(r.target ?? r.value) : r.value} /></span>
                </div>
              ))}
            </div>
            <p className="mt-2 text-xs text-muted">넣은 뒤 아래에서 "연결 확인"을 눌러 주세요. 보통 몇 분이면 돼요.</p>
          </div>
        )}
        {customs.length > 0 && (
          <div className="mt-4 divide-y divide-line">
            {customs.map((x) => (
              <div key={x.id} className="flex flex-wrap items-center gap-3 py-3">
                <i className={cx("h-2.5 w-2.5 rounded-full", x.verified ? "bg-ok" : "bg-warn")} />
                <span className="min-w-0 flex-1 break-all font-mono font-semibold max-sm:basis-[calc(100%-2rem)]">{x.hostname}</span>
                <span className={cx("rounded-full px-2.5 py-0.5 text-xs font-semibold", x.verified ? "bg-ok/15 text-ok" : "bg-warn/15 text-warn")}>{x.verified ? "연결됨" : "확인 기다리는 중"}</span>
                {s.permissions.network && <>
                  {!x.verified && <RowButton icon="refresh" onClick={() => run(x.id, async () => { await api(`/api/servers/${s.id}/domains/${x.id}`, { method: "POST" }); await net.reload(); })}>연결 확인</RowButton>}
                  <RowButton icon="trash" tone="bad" onClick={async () => { if (await ask.confirm(`${x.hostname} 연결을 끊을까요?`)) void run(x.id, async () => { await api(`/api/servers/${s.id}/domains/${x.id}`, { method: "DELETE" }); await net.reload(); }, "끊었어요."); }}>끊기</RowButton>
                </>}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 포트 (고급) */}
      <Folds>
        <Fold title="포트" sub="보통은 건드리지 않아도 돼요." value={s.backend === "LXC" ? (d.portStart ? `${d.portStart} ~ ${d.portStart + (d.portCount ?? 0) - 1}` : "없음") : `${d.allocations.length}개`} button="보기">
          {s.backend === "LXC" ? (
            <div className="space-y-3 text-sm">
              {d.portStart ? <p>서버 안에서 <b className="font-mono">{d.portStart} ~ {d.portStart + (d.portCount ?? 0) - 1}</b> 번 포트로 열면 바로 접속돼요. (TCP · UDP)</p> : <p className="text-muted">열린 포트가 없어요.</p>}
              {d.dedicatedIp && <p className="text-muted">전용 IP: <span className="font-mono">{d.dedicatedIp}</span></p>}
            </div>
          ) : (
            <div className="space-y-2">
              {d.allocations.map((a) => (
                <div key={a.id} className="flex flex-wrap items-center gap-2 rounded-2xl border border-line px-4 py-2.5">
                  <span className="font-mono font-bold">{a.port}</span>
                  {a.is_default && <span className="rounded-full bg-accent/20 px-2 py-0.5 text-[11px] font-semibold text-accent">기본 포트</span>}
                  <input defaultValue={a.notes ?? ""} className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-white/30" placeholder="메모 (예: 음성 채팅)" onBlur={(e) => { if (e.target.value !== (a.notes ?? "")) void run("note", () => api(`/api/servers/${s.id}/network/allocations/${a.id}`, { body: { notes: e.target.value } })); }} />
                  {!a.is_default && <>
                    <RowButton icon="up" onClick={() => run("p", async () => { await api(`/api/servers/${s.id}/network/allocations/${a.id}`, { body: { primary: true } }); await net.reload(); })}>기본으로</RowButton>
                    <RowButton icon="trash" tone="bad" onClick={() => run("d", async () => { await api(`/api/servers/${s.id}/network/allocations/${a.id}`, { method: "DELETE" }); await net.reload(); })}>삭제</RowButton>
                  </>}
                </div>
              ))}
              <div className="flex justify-end pt-1">
                <RowButton icon="plus" tone="accent" disabled={d.allocations.length >= s.limits.allocations || busy === "add"} onClick={() => run("add", async () => { await api(`/api/servers/${s.id}/network`, { method: "POST" }); await net.reload(); }, "포트를 추가했어요.")}>포트 추가 ({d.allocations.length}/{s.limits.allocations})</RowButton>
              </div>
            </div>
          )}
        </Fold>
      </Folds>
    </div>
  );
}
