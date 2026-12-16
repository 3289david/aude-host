"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { api, dt } from "@/lib/api";
import { navTo } from "@/components/TopLoader";
import { Button, Copy, Loading, Select, toast, useApi, useAction, ask, cx } from "@/components/ui";
import { Name, Tile } from "../../Tile";

type V = { id: string; name: string; expiresAt: string; txt: { name: string; value: string }; cname: { name: string; value: string }; ns: string | null; mails: string[]; sentTo: string | null };
type M = "txt" | "cname" | "mail" | "ns";
const Row = ({ label, value }: { label: string; value: string }) => <div><div className="mb-1 text-xs text-muted">{label}</div><div className="flex items-center gap-3 rounded-xl bg-black/40 px-4 py-3 font-mono text-sm"><span className="min-w-0 flex-1 break-all">{value}</span><Copy text={value} /></div></div>;

/** 가진 도메인 연결의 첫 단계: 정말 주인인지 확인한다 */
export function Verify({ id }: { id: string }) {
  const router = useRouter(), d = useApi<V>(`/api/domain-claims/${id}`), { busy, run } = useAction(), [m, setM] = useState<M>("txt"), [to, setTo] = useState(""), [quiet, setQuiet] = useState(false), going = useRef(false);
  const check = async (method: M, loud: boolean) => {
    if (going.current) return; going.current = true;
    try { const r = await api<{ zoneId: string | null }>(`/api/domain-claims/${id}`, { body: { do: "check", method } }); if (r.zoneId) { toast.ok("소유를 확인했어요."); navTo(router, `/domains/${r.zoneId}`); return; } if (loud) toast.err("아직 보이지 않아요. 방금 넣었다면 몇 분 뒤에 다시 눌러 주세요."); }
    catch (e) { if (loud) toast.err(e); else setQuiet(true); } finally { going.current = false; }
  };
  const latest = useRef(check); latest.current = check;
  // 화면을 열어 두면 30초마다 알아서 확인한다
  useEffect(() => { if (!d.data || m === "mail" || quiet) return; const t = setInterval(() => { if (!document.hidden) void latest.current(m, false); }, 30_000); return () => clearInterval(t); }, [d.data, m, quiet]);
  if (!d.data) return <Loading error={d.error} />;
  const v = d.data, mail = to || v.mails[0]!, methods: [M, string, string][] = [["txt", "TXT 레코드", "가장 쉬워요"], ["cname", "CNAME 레코드", "TXT를 못 쓸 때"], ["mail", "이메일", "도메인 메일이 있을 때"], ...(v.ns ? [["ns", "1회용 네임서버", "DNS를 못 고칠 때"] as [M, string, string]] : [])];
  return (
    <div className="mx-auto max-w-3xl">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/img/domains/verify.webp" alt="" className="float-right hidden h-32 sm:block" />
      <div className="flex min-h-32 items-center gap-4"><Tile name={v.name} big /><div className="min-w-0"><h1 className="truncate text-2xl md:text-3xl"><Name d={v.name} /></h1><p className="text-sm text-muted">이 도메인의 주인인지 확인할게요.</p></div></div>
      <div role="radiogroup" aria-label="확인 방법" className="clear-both mt-2 grid grid-cols-2 gap-2 md:grid-cols-4">{methods.map(([k, l, s]) => <button key={k} type="button" role="radio" aria-checked={m === k} onClick={() => { setM(k); setQuiet(false); }} className={cx("rounded-2xl border p-4 text-left transition", m === k ? "border-accent bg-accent/15" : "border-line hover:border-white/30")}><span className="block font-bold">{l}</span><span className="text-xs text-muted">{s}</span></button>)}</div>
      <section key={m} className="pop-in mt-4 space-y-5 rounded-3xl border border-line bg-white/[0.02] p-6">
        {(m === "txt" || m === "cname") && <>
          <p>지금 DNS를 관리하는 곳(가비아, 후이즈, 카페24 등)에서 아래 레코드를 하나 넣어 주세요.</p>
          <div className="grid gap-4"><Row label="종류" value={m === "txt" ? "TXT" : "CNAME"} /><Row label="이름 (호스트)" value={v[m].name.slice(0, -(v.name.length + 1))} /><Row label={m === "txt" ? "값" : "값 (연결할 도메인)"} value={v[m].value} /></div>
          <p className="text-sm text-muted">전체 이름을 적는 곳이라면 <span className="break-all font-mono text-white/80">{v[m].name}</span> 을 넣어 주세요. 확인이 끝나면 지워도 돼요.</p>
        </>}
        {m === "ns" && v.ns && <>
          <p>도메인을 산 곳의 네임서버 설정에서, 쓰던 네임서버는 그대로 두고 이 주소를 하나 더 넣어 주세요.</p>
          <Row label="1회용 네임서버" value={v.ns} />
          <p className="text-sm text-muted">내 계정에만 쓰는 주소이고 한 번 확인하면 끝나요. 확인한 뒤에는 바로 지워 주세요. 남겨 두면 접속이 느려질 수 있어요.</p>
        </>}
        {m === "mail" && <>
          <p>도메인 관리자 주소로 승인 링크를 보내요.</p>
          <div className="flex flex-wrap gap-2"><Select aria-label="받을 주소" className="sm:!w-80" value={mail} onChange={(e) => setTo(e.target.value)}>{v.mails.map((x) => <option key={x} value={x}>{x}</option>)}</Select><Button loading={busy === "mail"} onClick={() => void run("mail", async () => { await api(`/api/domain-claims/${id}`, { body: { do: "mail", to: mail } }); await d.reload(); }, "승인 메일을 보냈어요.")}>메일 보내기</Button></div>
          {v.sentTo && <p role="status" className="rounded-2xl border border-ok/40 bg-ok/10 p-4 text-sm">{v.sentTo} 로 보냈어요. 메일에서 승인하면 내 도메인에 나타나요. 링크는 1시간 동안 쓸 수 있어요.</p>}
        </>}
        {m !== "mail" && <div className="flex flex-wrap items-center gap-4 border-t border-line pt-5"><Button loading={busy === "check"} onClick={() => void run("check", () => check(m, true))}>확인하기</Button>{!quiet && <span className="flex items-center gap-2 text-sm text-muted"><i className="h-2 w-2 animate-pulse rounded-full bg-accent" />30초마다 자동으로 확인하고 있어요</span>}</div>}
      </section>
      <div className="mt-4 flex justify-between text-sm text-muted"><span>{dt(v.expiresAt)}까지 확인해 주세요.</span><button className="hover:text-bad" onClick={() => void (async () => { if (await ask.confirm(`${v.name} 연결을 그만둘까요?`)) await run("drop", async () => { await api(`/api/domain-claims/${id}`, { method: "DELETE" }); navTo(router, "/domains"); }); })()}>그만두기</button></div>
    </div>
  );
}
