"use client";
import { api } from "@/lib/api";
import { Loading, useApi, useAction, cx, ask } from "@/components/ui";
import type { TabProps } from "../types";

type D = { invite: string | null; links: { id: string; guildName: string | null; chat: boolean; opRole: boolean; createdAt: string }[] };

const STEPS = [
  ["봇 초대", "아래 버튼으로 내 디스코드 서버에 봇을 넣어요."],
  ["/연결", "그 서버에서 /연결 을 쓰면 상태 패널이 올라와요."],
  ["/채팅연동", "인게임 채팅과 디스코드 채널이 이어져요."],
  ["/op역할", "고른 역할이 있는 사람만 마크 OP 를 받아요."],
];

/** 디스코드: 내 디스코드 서버에 봇을 초대해 이 서버를 관리 */
export function Discord({ s }: TabProps) {
  const d = useApi<D>(`/api/servers/${s.id}/discord`);
  const { busy, run } = useAction();
  if (!d.data) return <Loading error={d.error} />;
  const mc = s.category === "MINECRAFT";
  return (
    <div className="space-y-5">
      <section className="overflow-hidden rounded-3xl border border-line bg-[radial-gradient(60%_120%_at_0%_0%,rgba(88,101,242,.25),transparent)] p-6">
        <div className="flex flex-wrap items-center gap-5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img loading="lazy" decoding="async" src="/img/thumb/discord-bot.webp" alt="" className="h-20 w-28 rounded-2xl object-cover" />
          <div className="min-w-0 flex-1">
            <h2 className="text-xl font-extrabold">내 디스코드에서 관리하기</h2>
            <p className="mt-1 text-sm text-muted">켜기 · 끄기 · 상태 확인{mc ? " · 채팅 연동 · OP 역할" : ""}을 디스코드에서 해요.</p>
          </div>
          {d.data.invite ? <a href={d.data.invite} target="_blank" className="rounded-full bg-[#5865F2] px-6 py-3 text-sm font-bold text-white transition hover:-translate-y-px">봇 초대하기</a>
            : <span className="text-sm text-muted">봇 준비 중이에요.</span>}
        </div>
        <ol className="mt-6 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {(mc ? STEPS : STEPS.slice(0, 2)).map(([t, x], i) => (
            <li key={t} className="rounded-2xl bg-black/20 px-4 py-3"><div className="text-xs text-muted">{i + 1}</div><div className="font-mono font-bold">{t}</div><div className="mt-0.5 text-xs text-muted">{x}</div></li>
          ))}
        </ol>
        <p className="mt-4 text-xs text-muted">Audest Hosting 공식 디스코드에서도 /서버상태 · /서버시작 으로 바로 관리할 수 있어요.</p>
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
                {s.permissions.settings && <button disabled={busy === l.id} onClick={async () => { if (await ask.confirm("이 디스코드와 연결을 끊을까요?")) void run(l.id, async () => { await api(`/api/servers/${s.id}/discord`, { method: "DELETE", body: { linkId: l.id } }); await d.reload(); }, "끊었어요."); }} className="rounded-full px-3 py-2 text-sm text-muted transition hover:text-bad">끊기</button>}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
