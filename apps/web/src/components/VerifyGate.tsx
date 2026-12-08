"use client";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useApi, useAction, cx, toast } from "@/components/ui";

type Me = { email: string; emailVerified: boolean; phoneVerified: boolean };
type Started = { token: string; code: string; receiver: string; expiresAt: number };

const telOf = (n: string) => (n.length === 8 ? `${n.slice(0, 4)}-${n.slice(4)}` : n);

/**
 * 휴대폰 인증 (옥토모): 번호를 넣으면 보낼 문자 내용이 나오고, 그 문자를 보내면 끝.
 * 사용자가 직접 문자를 보내서 번호 주인인지 확인한다 (인증번호를 받아 적는 방식이 아님).
 */
export function PhoneVerify({ onDone }: { onDone: () => void }) {
  const [phone, setPhone] = useState("");
  const [s, setS] = useState<Started | null>(null);
  const { busy, run } = useAction();
  const start = () => run("start", async () => setS(await api<Started>("/api/me/phone/start", { body: { phone } })));
  const confirm = () => run("confirm", async () => { await api("/api/me/phone/confirm", { body: { token: s!.token } }); onDone(); }, "휴대폰 인증을 마쳤어요.");

  if (!s) return (
    <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); if (phone.replace(/\D/g, "").length === 11) void start(); }}>
      <input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="numeric" placeholder="010-1234-5678" maxLength={13}
        className="min-w-0 flex-1 rounded-full border border-line bg-white/[0.03] px-5 py-2.5 text-sm outline-none focus:border-accent" />
      <button disabled={phone.replace(/\D/g, "").length !== 11 || busy === "start"} className="rounded-full bg-white px-5 py-2.5 text-sm font-bold text-[#05060a] disabled:opacity-40">{busy === "start" ? "준비 중…" : "인증하기"}</button>
    </form>
  );

  const sms = `sms:${s.receiver}?&body=${encodeURIComponent(s.code)}`;
  return (
    <div className="space-y-3">
      <p className="text-sm text-white/80">이 휴대폰으로 아래 내용을 <b>{telOf(s.receiver)}</b> 번호로 문자 보내 주세요.</p>
      <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-black/30 px-4 py-3">
        <code className="min-w-0 flex-1 break-all font-mono text-sm text-accent">{s.code}</code>
        <button type="button" onClick={() => { void navigator.clipboard?.writeText(s.code); toast.ok("복사했어요."); }} className="rounded-full border border-line px-3 py-1.5 text-xs font-semibold hover:border-white/40">복사</button>
      </div>
      <div className="flex flex-wrap gap-2">
        {/* 휴대폰에서 누르면 내용이 채워진 문자 앱이 열린다 */}
        <a href={sms} className="rounded-full border border-white/20 px-5 py-2.5 text-sm font-semibold md:hidden">문자 앱 열기</a>
        <button type="button" disabled={busy === "confirm"} onClick={() => void confirm()} className="rounded-full bg-white px-5 py-2.5 text-sm font-bold text-[#05060a] disabled:opacity-40">{busy === "confirm" ? "확인 중…" : "문자 보냈어요"}</button>
        <button type="button" onClick={() => setS(null)} className="px-2 text-xs text-muted hover:text-white">번호 바꾸기</button>
      </div>
    </div>
  );
}

/** 이메일 · 휴대폰 인증 상태. 둘 다 끝나면 onReady(true) */
export function VerifyGate({ onReady, title = "무료 서버를 받으려면 인증이 필요해요" }: { onReady?: (ok: boolean) => void; title?: string }) {
  const me = useApi<Me>("/api/me");
  const { busy, run } = useAction();
  const ok = !!me.data?.emailVerified && !!me.data?.phoneVerified;
  useEffect(() => { if (me.data) onReady?.(ok); }, [me.data, ok]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!me.data || ok) return null;
  const row = "flex flex-wrap items-center gap-3 py-3";
  const done = <span className="rounded-full bg-ok/15 px-3 py-1 text-xs font-bold text-ok">완료</span>;
  return (
    <div className="rounded-3xl border border-warn/40 bg-warn/[0.06] p-5">
      <h3 className="font-bold">{title}</h3>
      <div className="mt-2 divide-y divide-line">
        <div className={row}>
          <span className="min-w-0 flex-1 text-sm"><b>1. 이메일 인증</b><span className="ml-2 text-muted">{me.data.email}</span></span>
          {me.data.emailVerified ? done : (
            <span className="flex gap-2">
              <button disabled={busy === "rs"} onClick={() => run("rs", () => api("/api/auth/resend", { method: "POST" }), "인증 메일을 보냈어요. 메일의 링크를 눌러 주세요.")} className="rounded-full border border-line px-4 py-2 text-xs font-semibold hover:border-white/40">인증 메일 보내기</button>
              <button onClick={() => void me.reload()} className="rounded-full px-3 py-2 text-xs text-muted hover:text-white">인증했어요</button>
            </span>
          )}
        </div>
        <div className={cx("py-3", !me.data.emailVerified && "opacity-50")}>
          <div className="flex items-center gap-3"><b className="min-w-0 flex-1 text-sm">2. 휴대폰 인증</b>{me.data.phoneVerified && done}</div>
          {!me.data.phoneVerified && me.data.emailVerified && <div className="mt-3"><PhoneVerify onDone={() => void me.reload()} /></div>}
          {!me.data.phoneVerified && !me.data.emailVerified && <p className="mt-1 text-xs text-muted">이메일 인증 다음에 할 수 있어요.</p>}
        </div>
      </div>
    </div>
  );
}
