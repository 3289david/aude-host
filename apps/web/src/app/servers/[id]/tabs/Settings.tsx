"use client";
import { useState } from "react";
import { api } from "@/lib/api";
import { Fold, Folds } from "@/components/Fold";
import { Button, Input, Toggle, useApi, useAction, Copy, cx } from "@/components/ui";
import { noun, josa, type TabProps } from "../types";
import { Schedules } from "./Schedules";
import { ShowcaseCard } from "./ShowcaseCard";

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
  const mc = s.category === "MINECRAFT";
  const [mmsg, setMmsg] = useState(s.maintenanceMsg ?? "");
  return (
    <Folds>
      <Fold title={`${noun(s)} 이름`} value={s.name} button="바꾸기">
        <div className="flex gap-2"><Input value={name} onChange={(e) => setName(e.target.value)} /><Button disabled={!name.trim() || name === s.name} onClick={() => patch({ name })}>저장</Button></div>
      </Fold>
      {/* 봇 · 데이터베이스에는 들어올 사람이 없어서, 켜 두었거나 상태 페이지를 열었을 때만 보인다 */}
      {(!["DATABASE", "DISCORD_BOT"].includes(s.category) || s.maintenance || s.statusPublic) && <Fold title="점검 모드" sub={mc ? "허락한 사람만 들어올 수 있어요." : "상태 페이지에 안내를 띄워요."} value={s.maintenance ? "켜짐" : "꺼짐"}>
        <Toggle checked={s.maintenance} onChange={(v) => patch({ maintenance: v }, v ? "점검 모드를 켰어요." : "점검 모드를 껐어요.")} label={mc ? "켜면 OP와 화이트리스트에 있는 사람만 들어와요" : "켜면 상태 페이지에 안내가 떠요"} />
        <div className="mt-4 flex gap-2"><Input value={mmsg} onChange={(e) => setMmsg(e.target.value)} placeholder="안내 문구 (예: 업데이트 중)" /><Button variant="subtle" onClick={() => patch({ maintenanceMsg: mmsg || null })}>저장</Button></div>
      </Fold>}
      {(s.category === "APP" || s.category === "GENERAL") && (
        <Fold title="정적 파일 서버" sub="HTML 파일을 그대로 보여 줘요." value={s.staticMode ? "켜짐" : "꺼짐"}>
          <Toggle checked={s.staticMode} onChange={(v) => patch({ staticMode: v })} label="HTML 파일을 그대로 보여 줘요" />
        </Fold>
      )}
    </Folds>
  );
}

/** 자동화: 크래시 재시작 · 헬스체크 · 알림 웹훅 · 예약 작업 */
export function Automation(p: TabProps) {
  const { s } = p;
  const { patch } = usePatch(p);
  return (
    <Folds>
      {/* 멈추면 다시 켜기: 갑자기 꺼짐 + 1분마다 응답 확인, 둘 다 한 스위치로 */}
      <Fold title={`${josa(noun(s), "이/가")} 멈췄을 때`} sub="다시 켜고 이유를 메일로 알려 드려요." value={s.autoRestartCrash || s.healthcheck.autoRestart ? "자동으로 켜기" : "꺼짐"}>
        <p className="mb-4 text-sm text-muted">{josa(noun(s), "이/가")} 멈추면 다시 켜고, 이유를 메일로 알려 드려요.</p>
        <div className="flex flex-col gap-3">
        <Toggle checked={s.autoRestartCrash || s.healthcheck.autoRestart} onChange={(v) => patch({ autoRestartCrash: v, healthcheck: { autoRestart: v } }, v ? "멈추면 자동으로 다시 켜요." : "자동으로 다시 켜기를 껐어요.")} label="멈추면 자동으로 다시 켜기" />
        <Toggle checked={s.crashExplain} onChange={(v) => patch({ crashExplain: v }, v ? "멈추면 AI 가 이유를 메일로 알려 드려요." : "멈춤 이유 메일을 껐어요.")} label="멈추면 AI 가 이유를 메일로 알려 주기" />
        </div>
      </Fold>
      <Webhooks serverId={s.id} />
    </Folds>
  );
}
/** 예약 작업 */
export const ScheduleTab = (p: TabProps) => <Schedules {...p} />;

/** 상태 페이지: 공개 · 배지 · 디스코드 초대 */
export function StatusPage(p: TabProps) {
  const { s } = p;
  const { patch } = usePatch(p);
  const [invite, setInvite] = useState(s.discordInvite ?? "");
  const url = s.statusUrl ?? "";
  return (
    <Folds>
      {s.category === "MINECRAFT" && <ShowcaseCard serverId={s.id} />}
      <Fold title="공개 상태 페이지" sub={`${josa(noun(s), "이/가")} 켜져 있는지 누구나 볼 수 있어요.`} value={s.statusPublic ? "공개" : "비공개"}>
        <Toggle checked={s.statusPublic} onChange={(v) => patch({ statusPublic: v }, v ? "상태 페이지를 공개했어요." : "상태 페이지를 닫았어요.")} label="누구나 볼 수 있게 공개" />
        {s.statusPublic && s.statusSlug && (
          <div className="mt-5 space-y-3 text-sm">
            <div className="flex items-center gap-3 rounded-2xl bg-white/[0.04] px-4 py-3"><a className="min-w-0 flex-1 truncate font-mono text-accent hover:underline" href={url} target="_blank">{url}</a><Copy text={url} /></div>
            {/* GitHub README 용 배지는 개발자 서버(봇 · 앱 · 사이트)에서만 */}
            {s.category !== "MINECRAFT" && <div className="flex items-center gap-3 rounded-2xl bg-white/[0.04] px-4 py-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img loading="lazy" decoding="async" src={`/api/badge/${s.statusSlug}`} alt="상태 배지" /><span className="flex-1 text-muted">GitHub README 상태 배지</span><Copy text={`![status](${origin}/api/badge/${s.statusSlug})`} />
            </div>}
          </div>
        )}
      </Fold>
      {(s.category !== "DATABASE" || s.discordInvite) && <Fold title="디스코드 참여 버튼" sub="상태 페이지에 초대 링크를 달아요." value={s.discordInvite ? "있음" : "없음"}>
        <div className="flex gap-2"><Input value={invite} onChange={(e) => setInvite(e.target.value)} placeholder="https://discord.gg/xxxx" /><Button onClick={() => patch({ discordInvite: invite || null })}>저장</Button></div>
      </Fold>}
    </Folds>
  );
}

const EV: Record<string, string> = {
  "*": "전부", "power.start": "켜짐", "power.stop": "꺼짐", "power.restart": "재시작", "power.kill": "강제 종료",
  "server.crashed": "크래시", "server.auto_restarted": "자동 재시작", "power.warning": "재시작 · 끄기 1분 전", "health.down": "응답 없음", "health.recovered": "복구", "backup.create": "백업",
  "deploy.success": "배포 성공", "deploy.failed": "배포 실패", "server.expired": "기간 만료", "server.renewed": "연장",
};

function Webhooks({ serverId }: { serverId: string }) {
  const d = useApi<{ webhooks: Hook[]; events: string[] }>(`/api/servers/${serverId}/webhooks`);
  const [url, setUrl] = useState("");
  const [ev, setEv] = useState<string[]>(["*"]);
  const { run } = useAction();
  const hooks = d.data?.webhooks ?? [];
  return (
    <Fold title="알림 보내기 (웹훅)" sub="켜지거나 꺼지면 알려 줘요." value={`${hooks.length}개`}>
      <p className="mb-3 text-sm text-muted">켜지거나 꺼지면 알려 줘요. 디스코드 웹훅도 돼요.</p>
      <div className="flex gap-2"><Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://discord.com/api/webhooks/..." /><Button disabled={!url} onClick={() => run("add", async () => { await api(`/api/servers/${serverId}/webhooks`, { body: { url, events: ev } }); setUrl(""); await d.reload(); }, "추가했어요.")}>추가</Button></div>
      <div className="mt-3 flex flex-wrap gap-1.5">{d.data?.events.map((e) => <button key={e} onClick={() => setEv(ev.includes(e) ? ev.filter((x) => x !== e) : [...ev, e])} className={cx("rounded-full border px-3 py-1 text-xs transition", ev.includes(e) ? "border-accent bg-accent/15 text-white" : "border-line text-muted hover:text-white")}>{EV[e] ?? e}</button>)}</div>
      {hooks.length > 0 && (
        <div className="mt-4 divide-y divide-line border-t border-line">
          {hooks.map((h) => (
            <div key={h.id} className="flex items-center gap-3 py-3 text-sm">
              <div className="min-w-0 flex-1"><div className="truncate font-mono text-xs">{h.url}</div><div className="text-xs text-muted">{h.events.map((e) => EV[e] ?? e).join(", ")}</div></div>
              <button className="text-xs text-accent" onClick={() => run("t", async () => { const r = await api<{ ok: boolean; status: number }>(`/api/servers/${serverId}/webhooks/${h.id}`, { method: "POST" }); if (!r.ok) throw new Error(`응답 ${r.status}`); }, "테스트 알림을 보냈어요.")}>테스트</button>
              <button className="text-xs text-muted hover:text-bad" onClick={() => run("d", async () => { await api(`/api/servers/${serverId}/webhooks/${h.id}`, { method: "DELETE" }); await d.reload(); })}>지우기</button>
            </div>
          ))}
        </div>
      )}
    </Fold>
  );
}

/** 접속: SFTP · SSH */
export function Access({ s }: TabProps) {
  const { busy, run } = useAction();
  const sftp = useApi<Sftp>(s.permissions["files.read"] ? `/api/servers/${s.id}/sftp` : null);
  const [pw, setPw] = useState("");
  const [creds, setCreds] = useState<{ user: string; password: string; port: number } | null>(null);
  const [code, setCode] = useState<{ command: string } | null>(null);
  const [newPw, setNewPw] = useState<string | null>(null);
  return (
    <Folds>
      <Fold title={sftp.data?.kind === "ssh" ? "SSH 접속" : "SFTP 접속"} sub="파일 프로그램으로 파일을 옮겨요." button="보기">
        {sftp.data && (
          <div className="grid gap-2 font-mono text-sm sm:grid-cols-2">
            <div className="rounded-2xl bg-white/[0.04] px-4 py-3"><div className="font-sans text-xs text-muted">주소</div>{sftp.data.host ?? "-"}:{sftp.data.port ?? "-"}</div>
            <div className="flex items-center rounded-2xl bg-white/[0.04] px-4 py-3"><div className="flex-1"><div className="font-sans text-xs text-muted">사용자</div>{sftp.data.username ?? "-"}</div>{sftp.data.username && <Copy text={sftp.data.username} />}</div>
          </div>
        )}
        {s.backend === "PTERODACTYL" ? (<>
          <div className="mt-4 space-y-3">
            {/* 비밀번호 받기: 만들어서 바로 보여 준다 (다시 볼 수 없음) */}
            <div className="flex flex-wrap items-center gap-2">
              <Button loading={busy === "gen"} onClick={() => run("gen", async () => { const r = await api<{ password: string }>(`/api/servers/${s.id}/sftp`, { body: { generate: true } }); setNewPw(r.password); }, "새 비밀번호를 받았어요.")}>비밀번호 받기</Button>
              <span className="text-xs text-muted">받을 때마다 바뀌어요 · 내 다른 서버의 SFTP 비밀번호도 같이 바뀌어요</span>
            </div>
            {newPw && <div className="flex items-center gap-3 rounded-2xl border border-accent/40 bg-accent/10 px-4 py-3 font-mono text-sm"><span className="flex-1"><span className="mr-2 font-sans text-xs text-muted">비밀번호</span>{newPw}</span><Copy text={newPw} /></div>}
            {newPw && <p className="text-xs text-warn">지금만 보여요. 복사해 두세요.</p>}
          </div>
          <div className="mt-4 flex gap-2"><Input type="password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder="직접 정하기 (8자 이상)" /><Button disabled={pw.length < 8} loading={busy === "pw"} onClick={() => run("pw", async () => { await api(`/api/servers/${s.id}/sftp`, { body: { password: pw } }); setPw(""); }, "비밀번호를 정했어요.")}>정하기</Button></div>
        </>) : (
          <div className="mt-4"><Button loading={busy === "ssh"} onClick={() => run("ssh", async () => setCreds(await api(`/api/servers/${s.id}/sftp`, { body: {} })))}>비밀번호 새로 받기</Button>{creds && <div className="mt-2 rounded-2xl bg-white/[0.04] p-3 font-mono text-xs">user {creds.user} · password {creds.password} <Copy text={creds.password} /> · port {creds.port}<div className="font-sans text-warn">지금만 보여요.</div></div>}</div>
        )}
      </Fold>
      {s.permissions["console.write"] && (
        <Fold title="SSH" sub="터미널에서 콘솔에 접속해요." button="보기">
          <p className="text-sm text-muted">터미널에 붙여 넣으면 바로 접속돼요.</p>
          <Button className="mt-3" onClick={() => run("code", async () => setCode(await api(`/api/servers/${s.id}/ssh-code`, { method: "POST" })))}>명령어 받기</Button>
          {code && <div className="mt-3 flex items-center gap-3 rounded-2xl bg-white/[0.04] px-4 py-3 font-mono text-xs"><span className="min-w-0 flex-1 break-all">{code.command}</span><Copy text={code.command} /></div>}
        </Fold>
      )}
    </Folds>
  );
}
