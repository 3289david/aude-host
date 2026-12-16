"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, dt } from "@/lib/api";
import { Button, Copy, Loading, Select, Toggle, useApi, useAction, ask, cx } from "@/components/ui";
import { CodeBox } from "@/components/CodeBox";
import { guide, TOOLS } from "../../guide";
import { size } from "../../size";

export type Info = { name: string; public: boolean; cors: { origins: string[] }[]; expireDays: number | null; createdAt: string; files: number; bytes: number; endpoint: string };
export const Panel = ({ title, sub, actions, children }: { title: string; sub?: string; actions?: React.ReactNode; children?: React.ReactNode }) => (
  <section className="overflow-hidden rounded-2xl border border-line bg-white/[0.02]"><header className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4"><div><h2 className="font-bold">{title}</h2>{sub && <p className="mt-0.5 text-sm text-muted">{sub}</p>}</div>{actions}</header><div className="p-5">{children}</div></section>
);
/** 이름표와 값. copy 면 복사 버튼을 붙인다 */
export const Facts = ({ items }: { items: [label: string, value: string, copy?: boolean][] }) => (
  <dl className="grid gap-x-8 gap-y-5 sm:grid-cols-2 lg:grid-cols-3">{items.map(([l, v, c]) => <div key={l} className="min-w-0"><dt className="text-xs text-muted">{l}</dt><dd className="mt-1 flex items-center gap-3 text-sm"><span className={cx("min-w-0 break-all", c && "font-mono text-[13px]")}>{v}</span>{c && <Copy text={v} />}</dd></div>)}</dl>
);
const save = (bucket: string, p: Record<string, unknown>) => api("/api/storage", { body: { do: "set", bucket, ...p } });
const DAYS = [1, 7, 30, 90, 365];

export function Properties({ bucket }: { bucket: string }) {
  const router = useRouter(), d = useApi<Info>(`/api/storage?s=info&bucket=${bucket}`), { busy, run } = useAction();
  if (!d.data) return <Loading error={d.error} />;
  const b = d.data;
  const expire = async (v: string) => { if (!v || await ask.confirm(`올린 지 ${v}일이 지난 객체를 지울까요? 이미 지난 객체도 지워져요.`)) await run("ex", async () => { await save(bucket, { expireDays: v ? Number(v) : null }); await d.reload(); }, "저장했어요."); };
  const drop = async () => { if ((await ask.prompt(`안의 객체까지 모두 지워져요. 버킷 이름을 적어 주세요: ${bucket}`, "", { ok: "지우기" })) === bucket) await run("drop", async () => { await api("/api/storage", { body: { do: "drop", bucket } }); router.push("/storage"); }, "지웠어요."); };
  return (
    <div className="space-y-5">
      <Panel title="버킷 개요"><Facts items={[["S3 URI", `s3://${b.name}`, true], ["엔드포인트", b.endpoint, true], ["리전", "auto"], ["객체", `${b.files.toLocaleString()}개`], ["크기", size(b.bytes)], ["만든 날", dt(b.createdAt)]]} /></Panel>
      <Panel title="수명 주기 규칙" sub="오래된 객체를 자동으로 지워요." actions={<Select aria-label="자동 삭제" className="!w-44" disabled={busy === "ex"} value={String(b.expireDays ?? "")} onChange={(e) => void expire(e.target.value)}>{[["", "지우지 않기"], ...[...new Set([...DAYS, ...(b.expireDays ? [b.expireDays] : [])])].sort((x, y) => x - y).map((n) => [String(n), `${n}일 뒤 지우기`])].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select>}>
        <p className="text-sm text-muted">{b.expireDays ? `올린 지 ${b.expireDays}일이 지난 객체를 지우고 있어요.` : "정해 둔 규칙이 없어요."}</p>
      </Panel>
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-bad/30 px-5 py-4"><div><h2 className="font-bold">버킷 지우기</h2><p className="mt-0.5 text-sm text-muted">안의 객체도 함께 지워지고 되돌릴 수 없어요.</p></div><Button variant="danger" loading={busy === "drop"} onClick={() => void drop()}>지우기</Button></section>
    </div>
  );
}

export function Permissions({ bucket }: { bucket: string }) {
  const d = useApi<Info>(`/api/storage?s=info&bucket=${bucket}`), { busy, run } = useAction(), [text, setText] = useState<string | null>(null);
  if (!d.data) return <Loading error={d.error} />;
  const b = d.data, cors = text ?? b.cors.flatMap((c) => c.origins).join("\n");
  const open = async (v: boolean) => { if (!v || await ask.confirm("버킷 안의 객체를 누구나 읽을 수 있게 할까요?")) await run("pub", async () => { await save(bucket, { public: v }); await d.reload(); }, v ? "공개했어요." : "비공개로 바꿨어요."); };
  return (
    <div className="space-y-5">
      <Panel title="공개 접근" sub={b.public ? "주소를 아는 사람은 누구나 객체를 읽을 수 있어요." : "액세스 키나 공유 링크가 있어야 읽을 수 있어요."} actions={<Toggle checked={b.public} disabled={busy === "pub"} onChange={(v) => void open(v)} label={b.public ? "공개" : "비공개"} />}><Facts items={[["객체 URL", `${b.endpoint}/${b.name}/객체_이름`, true]]} /></Panel>
      <Panel title="CORS" sub="다른 웹사이트의 JavaScript가 이 버킷을 쓸 수 있게 해요. 한 줄에 주소 하나씩 적어요.">
        <form onSubmit={(e) => { e.preventDefault(); void run("cors", async () => { await save(bucket, { origins: cors.split(/\s+/).filter(Boolean) }); setText(null); await d.reload(); }, "저장했어요."); }}><textarea aria-label="허용할 주소" rows={4} value={cors} onChange={(e) => setText(e.target.value)} placeholder="https://example.com" className="w-full rounded-xl border border-line bg-black/30 px-4 py-3 font-mono text-[13px] outline-none focus:border-accent" /><Button className="mt-3" loading={busy === "cors"} disabled={text === null}>저장</Button></form>
      </Panel>
      <Panel title="액세스 키" sub="키마다 쓸 수 있는 버킷과 권한을 정해요." actions={<Link href="/storage/keys" className="rounded-full border border-line px-5 py-2.5 text-sm font-semibold transition hover:border-white/40">키 관리</Link>}><p className="text-sm text-muted">읽기만 되는 키나 이 버킷에만 쓰는 키를 만들 수 있어요.</p></Panel>
    </div>
  );
}

export function Connect({ bucket, endpoint }: { bucket: string; endpoint: string }) {
  const [tool, setTool] = useState<(typeof TOOLS)[number]>("AWS CLI");
  return (
    <Panel title="프로그램에서 쓰기" actions={<Link href="/storage/keys" className="rounded-full border border-line px-5 py-2.5 text-sm font-semibold transition hover:border-white/40">액세스 키 만들기</Link>}>
      <div className="no-bar flex gap-1 overflow-x-auto">{TOOLS.map((t) => <button key={t} aria-pressed={tool === t} onClick={() => setTool(t)} className={cx("shrink-0 rounded-full px-4 py-2 text-sm font-semibold transition", tool === t ? "bg-white text-[#05060a]" : "text-muted hover:text-white")}>{t}</button>)}</div>
      <CodeBox lang={tool} code={guide(tool, endpoint, "액세스_키", "비밀_키", bucket)} />
    </Panel>
  );
}
