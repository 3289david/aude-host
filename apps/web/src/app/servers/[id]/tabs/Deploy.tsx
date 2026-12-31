"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { api, dt } from "@/lib/api";
import { Button, Card, Input, Field, Select, Loading, useApi, useAction, Toggle, Table, StatusBadge, Modal, Copy, ask } from "@/components/ui";
import { Fold, Folds } from "@/components/Fold";
import { noun, type TabProps } from "../types";

type Git = { apiBase: string; connected: boolean; githubLogin: string | null; config: { repo: string; branch: string; buildCommand: string | null; deployPath: string; autoDeploy: boolean; webhookUrl: string } | null; repos: { fullName: string; private: boolean; defaultBranch: string }[] | null };
type Dep = { id: string; commitSha: string; commitMsg: string | null; trigger: string; status: string; createdAt: string; backupRef: string | null };

export function Deploy({ s }: TabProps) {
  const git = useApi<Git>(`/api/servers/${s.id}/git?repos=1`);
  const deps = useApi<Dep[]>(`/api/servers/${s.id}/deployments`);
  // 버튼 없이 10초마다 알아서 새로 불러온다
  useEffect(() => { const t = setInterval(() => void deps.reload(), 10_000); return () => clearInterval(t); }, [deps.reload]);
  const [f, setF] = useState({ repo: "", branch: "", buildCommand: "", deployPath: "/", autoDeploy: true });
  const [branches, setBranches] = useState<string[]>([]);
  const [logId, setLogId] = useState<string | null>(null);
  const { busy, run } = useAction();
  useEffect(() => { const c = git.data?.config; if (c) setF({ repo: c.repo, branch: c.branch, buildCommand: c.buildCommand ?? "", deployPath: c.deployPath, autoDeploy: c.autoDeploy }); }, [git.data?.config]);
  useEffect(() => { if (!f.repo) return; void api<{ branches: string[] }>(`/api/servers/${s.id}/git?branchesFor=${encodeURIComponent(f.repo)}`).then((r) => setBranches(r.branches)).catch(() => setBranches([])); }, [f.repo, s.id]);
  if (!git.data) return <Loading error={git.error} />;
  const g = git.data;

  return (
    <div className="space-y-5">
      <Card title="GitHub 연동">
        {!g.connected ? <div className="text-sm"><p className="text-muted">GitHub 계정을 연결하면 저장소의 코드를 {noun(s)}에 바로 올릴 수 있어요.</p><a href="/api/auth/github" className="mt-3 inline-block rounded-lg bg-brand px-4 py-2 font-semibold text-white">GitHub 연결</a></div> : (
          <div className="space-y-3">
            <p className="text-sm text-muted">연결된 계정: <b className="text-white">{g.githubLogin}</b></p>
            <div className="grid gap-3 md:grid-cols-2">
              <Field label="저장소"><Select value={f.repo} onChange={(e) => { const r = g.repos?.find((x) => x.fullName === e.target.value); setF({ ...f, repo: e.target.value, branch: r?.defaultBranch ?? "" }); }}><option value="">선택...</option>{g.repos?.map((r) => <option key={r.fullName} value={r.fullName}>{r.fullName}{r.private ? " (비공개)" : ""}</option>)}</Select></Field>
              <Field label="브랜치"><Select value={f.branch} onChange={(e) => setF({ ...f, branch: e.target.value })}>{branches.map((b) => <option key={b}>{b}</option>)}{!branches.includes(f.branch) && f.branch && <option>{f.branch}</option>}</Select></Field>
              <Field label="배포 경로" hint="저장소의 코드를 넣을 폴더"><Input value={f.deployPath} onChange={(e) => setF({ ...f, deployPath: e.target.value })} className="font-mono" /></Field>
              {s.backend === "LXC" && <Field label="빌드 명령"><Input value={f.buildCommand} onChange={(e) => setF({ ...f, buildCommand: e.target.value })} className="font-mono" placeholder="npm ci && npm run build" /></Field>}
            </div>
            <Toggle checked={f.autoDeploy} onChange={(v) => setF({ ...f, autoDeploy: v })} label="GitHub에 올리면 자동으로 배포하기" />
            <div className="flex gap-2">
              <Button disabled={!f.repo || !f.branch} loading={busy === "save"} onClick={() => run("save", async () => { const r = await api<{ webhook: string }>(`/api/servers/${s.id}/git`, { method: "PUT", body: { ...f, buildCommand: f.buildCommand || null } }); await git.reload(); if (r.webhook !== "registered") throw new Error(r.webhook); }, "저장했어요.")}>저장</Button>
              {g.config && <Button variant="subtle" loading={busy === "deploy"} onClick={() => run("deploy", async () => { const r = await api<{ id: string }>(`/api/servers/${s.id}/deployments`, { method: "POST" }); setLogId(r.id); await deps.reload(); })}>지금 배포</Button>}
              {g.config && <Button variant="ghost" onClick={() => run("unlink", async () => { await api(`/api/servers/${s.id}/git`, { method: "DELETE" }); await git.reload(); }, "연결을 해제했어요.")}>연결 해제</Button>}
            </div>
            {g.config && <p className="text-xs text-muted">웹훅 주소: <span className="font-mono">{g.config.webhookUrl}</span> <Copy text={g.config.webhookUrl} /></p>}
          </div>
        )}
      </Card>
      {(g.config || (deps.data?.length ?? 0) > 0) && <Card title="배포 기록">
        <Table head={["커밋", "메시지", "방법", "상태", "시각", ""]} rows={(deps.data ?? []).map((d) => [
          <span key="c" className="font-mono text-xs">{d.commitSha.slice(0, 7)}</span>, <span key="m" className="line-clamp-1">{d.commitMsg}</span>, d.trigger, <StatusBadge key="s" s={d.status} />, dt(d.createdAt),
          <span key="a" className="flex justify-end gap-2 text-xs"><button className="text-brand2" onClick={async () => setLogId(d.id)}>로그</button>{d.backupRef && d.status !== "ROLLED_BACK" && <button className="text-warn" onClick={async () => { if (await ask.confirm("이 배포 직전 백업으로 되돌릴까요?")) void run("rb", async () => { await api(`/api/servers/${s.id}/deployments/${d.id}`, { method: "POST" }); await deps.reload(); }, "롤백했어요."); }}>롤백</button>}</span>,
        ])} empty="배포 기록이 없어요." />
      </Card>}
      <ApiTokens serverId={s.id} apiBase={git.data?.apiBase ?? ""} />
      <Modal open={!!logId} onClose={() => { setLogId(null); void deps.reload(); }} title="배포 로그">{logId && <LogStream serverId={s.id} id={logId} />}</Modal>
    </div>
  );
}

function LogStream({ serverId, id }: { serverId: string; id: string }) {
  const [text, setText] = useState("");
  const [done, setDone] = useState<string | null>(null);
  const ref = useRef<HTMLPreElement>(null);
  useEffect(() => {
    const es = new EventSource(`/api/servers/${serverId}/deployments/${id}/stream`);
    es.onmessage = (e) => setText((t) => t + (JSON.parse(e.data) as { chunk: string }).chunk);
    es.addEventListener("done", (e) => { setDone((JSON.parse((e as MessageEvent).data) as { status: string }).status); es.close(); });
    es.onerror = () => es.close();
    return () => es.close();
  }, [serverId, id]);
  useEffect(() => { ref.current?.scrollTo(0, ref.current.scrollHeight); }, [text]);
  return <div><pre ref={ref} className="h-96 overflow-auto rounded bg-bg p-3 font-mono text-xs">{text || "대기 중..."}</pre>{done && <div className="mt-2"><StatusBadge s={done} /></div>}</div>;
}

function ApiTokens({ serverId, apiBase }: { serverId: string; apiBase: string }) {
  return (
    <Folds><Fold title="API로 배포하기" sub="개발자를 위한 기능이에요." button="보기">
      <pre className="mt-3 overflow-auto rounded bg-panel2 p-3 font-mono text-xs">{`curl -X POST ${apiBase}/v1/servers/${serverId}/deploy \\\n  -H "Authorization: Bearer $AUDE_TOKEN"`}</pre>
      <Link href="/account#tokens" className="mt-2 inline-block text-sm text-brand2">토큰 관리</Link> · <Link href="/docs/api" target="_blank" className="text-sm text-brand2">API 문서</Link>
    </Fold></Folds>
  );
}
