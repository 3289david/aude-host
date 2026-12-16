"use client";
import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";
import { navTo } from "@/components/TopLoader";
import { Button, Input, Loading, Select, Modal, Field, Toggle, useApi, useAction, cx } from "@/components/ui";
import { Name, Tile } from "./Tile";

type Zone = { id: string; name: string; status: string; purchased: boolean; verifiedAt: string | null; workspaceId: string | null; expiresAt: string | null; autoRenew: boolean; extras: { customNs?: string[]; protect?: boolean; monitor?: { on: boolean; lastOk?: boolean; lastMs?: number } } };
export const STATUS: Record<string, [string, "ok" | "warn" | "brand" | "bad"]> = { ACTIVE: ["사용 중", "ok"], PENDING: ["네임서버 대기", "warn"], REGISTERING: ["등록 중", "brand"], FAILED: ["문제 있음", "bad"] };
const left = (z: Zone) => (z.expiresAt ? Math.ceil((Date.parse(z.expiresAt) - Date.now()) / 86_400_000) : null);
const soon = (z: Zone) => z.purchased && (left(z) ?? 999) <= 30;
const down = (z: Zone) => !!z.extras.monitor?.on && z.extras.monitor.lastOk === false;
const FILTERS: [string, string, (z: Zone) => boolean][] = [["all", "전체", () => true], ["wait", "연결 대기", (z) => z.status !== "ACTIVE" && !z.extras.customNs], ["soon", "곧 만료", soon], ["down", "응답 없음", down]];
function state(z: Zone): [string, string] {
  if (z.extras.customNs) return ["bg-white/40", "다른 네임서버 사용 중"];
  if (down(z)) return ["bg-bad", "사이트 응답 없음"];
  if (z.status === "ACTIVE") return ["bg-ok", z.extras.monitor?.on && z.extras.monitor.lastMs ? `정상 · ${z.extras.monitor.lastMs}ms` : "사용 중"];
  if (z.status === "REGISTERING") return ["bg-accent animate-pulse", "등록하고 있어요"];
  return z.status === "FAILED" ? ["bg-bad", "문제가 있어요"] : ["bg-warn animate-pulse", z.purchased || z.verifiedAt ? "네임서버를 바꿔 주세요" : "소유 확인이 필요해요"];
}

/** 내 도메인 관리. 사는 곳은 /domains/new */
export function DomainList() {
  const router = useRouter(), zones = useApi<Zone[]>("/api/zones?ws=1"), claims = useApi<{ id: string; name: string }[]>("/api/domain-claims"), { busy, run } = useAction();
  const [q, setQ] = useState(""), [sort, setSort] = useState("name"), [only, setOnly] = useState("all"), [add, setAdd] = useState(false), [f, setF] = useState({ name: "" });
  if (!zones.data) return <Loading error={zones.error} />;
  const all = zones.data, test = FILTERS.find(([k]) => k === only)![2];
  const list = all.filter((z) => test(z) && z.name.includes(q.trim().toLowerCase())).sort((a, b) => (sort === "name" ? a.name.localeCompare(b.name) : (left(a) ?? 1e9) - (left(b) ?? 1e9)));
  const connect = () => run("add", async () => { const r = await api<{ claimId: string }>("/api/zones", { body: { name: f.name } }); setAdd(false); navTo(router, `/domains/connect/${r.claimId}`); });
  const modal = (
    <Modal open={add} onClose={() => setAdd(false)} title="가진 도메인 연결">
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void connect(); }}>
        <Field label="도메인"><Input autoFocus value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="example.com" /></Field>
        <Button className="w-full" loading={busy === "add"} disabled={!f.name.includes(".")}>연결하기</Button>
      </form>
    </Modal>
  );

  const waiting = !!claims.data?.length && (
    <ul className="mb-4 space-y-2">{claims.data.map((c) => <li key={c.id} className="flex flex-wrap items-center gap-4 rounded-3xl border border-warn/30 bg-warn/[0.06] p-5"><Tile name={c.name} /><div className="min-w-0 flex-1"><Name d={c.name} className="block text-xl" /><div className="text-sm text-muted">소유 확인이 필요해요</div></div><Link href={`/domains/connect/${c.id}`} className="rounded-full bg-white px-4 py-2 text-sm font-bold text-[#05060a]">확인하기</Link></li>)}</ul>);

  if (!all.length) return (
    <div className="mx-auto max-w-5xl">
      {waiting}
      <div className="grid items-center gap-8 overflow-hidden rounded-[2rem] border border-line bg-[radial-gradient(80%_120%_at_100%_0%,rgba(139,107,255,.25),transparent_60%)] p-8 md:grid-cols-2 md:p-12">
        <div><h1 className="text-4xl font-extrabold leading-tight tracking-tight">첫 도메인을<br />만들어 보세요</h1><div className="mt-8 flex flex-wrap gap-3"><Link href="/domains/new" className="rounded-full bg-white px-6 py-3 font-bold text-[#05060a] transition hover:-translate-y-px">도메인 사기</Link><button onClick={() => setAdd(true)} className="rounded-full border border-white/20 px-6 py-3 font-semibold transition hover:bg-white/10">가진 도메인 연결</button></div></div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/img/domains/empty.webp" alt="" className="mx-auto w-full max-w-xs" />
      </div>
      {modal}
    </div>
  );

  return (
    <div className="mx-auto max-w-6xl">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4"><h1 className="text-3xl font-extrabold tracking-tight">내 도메인 <span className="text-muted">{all.length}</span></h1><div className="flex gap-2"><Button variant="ghost" onClick={() => setAdd(true)}>가진 도메인 연결</Button><Link href="/domains/new" className="rounded-full bg-white px-5 py-2.5 text-sm font-bold text-[#05060a] transition hover:-translate-y-px">도메인 사기</Link></div></div>
      {waiting}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {FILTERS.map(([k, l, t]) => {
          const n = all.filter(t).length;
          return (k === "all" || n > 0) && <button key={k} aria-pressed={only === k} onClick={() => setOnly(k)} className={cx("rounded-full border px-4 py-2 text-sm font-semibold transition", only === k ? "border-white bg-white text-[#05060a]" : k === "all" ? "border-line text-muted hover:text-white" : "border-warn/40 text-warn hover:bg-warn/10")}>{l}{k !== "all" && ` ${n}`}</button>;
        })}
        <div className="flex w-full gap-2 sm:ml-auto sm:w-auto"><Input aria-label="도메인 찾기" value={q} onChange={(e) => setQ(e.target.value)} placeholder="찾기" className="min-w-0 sm:!w-44" /><Select aria-label="순서" className="!w-36" value={sort} onChange={(e) => setSort(e.target.value)}><option value="name">이름순</option><option value="expire">만료일순</option></Select></div>
      </div>
      {!list.length ? <div className="rounded-3xl border border-dashed border-line p-14 text-center text-sm text-muted">찾는 도메인이 없어요.</div> : (
        <ul className="stagger space-y-3">
          {list.map((z) => {
            const n = left(z), wait = z.status === "PENDING" && !z.extras.customNs, [dot, text] = state(z);
            const go = wait ? [["", "연결하기"]] : soon(z) ? [["?tab=care", "연장하기"], ["?tab=dns", "DNS"]] : [["?tab=dns", "DNS"], ["?tab=security", "보안"]];
            return (
              <li key={z.id} className={cx("relative rounded-3xl border bg-white/[0.02] p-5 transition hover:bg-white/[0.04]", down(z) ? "border-bad/40" : wait ? "border-warn/30" : "border-line hover:border-white/20")}>
                <div className="flex flex-wrap items-center gap-x-5 gap-y-4">
                  <Tile name={z.name} />
                  <div className="min-w-0 flex-1 basis-48">
                    <Link href={`/domains/${z.id}`} className="block truncate text-xl after:absolute after:inset-0 after:rounded-3xl"><Name d={z.name} /></Link>
                    <div className="mt-0.5 flex items-center gap-2 text-sm text-muted"><i className={cx("h-2 w-2 shrink-0 rounded-full", dot)} />{text}{z.extras.protect && <span>· 잠금</span>}</div>
                  </div>
                  {z.purchased && n !== null && (
                    <div className="w-32 shrink-0"><div className={cx("text-sm", soon(z) ? "font-bold text-warn" : "text-muted")}>{n > 0 ? `${n}일 남음` : "만료됨"}</div><div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-line"><div className={cx("h-full rounded-full", soon(z) ? "bg-warn" : "bg-ok")} style={{ width: `${Math.max(3, Math.min(100, (n / 365) * 100))}%` }} /></div></div>
                  )}
                  {z.purchased && z.status !== "REGISTERING" && <div className="relative z-10"><Toggle checked={z.autoRenew} onChange={(v) => void run(z.id, async () => { await api(`/api/zones/${z.id}/care`, { body: { kind: "autoRenew", on: v } }); await zones.reload(); }, v ? "자동 연장을 켰어요." : "자동 연장을 껐어요.")} label="자동 연장" /></div>}
                  <div className="relative z-10 flex gap-1.5">{go.map(([t, l], i) => <Link key={l} href={`/domains/${z.id}${t}`} className={cx("rounded-full px-4 py-2 text-sm font-semibold transition", (wait || soon(z)) && i === 0 ? "bg-white text-[#05060a]" : "border border-line text-muted hover:border-white/40 hover:text-white")}>{l}</Link>)}</div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {modal}
    </div>
  );
}
