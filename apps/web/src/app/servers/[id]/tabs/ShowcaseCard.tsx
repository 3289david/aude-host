"use client";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { Fold } from "@/components/Fold";
import { Button, Toggle, useApi, useAction, cx } from "@/components/ui";

type D = { on: boolean; description: string; tags: string[]; allTags: string[] };

/** 마크 서버: 서버 둘러보기(/showcase)에 올려서 새 사람을 모으기 */
export function ShowcaseCard({ serverId }: { serverId: string }) {
  const q = useApi<D>(`/api/servers/${serverId}/showcase`);
  const { busy, run } = useAction();
  const [desc, setDesc] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  useEffect(() => { if (q.data) { setDesc(q.data.description); setTags(q.data.tags); } }, [q.data]);
  if (!q.data) return null;
  const save = (on: boolean) => run("sc", async () => { await api(`/api/servers/${serverId}/showcase`, { method: "PUT", body: { on, description: desc, tags } }); await q.reload(); },
    on ? (q.data!.on ? "소개를 고쳤어요." : "서버 둘러보기에 올렸어요.") : "목록에서 내렸어요.");
  const toggle = (x: string) => setTags((v) => (v.includes(x) ? v.filter((y) => y !== x) : v.length >= 5 ? v : [...v, x]));
  return (
    <Fold title="서버 둘러보기" sub="같이 놀 사람을 모아요." value={q.data.on ? "올라가 있음" : "올리지 않음"}>
      <p className="mb-4 text-sm text-muted">켜면 <a href="/showcase" target="_blank" className="underline">서버 둘러보기</a> 페이지에 서버 이름 · 소개 · 접속 주소 · 지금 접속자 수가 보여요. 같이 놀 사람을 모을 때 좋아요.</p>
      <textarea value={desc} onChange={(e) => setDesc(e.target.value)} maxLength={200} rows={3} placeholder="어떤 서버인지 소개해 주세요 (예: 친구들이랑 하는 1.21 야생 서버, 누구나 환영해요)"
        className="w-full rounded-2xl border border-line bg-white/[0.03] px-4 py-3 text-sm outline-none focus:border-accent" />
      <div className="mt-3 flex flex-wrap gap-1.5">
        {q.data.allTags.map((x) => (
          <button key={x} onClick={() => toggle(x)} className={cx("rounded-full border px-3 py-1 text-sm transition", tags.includes(x) ? "border-accent bg-accent/20 text-white" : "border-line text-muted hover:text-white")}>{x}</button>
        ))}
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Toggle checked={q.data.on} onChange={(v) => void save(v)} label={q.data.on ? "목록에 올라가 있어요" : "목록에 올리기"} />
        {q.data.on && <Button size="sm" variant="subtle" loading={busy === "sc"} disabled={desc === q.data.description && tags.join() === q.data.tags.join()} onClick={() => void save(true)}>소개 저장</Button>}
      </div>
    </Fold>
  );
}
