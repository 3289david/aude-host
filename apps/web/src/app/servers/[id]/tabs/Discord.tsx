"use client";
import { api } from "@/lib/api";
import { useEffect } from "react";
import { Loading, useApi, useAction, cx, ask, toast } from "@/components/ui";
import type { TabProps } from "../types";

type D = { invite: string | null; connect: string | null; links: { id: string; guildName: string | null; chat: boolean; opRole: boolean; createdAt: string }[] };

/** 디스코드: 내 디스코드 서버에 봇을 초대해 이 서버를 관리 */
export function Discord({ s }: TabProps) {
  const d = useApi<D>(`/api/servers/${s.id}/discord`);
  const { busy, run } = useAction();
  // 초대하고 돌아왔을 때 결과 알림
  useEffect(() => {
    const r = new URLSearchParams(location.search).get("discord");
    if (r === "linked") toast.ok("디스코드에 봇을 넣고 연결했어요. 1분 안에 상태 패널이 올라와요.");
    else if (r === "cancel") toast.err(new Error("초대를 취소했어요."));
    else if (r === "fail") toast.err(new Error("연결하지 못했어요. 다시 해 주세요."));
  }, []);
  if (!d.data) return <Loading error={d.error} />;
  const mc = s.category === "MINECRAFT";
  const href = d.data.connect ?? d.data.invite;
  const linked = d.data.links.length > 0;
  const steps: [string, string][] = d.data.connect
    ? [["봇 넣기", "아래 버튼을 누르고 내 디스코드 서버를 고르세요."], ["자동 연결", "승인하면 이 서버와 바로 이어져요."], ["상태 패널", "알림 채널에 켜짐 · 꺼짐 패널이 올라와요."]]
    : [["봇 넣기", "아래 버튼으로 내 디스코드 서버에 봇을 넣어요."], ["/연결", "그 서버의 채널에서 /연결 을 써요."], ["상태 패널", "그 채널에 켜짐 · 꺼짐 패널이 올라와요."]];
  return (
    <div className="space-y-5">
      <section className="overflow-hidden rounded-3xl border border-line bg-[radial-gradient(60%_120%_at_0%_0%,rgba(88,101,242,.28),transparent)] p-6 md:p-8">
        <div className="flex flex-wrap items-center gap-5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img loading="lazy" decoding="async" src="/img/thumb/discord-bot.webp" alt="" className="h-20 w-28 rounded-2xl object-cover" />
          <div className="min-w-0 flex-1">
            <h2 className="text-2xl font-extrabold">내 디스코드에서 서버 관리하기</h2>
            <p className="mt-1 text-sm text-muted">켜기 · 끄기 · 상태 확인{mc ? " · 채팅 연동 · OP 역할" : ""}을 내 디스코드 서버에서 해요.</p>
          </div>
          <a href={href ?? undefined} onClick={(e) => { if (!href) { e.preventDefault(); toast.err(new Error("디스코드 봇 연결 정보가 아직 없어요. 고객지원에 알려 주세요.")); } }}
            className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-[#5865F2] px-6 py-3.5 text-sm font-bold text-white transition hover:-translate-y-px">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden><path d="M19.5 5.4A17 17 0 0 0 15.3 4l-.5 1.1a15.6 15.6 0 0 0-5.6 0L8.7 4a17 17 0 0 0-4.2 1.4C1.8 9.4 1.1 13.3 1.4 17.2a17.2 17.2 0 0 0 5.2 2.6l1.1-1.8c-.6-.2-1.2-.5-1.7-.9l.4-.3a12.2 12.2 0 0 0 11.2 0l.4.3c-.5.4-1.1.7-1.7.9l1.1 1.8a17.1 17.1 0 0 0 5.2-2.6c.4-4.5-.7-8.4-3.1-11.8zM8.5 14.8c-1 0-1.9-1-1.9-2.1s.8-2.1 1.9-2.1 1.9 1 1.9 2.1-.8 2.1-1.9 2.1zm7 0c-1 0-1.9-1-1.9-2.1s.8-2.1 1.9-2.1 1.9 1 1.9 2.1-.8 2.1-1.9 2.1z" /></svg>
              {linked ? "다른 디스코드에도 추가하기" : "봇 추가하기"}</a>
        </div>
        <ol className="mt-6 grid gap-2 sm:grid-cols-3">
          {steps.map(([t, x], i) => (
            <li key={t} className={cx("rounded-2xl px-4 py-3", linked ? "bg-ok/10" : "bg-black/25")}>
              <div className="flex items-center gap-2"><span className={cx("grid h-6 w-6 place-items-center rounded-full text-xs font-bold", linked ? "bg-ok text-[#05060a]" : "bg-white/10")}>{linked ? "✓" : i + 1}</span><b>{t}</b></div>
              <div className="mt-1 text-xs text-muted">{x}</div>
            </li>
          ))}
        </ol>
        {mc && <p className="mt-4 text-xs text-muted">이은 뒤 디스코드에서 /채팅연동 · /op역할 로 더 켤 수 있어요.</p>}
      </section>

      <section className="rounded-3xl border border-line bg-white/[0.02] p-6">
        <h2 className="text-lg font-bold">이어진 디스코드</h2>
        {d.data.links.length === 0 ? <p className="mt-3 text-sm text-muted">아직 없어요.</p> : (
          <div className="mt-4 divide-y divide-line">
            {d.data.links.map((l) => (
              <div key={l.id} className="flex flex-wrap items-center gap-3 py-3">
                <span className="grid h-10 w-10 place-items-center rounded-xl bg-[#5865F2]/20 font-bold text-[#8f99ff]">{(l.guildName ?? "?").slice(0, 1)}</span>
                <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{l.guildName ?? "디스코드 서버"}</span>
                  <span className="mt-0.5 flex gap-1.5 text-xs">{[["상태 패널", true], ["채팅 연동", l.chat], ["OP 역할", l.opRole]].filter(([, on]) => mc || on).map(([n, on]) => <span key={String(n)} className={cx("rounded-full px-2 py-0.5", on ? "bg-ok/15 text-ok" : "bg-white/5 text-muted")}>{n}</span>)}</span></span>
                {s.permissions.settings && <button disabled={busy === l.id} onClick={async () => { if (await ask.confirm("이 디스코드와 연결을 끊을까요?")) void run(l.id, async () => { await api(`/api/servers/${s.id}/discord`, { method: "DELETE", body: { linkId: l.id } }); await d.reload(); }, "끊었어요."); }} className="inline-flex items-center gap-1.5 rounded-full border border-bad/40 px-3 py-1.5 text-xs font-semibold text-bad transition hover:bg-bad/10">끊기</button>}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
