"use client";
import { useState } from "react";
import { api, dt } from "@/lib/api";
import { Button, Card, Input, Field, Select, Toggle, useApi, useAction, Copy, Badge, cx } from "@/components/ui";
import type { TabProps } from "../types";
import { Schedules } from "./Schedules";

type Hook = { id: string; url: string; events: string[] };
type Sftp = { kind: "sftp" | "ssh"; host: string | null; port: number | null; username: string | null; note: string };

function usePatch({ s, reload }: TabProps) {
  const { busy, run } = useAction();
  const patch = (body: Record<string, unknown>, msg = "저장했어요.") => run("patch", async () => { await api(`/api/servers/${s.id}`, { method: "PATCH", body }); await reload(); }, msg);
  return { busy, run, patch };
}

/** 일반: 이름 · 유지보수 · 정적 파일 모드 */
export function General(p: TabProps) {
  const { s } = p;
  const { patch } = usePatch(p);
  const [name, setName] = useState(s.name);
  const [mmsg, setMmsg] = useState(s.maintenanceMsg ?? "");
  return (
    <div className="space-y-5">
      <Card title="서버 이름">
        <div className="flex gap-2"><Input value={name} onChange={(e) => setName(e.target.value)} /><Button disabled={!name.trim() || name === s.name} onClick={() => patch({ name })}>저장</Button></div>
      </Card>
      <Card title="유지보수 모드">
        <Toggle checked={s.maintenance} onChange={(v) => patch({ maintenance: v }, v ? "유지보수 모드를 켰어요." : "유지보수 모드를 껐어요.")} label="켜면 함께 관리하는 사람은 서버를 켤 수 없고, 상태 페이지에 안내가 떠요" />
        <div className="mt-4 flex gap-2"><Input value={mmsg} onChange={(e) => setMmsg(e.target.value)} placeholder="안내 문구 (예: 업데이트 중이에요, 30분 뒤에 열려요)" /><Button variant="subtle" onClick={() => patch({ maintenanceMsg: mmsg || null })}>저장</Button></div>
      </Card>
      {(s.category === "APP" || s.category === "GENERAL") && (
        <Card title="정적 파일 서버">
          <Toggle checked={s.staticMode} onChange={(v) => patch({ staticMode: v })} label="HTML · CSS · JS 파일을 그대로 보여 주는 모드" />
        </Card>
      )}
    </div>
  );
}

/** 자동화: 크래시 재시작 · 헬스체크 · 알림 웹훅 · 예약 작업 */
export function Automation(p: TabProps) {
  const { s } = p;
  const { patch } = usePatch(p);
  const [hc, setHc] = useState({ type: s.healthcheck.type ?? "", target: s.healthcheck.target ?? "", autoRestart: s.healthcheck.autoRestart });
  const canSet = s.permissions.settings;
  const canSchedule = s.permissions.schedules && s.backend === "PTERODACTYL";
  return (
    <div className="space-y-5">
      {canSet && <>
      <Card title="꺼지면 다시 켜기">
        <Toggle checked={s.autoRestartCrash} onChange={(v) => patch({ autoRestartCrash: v })} label="서버가 갑자기 꺼지면 자동으로 다시 켜요" />
      </Card>
      <Card title="헬스체크" actions={s.healthcheck.lastAt ? <span className="text-xs text-muted">{dt(s.healthcheck.lastAt)} · {s.healthcheck.lastOk ? <Badge tone="ok">정상</Badge> : <Badge tone="bad">실패</Badge>}</span> : undefined}>
        <p className="mb-3 text-sm text-muted">1분마다 주소에 접속해 살아 있는지 확인해요. 상태 페이지 가동률도 이걸로 계산해요.</p>
        <div className="grid gap-2 md:grid-cols-[120px_1fr]">
          <Select value={hc.type} onChange={(e) => setHc({ ...hc, type: e.target.value })}><option value="">끄기</option><option value="TCP">TCP</option><option value="HTTP">HTTP</option></Select>
          <Input value={hc.target} disabled={!hc.type} onChange={(e) => setHc({ ...hc, target: e.target.value })} placeholder={hc.type === "HTTP" ? "https://app.example.com/health" : "host:port"} className="font-mono" />
        </div>
        <div className="mt-4"><Toggle checked={hc.autoRestart} onChange={(v) => setHc({ ...hc, autoRestart: v })} label="3번 연속 실패하면 다시 켜기" /></div>
        <Button className="mt-4" onClick={() => patch({ healthcheck: { type: hc.type || null, target: hc.target || null, autoRestart: hc.autoRestart } })}>저장</Button>
      </Card>
      <Webhooks serverId={s.id} />
      </>}
      {canSchedule && (
        <div className={cx(canSet && "border-t border-line pt-8")}>
          <h2 className="mb-1 text-xl font-bold">예약 작업</h2>
          <p className="mb-5 text-sm text-muted">정한 시간마다 재시작 · 백업 · 명령어를 자동으로 실행해요.</p>
          <Schedules {...p} />
        </div>
      )}
    </div>
  );
}

/** 상태 페이지: 공개 · 배지 · 디스코드 초대 */
export function StatusPage(p: TabProps) {
  const { s } = p;
  const { patch } = usePatch(p);
  const [invite, setInvite] = useState(s.discordInvite ?? "");
  const origin = typeof window !== "undefined" ? location.origin : "";
  const url = s.statusSlug ? `${origin}/status/${s.statusSlug}` : "";
  return (
    <div className="space-y-5">
      <Card title="공개 상태 페이지">
        <Toggle checked={s.statusPublic} onChange={(v) => patch({ statusPublic: v }, v ? "상태 페이지를 공개했어요." : "상태 페이지를 닫았어요.")} label="누구나 서버가 켜져 있는지 볼 수 있는 페이지" />
        {s.statusPublic && s.statusSlug && (
          <div className="mt-5 space-y-3 text-sm">
            <div className="flex items-center gap-3 rounded-2xl bg-white/[0.04] px-4 py-3"><a className="min-w-0 flex-1 truncate font-mono text-accent hover:underline" href={`/status/${s.statusSlug}`} target="_blank">{url}</a><Copy text={url} /></div>
            <div className="flex items-center gap-3 rounded-2xl bg-white/[0.04] px-4 py-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/api/badge/${s.statusSlug}`} alt="상태 배지" /><span className="flex-1 text-muted">README 에 붙이는 배지</span><Copy text={`![status](${origin}/api/badge/${s.statusSlug})`} />
            </div>
          </div>
        )}
      </Card>
      <Card title="디스코드 참여 버튼">
        <div className="flex gap-2"><Input value={invite} onChange={(e) => setInvite(e.target.value)} placeholder="https://discord.gg/xxxx" /><Button onClick={() => patch({ discordInvite: invite || null })}>저장</Button></div>
        <p className="mt-2 text-xs text-muted">상태 페이지에 디스코드 참여 버튼이 생겨요.</p>
      </Card>
    </div>
  );
}

function Webhooks({ serverId }: { serverId: string }) {
  const d = useApi<{ webhooks: Hook[]; events: string[] }>(`/api/servers/${serverId}/webhooks`);
  const [url, setUrl] = useState("");
  const [ev, setEv] = useState<string[]>(["*"]);
  const { run } = useAction();
  const hooks = d.data?.webhooks ?? [];
  return (
    <Card title="알림 보내기 (웹훅)">
      <p className="mb-3 text-sm text-muted">서버가 켜지거나 꺼질 때 알려 줘요. 디스코드 웹훅 주소를 그대로 넣어도 돼요.</p>
      <div className="flex gap-2"><Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://discord.com/api/webhooks/..." /><Button disabled={!url} onClick={() => run("add", async () => { await api(`/api/servers/${serverId}/webhooks`, { body: { url, events: ev } }); setUrl(""); await d.reload(); }, "추가했어요.")}>추가</Button></div>
      <div className="mt-3 flex flex-wrap gap-1.5">{d.data?.events.map((e) => <button key={e} onClick={() => setEv(ev.includes(e) ? ev.filter((x) => x !== e) : [...ev, e])} className={cx("rounded-full border px-3 py-1 text-xs transition", ev.includes(e) ? "border-accent bg-accent/15 text-white" : "border-line text-muted hover:text-white")}>{e === "*" ? "전부" : e}</button>)}</div>
      {hooks.length > 0 && (
        <div className="mt-4 divide-y divide-line border-t border-line">
          {hooks.map((h) => (
            <div key={h.id} className="flex items-center gap-3 py-3 text-sm">
              <div className="min-w-0 flex-1"><div className="truncate font-mono text-xs">{h.url}</div><div className="text-xs text-muted">{h.events.join(", ")}</div></div>
              <button className="text-xs text-accent" onClick={() => run("t", async () => { const r = await api<{ ok: boolean; status: number }>(`/api/servers/${serverId}/webhooks/${h.id}`, { method: "POST" }); if (!r.ok) throw new Error(`응답 ${r.status}`); }, "테스트 알림을 보냈어요.")}>테스트</button>
              <button className="text-xs text-muted hover:text-bad" onClick={() => run("d", async () => { await api(`/api/servers/${serverId}/webhooks/${h.id}`, { method: "DELETE" }); await d.reload(); })}>지우기</button>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

/** 접속: SFTP · SSH */
export function Access({ s }: TabProps) {
  const { busy, run } = useAction();
  const sftp = useApi<Sftp>(s.permissions["files.read"] ? `/api/servers/${s.id}/sftp` : null);
  const [pw, setPw] = useState("");
  const [creds, setCreds] = useState<{ user: string; password: string; port: number } | null>(null);
  const [code, setCode] = useState<{ command: string } | null>(null);
  return (
    <div className="space-y-5">
      <Card title={sftp.data?.kind === "ssh" ? "SSH 접속" : "SFTP 접속"}>
        {sftp.data && (
          <div className="grid gap-2 font-mono text-sm sm:grid-cols-2">
            <div className="rounded-2xl bg-white/[0.04] px-4 py-3"><div className="font-sans text-xs text-muted">주소</div>{sftp.data.host ?? "-"}:{sftp.data.port ?? "-"}</div>
            <div className="flex items-center rounded-2xl bg-white/[0.04] px-4 py-3"><div className="flex-1"><div className="font-sans text-xs text-muted">사용자</div>{sftp.data.username ?? "-"}</div>{sftp.data.username && <Copy text={sftp.data.username} />}</div>
          </div>
        )}
        {s.backend === "PTERODACTYL" ? (
          <div className="mt-4 flex gap-2"><Input type="password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder="새 비밀번호 (8자 이상)" /><Button disabled={pw.length < 8} loading={busy === "pw"} onClick={() => run("pw", async () => { await api(`/api/servers/${s.id}/sftp`, { body: { password: pw } }); setPw(""); }, "비밀번호를 정했어요.")}>정하기</Button></div>
        ) : (
          <div className="mt-4"><Button loading={busy === "ssh"} onClick={() => run("ssh", async () => setCreds(await api(`/api/servers/${s.id}/sftp`, { body: {} })))}>비밀번호 새로 받기</Button>{creds && <div className="mt-2 rounded-2xl bg-white/[0.04] p-3 font-mono text-xs">user {creds.user} · password {creds.password} <Copy text={creds.password} /> · port {creds.port}<div className="font-sans text-warn">지금만 보여요.</div></div>}</div>
        )}
      </Card>
      {s.permissions["console.write"] && (
        <Card title="터미널로 바로 접속">
          <p className="text-sm text-muted">5분 동안 한 번만 쓰는 명령어를 받아 터미널에 붙여 넣으세요.</p>
          <Button className="mt-3" onClick={() => run("code", async () => setCode(await api(`/api/servers/${s.id}/ssh-code`, { method: "POST" })))}>명령어 받기</Button>
          {code && <div className="mt-3 flex items-center gap-3 rounded-2xl bg-white/[0.04] px-4 py-3 font-mono text-xs"><span className="min-w-0 flex-1 break-all">{code.command}</span><Copy text={code.command} /></div>}
        </Card>
      )}
    </div>
  );
}
