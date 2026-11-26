"use client";
import { useState } from "react";
import { api, dt } from "@/lib/api";
import { Button, Card, Input, Field, Select, Toggle, useApi, useAction, Copy, Table, Badge } from "@/components/ui";
import type { TabProps } from "../types";

type Hook = { id: string; url: string; events: string[] };
type EnvGroup = { id: string; name: string; vars: Record<string, string> };
type Sftp = { kind: "sftp" | "ssh"; host: string | null; port: number | null; username: string | null; note: string };

export function Settings({ s, reload }: TabProps) {
  const { busy, run } = useAction();
  const patch = (body: Record<string, unknown>, msg = "저장했습니다.") => run("patch", async () => { await api(`/api/servers/${s.id}`, { method: "PATCH", body }); await reload(); }, msg);
  const [name, setName] = useState(s.name);
  const [mmsg, setMmsg] = useState(s.maintenanceMsg ?? "");
  const [invite, setInvite] = useState(s.discordInvite ?? "");
  const [hc, setHc] = useState({ type: s.healthcheck.type ?? "", target: s.healthcheck.target ?? "", autoRestart: s.healthcheck.autoRestart });
  const origin = typeof window !== "undefined" ? location.origin : "";

  return (
    <div className="space-y-5">
      <Card title="일반">
        <Field label="서버 이름"><div className="flex gap-2"><Input value={name} onChange={(e) => setName(e.target.value)} /><Button onClick={() => patch({ name })}>저장</Button></div></Field>
        <div className="mt-4 space-y-3">
          <Toggle checked={s.maintenance} onChange={(v) => patch({ maintenance: v }, v ? "유지보수 모드를 켰습니다." : "유지보수 모드를 껐습니다.")} label="유지보수 모드 (멤버의 시작 차단, 상태 페이지에 표시)" />
          <div className="flex gap-2"><Input value={mmsg} onChange={(e) => setMmsg(e.target.value)} placeholder="유지보수 안내 문구" /><Button variant="subtle" onClick={() => patch({ maintenanceMsg: mmsg || null })}>저장</Button></div>
          {(s.category === "APP" || s.category === "GENERAL") && <Toggle checked={s.staticMode} onChange={(v) => patch({ staticMode: v })} label="정적 파일 서버 모드 (템플릿이 정적 서버를 지원할 때)" />}
        </div>
      </Card>
      <Card title="자동화">
        <Toggle checked={s.autoRestartCrash} onChange={(v) => patch({ autoRestartCrash: v })} label="크래시 감지 시 자동 재시작" />
        <div className="mt-5 space-y-3">
          <div className="text-sm font-medium">헬스체크</div>
          <div className="grid gap-2 md:grid-cols-[110px_1fr]">
            <Select value={hc.type} onChange={(e) => setHc({ ...hc, type: e.target.value })}><option value="">끄기</option><option value="TCP">TCP</option><option value="HTTP">HTTP</option></Select>
            <Input value={hc.target} onChange={(e) => setHc({ ...hc, target: e.target.value })} placeholder={hc.type === "HTTP" ? "https://app.example.com/health" : "host:port"} className="font-mono" />
          </div>
          <Toggle checked={hc.autoRestart} onChange={(v) => setHc({ ...hc, autoRestart: v })} label="3회 연속 실패 시 자동 재시작" />
          <div className="flex items-center gap-3"><Button onClick={() => patch({ healthcheck: { type: hc.type || null, target: hc.target || null, autoRestart: hc.autoRestart } })}>저장</Button>{s.healthcheck.lastAt && <span className="text-xs text-muted">마지막 확인 {dt(s.healthcheck.lastAt)} · {s.healthcheck.lastOk ? <Badge tone="ok">정상</Badge> : <Badge tone="bad">실패</Badge>}</span>}</div>
        </div>
      </Card>
      <Card title="공개 상태 페이지">
        <Toggle checked={s.statusPublic} onChange={(v) => patch({ statusPublic: v })} label="상태 페이지 공개" />
        {s.statusPublic && s.statusSlug && (
          <div className="mt-4 space-y-2 text-sm">
            <div>페이지: <a className="text-brand2" href={`/status/${s.statusSlug}`} target="_blank">{origin}/status/{s.statusSlug}</a> <Copy text={`${origin}/status/${s.statusSlug}`} /></div>
            <div className="flex items-center gap-2">배지: <img src={`/api/badge/${s.statusSlug}`} alt="status" /> <Copy text={`![status](${origin}/api/badge/${s.statusSlug})`} /></div>
            <p className="text-xs text-muted">가동률은 헬스체크 기록으로 계산합니다.</p>
          </div>
        )}
      </Card>
      <Card title="디스코드 초대 카드">
        <div className="flex gap-2"><Input value={invite} onChange={(e) => setInvite(e.target.value)} placeholder="https://discord.gg/xxxx" /><Button onClick={() => patch({ discordInvite: invite || null })}>저장</Button></div>
        <p className="mt-2 text-xs text-muted">상태 페이지에 디스코드 참여 버튼으로 표시됩니다.</p>
      </Card>
      <Webhooks serverId={s.id} />
      <EnvGroups serverId={s.id} show={s.backend === "PTERODACTYL"} />
      <Access s={s} busy={busy} run={run} />
    </div>
  );
}

function Webhooks({ serverId }: { serverId: string }) {
  const d = useApi<{ webhooks: Hook[]; events: string[] }>(`/api/servers/${serverId}/webhooks`);
  const [url, setUrl] = useState("");
  const [ev, setEv] = useState<string[]>(["*"]);
  const { run } = useAction();
  return (
    <Card title="알림 웹훅">
      <p className="mb-3 text-xs text-muted">서버 이벤트를 외부 주소로 보냅니다. 디스코드 웹훅 주소도 사용할 수 있습니다. 서명: X-Aude-Signature (HMAC-SHA256)</p>
      <div className="flex gap-2"><Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://..." /><Button disabled={!url} onClick={() => run("add", async () => { await api(`/api/servers/${serverId}/webhooks`, { body: { url, events: ev } }); setUrl(""); await d.reload(); }, "추가했습니다.")}>추가</Button></div>
      <div className="mt-2 flex flex-wrap gap-1.5">{d.data?.events.map((e) => <button key={e} onClick={() => setEv(ev.includes(e) ? ev.filter((x) => x !== e) : [...ev, e])} className={`rounded px-2 py-0.5 text-xs ${ev.includes(e) ? "bg-brand text-white" : "bg-line text-muted"}`}>{e}</button>)}</div>
      <div className="mt-4"><Table head={["주소", "이벤트", ""]} rows={(d.data?.webhooks ?? []).map((h) => [<span key="u" className="line-clamp-1 break-all font-mono text-xs">{h.url}</span>, <span key="e" className="text-xs">{h.events.join(", ")}</span>, <span key="a" className="flex gap-2 text-xs"><button className="text-brand2" onClick={() => run("t", async () => { const r = await api<{ ok: boolean; status: number }>(`/api/servers/${serverId}/webhooks/${h.id}`, { method: "POST" }); if (!r.ok) throw new Error(`응답 ${r.status}`); }, "테스트 전송 성공")}>테스트</button><button className="text-bad" onClick={() => run("d", async () => { await api(`/api/servers/${serverId}/webhooks/${h.id}`, { method: "DELETE" }); await d.reload(); })}>삭제</button></span>])} empty="웹훅이 없습니다." /></div>
    </Card>
  );
}

function EnvGroups({ serverId, show }: { serverId: string; show: boolean }) {
  const all = useApi<EnvGroup[]>(show ? "/api/env-groups" : null);
  const linked = useApi<{ id: string }[]>(show ? `/api/servers/${serverId}/env-groups` : null);
  const { run } = useAction();
  if (!show) return null;
  return (
    <Card title="환경변수 그룹">
      <p className="mb-3 text-xs text-muted">계정 설정에서 만든 그룹을 연결하면, 이 서버 템플릿에 있는 같은 이름의 변수에 값이 적용됩니다.</p>
      {(all.data ?? []).length === 0 ? <p className="text-sm text-muted">그룹이 없습니다. <a href="/account#env" className="text-brand2">만들기</a></p> : all.data!.map((g) => {
        const on = !!linked.data?.some((l) => l.id === g.id);
        return <div key={g.id} className="flex items-center justify-between py-1.5 text-sm"><span>{g.name} <span className="text-xs text-muted">{Object.keys(g.vars).join(", ")}</span></span><Toggle checked={on} label="" onChange={(v) => run("l", async () => { const r = await api<{ skipped?: string[] }>(`/api/servers/${serverId}/env-groups`, { body: { groupId: g.id, linked: v } }); await linked.reload(); if (r.skipped?.length) throw new Error(`템플릿에 없는 변수는 건너뜀: ${r.skipped.join(", ")}`); }, v ? "연결했습니다." : "해제했습니다.")} /></div>;
      })}
    </Card>
  );
}

function Access({ s, busy, run }: { s: TabProps["s"]; busy: string | null; run: ReturnType<typeof useAction>["run"] }) {
  const sftp = useApi<Sftp>(s.permissions["files.read"] ? `/api/servers/${s.id}/sftp` : null);
  const [pw, setPw] = useState("");
  const [creds, setCreds] = useState<{ user: string; password: string; port: number } | null>(null);
  const [code, setCode] = useState<{ command: string } | null>(null);
  return (
    <Card title="SFTP · SSH 접속">
      {sftp.data && (
        <div className="space-y-1 font-mono text-xs">
          <div>{sftp.data.kind.toUpperCase()} {sftp.data.host ?? "-"}:{sftp.data.port ?? "-"}</div>
          <div>사용자 {sftp.data.username ?? "-"} {sftp.data.username && <Copy text={sftp.data.username} />}</div>
          <p className="font-sans text-muted">{sftp.data.note}</p>
        </div>
      )}
      {s.backend === "PTERODACTYL" ? (
        <div className="mt-3 flex gap-2"><Input type="password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder="새 SFTP 비밀번호 (8자 이상)" /><Button disabled={pw.length < 8} loading={busy === "pw"} onClick={() => run("pw", async () => { await api(`/api/servers/${s.id}/sftp`, { body: { password: pw } }); setPw(""); }, "SFTP 비밀번호를 설정했습니다.")}>설정</Button></div>
      ) : (
        <div className="mt-3"><Button loading={busy === "ssh"} onClick={() => run("ssh", async () => setCreds(await api(`/api/servers/${s.id}/sftp`, { body: {} })))}>SSH 계정 생성 / 비밀번호 재발급</Button>{creds && <div className="mt-2 rounded bg-panel2 p-2 font-mono text-xs">user {creds.user} · password {creds.password} <Copy text={creds.password} /> · port {creds.port}<div className="font-sans text-warn">비밀번호는 지금 한 번만 표시됩니다.</div></div>}</div>
      )}
      {s.permissions["console.write"] && (
        <div className="mt-5 border-t border-line pt-4">
          <div className="text-sm font-medium">SSH 게이트웨이 (1회용 코드)</div>
          <p className="text-xs text-muted">터미널에서 아래 명령으로 이 서버 콘솔에 접속합니다. 코드는 5분간 한 번만 쓸 수 있습니다.</p>
          <Button size="sm" className="mt-2" onClick={() => run("code", async () => setCode(await api(`/api/servers/${s.id}/ssh-code`, { method: "POST" })))}>코드 발급</Button>
          {code && <div className="mt-2 rounded bg-panel2 p-2 font-mono text-xs">{code.command} <Copy text={code.command} /></div>}
        </div>
      )}
    </Card>
  );
}
