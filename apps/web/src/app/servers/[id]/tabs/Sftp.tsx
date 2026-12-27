"use client";
import { useState } from "react";
import { api } from "@/lib/api";
import { Loading, useApi, useAction, Copy, cx, toast } from "@/components/ui";
import { copyText } from "@/lib/copy";
import { ActIcon } from "@/components/FileIcon";
import type { TabProps } from "../types";

type Info = { kind: "sftp" | "ssh"; host: string | null; port: number | null; username: string | null };

/** 한 칸: 이름 · 값 · 복사 */
function Row({ label, value, mono = true, secret, children }: { label: string; value: string | null; mono?: boolean; secret?: boolean; children?: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-line bg-black/20 px-4 py-3">
      <span className="w-20 shrink-0 text-sm text-muted">{label}</span>
      <span className={cx("min-w-0 flex-1 truncate text-base font-bold", mono && "font-mono", !value && "font-sans font-normal text-muted")}>{value ?? (secret ? "아래 버튼으로 받아요" : "-")}</span>
      {value && <Copy text={value} />}
      {children}
    </div>
  );
}

/** SFTP · SSH: 파일 프로그램(FileZilla 등)으로 접속하는 정보를 한 화면에 */
export function Sftp({ s }: TabProps) {
  const info = useApi<Info>(`/api/servers/${s.id}/sftp`);
  const { busy, run } = useAction();
  const [pw, setPw] = useState<string | null>(null);
  const [mine, setMine] = useState("");
  const [user, setUser] = useState<string | null>(null);
  const [cmd, setCmd] = useState<string | null>(null);
  if (!info.data) return <Loading error={info.error} />;
  const d = info.data;
  const ssh = d.kind === "ssh";
  const username = user ?? d.username;
  const canSet = s.permissions["files.write"];
  const newPw = () => run("pw", async () => {
    const r = await api<{ password: string; user?: string }>(`/api/servers/${s.id}/sftp`, { body: ssh ? {} : { generate: true } });
    setPw(r.password); if (r.user) setUser(r.user);
  }, "새 비밀번호를 받았어요. 지금만 보여요.");
  const link = d.host && username ? `sftp://${encodeURIComponent(username)}@${d.host}:${d.port ?? 22}` : null;

  return (
    <div className="space-y-5">
      <section className="rounded-3xl border border-line bg-[radial-gradient(70%_140%_at_0%_0%,rgba(139,107,255,.16),transparent)] p-6">
        <div className="flex flex-wrap items-center justify-between gap-5">
          <div className="min-w-0 flex-1">
            <h2 className="text-xl font-extrabold">{ssh ? "SSH · SFTP 로 접속하기" : "내 컴퓨터에서 파일 옮기기"}</h2>
            <p className="mt-1 text-sm text-muted">큰 파일이나 월드를 통째로 옮길 때 편해요. 아래 4가지를 프로그램에 넣으면 돼요.</p>
            {link && <a href={link} className="mt-4 inline-flex items-center gap-2 rounded-full bg-white px-5 py-2.5 text-sm font-bold text-[#05060a] transition hover:-translate-y-px"><ActIcon name="link" />프로그램으로 열기</a>}
            {link && <p className="mt-2 text-xs text-muted">FileZilla 같은 프로그램이 깔려 있어야 열려요.</p>}
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/img/thumb/c-attach.webp" alt="" className="hidden h-32 w-48 rounded-2xl object-cover sm:block" />
        </div>
        <div className="mt-5 grid gap-2">
          <Row label="주소" value={d.host} />
          <Row label="포트" value={d.port ? String(d.port) : null} />
          <Row label="아이디" value={username} />
          <Row label="비밀번호" value={pw} secret>
            {canSet && <button disabled={busy === "pw"} onClick={() => void newPw()} className="shrink-0 rounded-full border border-white/20 px-4 py-2 text-xs font-bold hover:border-white/50 disabled:opacity-40">{busy === "pw" ? "받는 중…" : pw ? "다시 받기" : "비밀번호 받기"}</button>}
          </Row>
        </div>
        <div className="mt-3 flex justify-end">
          <button onClick={() => void copyText([`호스트: ${d.host ?? ""}`, `포트: ${d.port ?? ""}`, `아이디: ${username ?? ""}`, ...(pw ? [`비밀번호: ${pw}`] : [])].join("\n")).then((ok) => (ok ? toast.ok("모두 복사했어요.") : toast.err("복사하지 못했어요.")))}
            className="inline-flex items-center gap-1.5 rounded-full border border-white/20 px-4 py-2 text-xs font-bold hover:border-white/50"><ActIcon name="copy" size={13} />모두 복사</button>
        </div>
        {pw && <p className="mt-2 text-xs text-warn">비밀번호는 지금만 보여요. 복사해 두세요.{!ssh && " 받을 때마다 바뀌고, 내 다른 서버의 SFTP 비밀번호도 같이 바뀌어요."}</p>}
        {!ssh && canSet && (
          <form className="mt-3 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); void run("mine", async () => { await api(`/api/servers/${s.id}/sftp`, { body: { password: mine } }); setMine(""); }, "비밀번호를 정했어요."); }}>
            <input type="password" value={mine} onChange={(e) => setMine(e.target.value)} placeholder="직접 정하기 (8자 이상)" className="min-w-0 flex-1 rounded-2xl border border-white/15 bg-black/30 px-4 py-2.5 text-sm outline-none focus:border-accent" />
            <button disabled={mine.length < 8 || busy === "mine"} className="rounded-full border border-white/20 px-4 py-2 text-sm font-bold disabled:opacity-40">정하기</button>
          </form>
        )}
      </section>

      <section className="rounded-3xl border border-line bg-white/[0.02] p-6">
        <h3 className="font-bold">처음이라면 이렇게 해요</h3>
        <ol className="mt-4 grid gap-2 sm:grid-cols-3">
          {[
            ["프로그램 받기", <>무료 프로그램 <a href="https://filezilla-project.org/download.php?type=client" target="_blank" rel="noopener noreferrer" className="font-semibold text-accent">FileZilla ↗</a> 를 설치해요.</>],
            ["정보 넣기", <>위 주소 · 포트 · 아이디 · 비밀번호를 맨 위 칸에 넣어요.</>],
            ["연결", <>“빠른 연결”을 누르면 왼쪽은 내 컴퓨터, 오른쪽은 서버예요. 끌어다 놓으면 옮겨져요.</>],
          ].map(([t, x], i) => (
            <li key={i} className="rounded-2xl bg-black/20 px-4 py-3">
              <div className="flex items-center gap-2"><span className="grid h-6 w-6 place-items-center rounded-full bg-white/10 text-xs font-bold">{i + 1}</span><b>{t}</b></div>
              <div className="mt-1 text-sm text-muted">{x}</div>
            </li>
          ))}
        </ol>
      </section>

      {s.permissions["console.write"] && (
        <section className="rounded-3xl border border-line bg-white/[0.02] p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div><h3 className="font-bold">터미널로 콘솔 접속</h3><p className="mt-1 text-sm text-muted">명령어 한 줄을 터미널에 붙여 넣으면 콘솔이 열려요.</p></div>
            <button disabled={busy === "code"} onClick={() => run("code", async () => setCmd((await api<{ command: string }>(`/api/servers/${s.id}/ssh-code`, { method: "POST" })).command))} className="rounded-full border border-white/20 px-4 py-2 text-sm font-bold hover:border-white/50">명령어 받기</button>
          </div>
          {cmd && <div className="mt-3 flex items-center gap-3 rounded-2xl bg-black/30 px-4 py-3 font-mono text-xs"><span className="min-w-0 flex-1 break-all">{cmd}</span><Copy text={cmd} /></div>}
        </section>
      )}
    </div>
  );
}
