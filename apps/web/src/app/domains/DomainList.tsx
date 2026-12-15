"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { api, krw } from "@/lib/api";
import { navTo } from "@/components/TopLoader";
import { Button, Input, Loading, useApi, toast, Badge, cx } from "@/components/ui";

type Zone = { id: string; name: string; status: string; purchased: boolean; workspaceId: string | null; expiresAt: string | null };
type Check = { domain: string; status: "available" | "taken" | "unknown" | "added"; priceKrw: number | null };
type Ws = { id: string; name: string; role: string };

export const STATUS: Record<string, [string, "ok" | "warn" | "brand" | "bad"]> = {
  ACTIVE: ["사용 중", "ok"], PENDING: ["네임서버 변경 기다리는 중", "warn"], REGISTERING: ["등록 처리 중", "brand"], FAILED: ["문제 있음", "bad"],
};

export function DomainList() {
  const router = useRouter();
  const zones = useApi<Zone[]>("/api/zones");
  const wss = useApi<Ws[]>("/api/workspaces");
  const [tab, setTab] = useState<"buy" | "add">("buy");
  const first = useSearchParams().get("q") ?? "";
  const [q, setQ] = useState(first);
  const [found, setFound] = useState<Check[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [years, setYears] = useState(1);
  const [ws, setWs] = useState<string>("");

  const search = async () => {
    setBusy("search");
    try { const r = await api<{ results: Check[] }>(`/api/zones/search?q=${encodeURIComponent(q)}`); setFound(r.results); }
    catch (e) { toast.err(e); } finally { setBusy(null); }
  };
  // 소개 페이지에서 이름을 적고 왔으면 바로 찾아 준다
  useEffect(() => { if (first) void search(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const buy = async (domain: string) => {
    setBusy(domain);
    try {
      const r = await api<{ id: string; status: string }>("/api/orders", { body: { type: "DOMAIN", method: "GROBLE", payload: { domain, years, workspaceId: ws || undefined } } });
      window.location.href = `/orders/${r.id}`;
    } catch (e) { toast.err(e); } finally { setBusy(null); }
  };
  const add = async () => {
    setBusy("add");
    try { const z = await api<Zone>("/api/zones", { body: { name: q, workspaceId: ws || null } }); toast.ok("도메인을 넣었어요. 네임서버를 바꿔 주세요."); navTo(router, `/domains/${z.id}`); }
    catch (e) { toast.err(e); } finally { setBusy(null); }
  };

  if (!zones.data) return <Loading error={zones.error} />;

  return (
    <div className="mx-auto max-w-4xl space-y-8">
      <section className="rounded-3xl border border-line bg-white/[0.02] p-6">
        <div className="flex rounded-full border border-line bg-white/[0.03] p-1 text-sm sm:w-fit">
          {([["buy", "새 도메인 사기"], ["add", "가진 도메인 연결"]] as const).map(([k, l]) => (
            <button key={k} onClick={() => { setTab(k); setFound(null); }} className={cx("flex-1 whitespace-nowrap rounded-full px-4 py-2 font-semibold transition", tab === k ? "bg-white text-[#05060a]" : "text-muted hover:text-white")}>{l}</button>
          ))}
        </div>
        <p className="mt-4 text-sm text-muted">{tab === "buy" ? "원하는 이름을 적으면 .com · .kr · .co.kr 등 살 수 있는 도메인을 찾아 드려요. 산 도메인은 DNS 와 공격 막기가 바로 켜져 있어요." : "다른 곳에서 산 도메인을 연결해요. 네임서버만 바꾸면 DNS · 공격 막기 · 메일 전달을 Audest 에서 관리할 수 있어요."}</p>
        <form className="mt-4 flex gap-2" onSubmit={(e) => { e.preventDefault(); void (tab === "buy" ? search() : add()); }}>
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={tab === "buy" ? "mybrand" : "example.com"} />
          <Button loading={busy === "search" || busy === "add"} disabled={q.trim().length < 2}>{tab === "buy" ? "찾기" : "연결하기"}</Button>
        </form>
        {(wss.data ?? []).length > 0 && (
          <label className="mt-3 flex items-center gap-2 text-sm text-muted">넣을 곳
            <select value={ws} onChange={(e) => setWs(e.target.value)} className="rounded-lg border border-line bg-[#0d0f18] px-2 py-1 text-white">
              <option value="">내 개인 도메인</option>
              {wss.data!.map((w) => <option key={w.id} value={w.id}>{w.name} 워크스페이스</option>)}
            </select>
          </label>
        )}
        {tab === "buy" && found && (
          <div className="mt-5 space-y-2">
            <div className="flex items-center justify-end gap-2 text-sm text-muted">기간
              <select value={years} onChange={(e) => setYears(Number(e.target.value))} className="rounded-lg border border-line bg-[#0d0f18] px-2 py-1 text-white">{[1, 2, 3, 5].map((y) => <option key={y} value={y}>{y}년</option>)}</select>
            </div>
            <ul className="stagger space-y-2">
              {found.map((c) => (
                <li key={c.domain} className="flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-white/[0.02] px-4 py-3">
                  <span className="min-w-0 flex-1 font-mono font-semibold">{c.domain}</span>
                  {c.status === "available" && c.priceKrw !== null ? (
                    <>
                      <span className="text-sm text-[#c4b5fd]">{krw(c.priceKrw * years)} / {years}년</span>
                      <Button size="sm" loading={busy === c.domain} onClick={() => void buy(c.domain)}>사기</Button>
                    </>
                  ) : <Badge tone={c.status === "taken" ? "muted" : "warn"}>{c.status === "taken" ? "이미 사용 중" : c.status === "added" ? "이미 Audest 에 있음" : "확인할 수 없음"}</Badge>}
                </li>
              ))}
            </ul>
            <p className="pt-1 text-xs text-muted">결제가 끝나면 1~2 영업일 안에 등록돼요. 등록 상태는 이 화면에서 볼 수 있어요.</p>
          </div>
        )}
      </section>

      <section>
        <h2 className="mb-3 text-lg font-bold">내 도메인 {zones.data.length}개</h2>
        {zones.data.length === 0 ? <p className="text-sm text-muted">아직 없어요.</p> : (
          <ul className="stagger grid gap-3 sm:grid-cols-2">
            {zones.data.map((z) => {
              const [label, tone] = STATUS[z.status] ?? [z.status, "warn"];
              return (
                <li key={z.id}>
                  <Link href={`/domains/${z.id}`} className="flex items-center gap-3 rounded-2xl border border-line bg-white/[0.03] p-4 transition hover:-translate-y-0.5 hover:border-accent/50">
                    <span className="grid h-10 w-10 place-items-center rounded-xl bg-accent/20 font-mono text-sm font-black text-[#c4b5fd]">.{z.name.split(".").pop()}</span>
                    <span className="min-w-0 flex-1"><span className="block truncate font-bold">{z.name}</span><span className="text-xs text-muted">{z.purchased ? "Audest 에서 산 도메인" : "연결한 도메인"}{z.workspaceId ? " · 워크스페이스" : ""}{z.purchased && z.expiresAt ? ` · ${new Date(z.expiresAt).toLocaleDateString("ko-KR")} 만료` : ""}</span></span>
                    <Badge tone={tone}>{label}</Badge>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
