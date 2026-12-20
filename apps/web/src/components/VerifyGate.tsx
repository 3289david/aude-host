"use client";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { Copy, useApi, useAction, cx } from "@/components/ui";

type Me = { email: string; emailVerified: boolean; phoneVerified: boolean };
type Method = "sms" | "call" | "sms_inbound" | "call_inbound";
type Started = { token: string; method: Method; codeLength: number; expiresAt: string; instruction: { sendTo: string | null; body: string | null; callTo: string | null; code: string | null; deadline: string } | null };
type Done = { ok: true } | { pending: true; message: string };

const METHODS: Record<Method, [string, string]> = {
  sms: ["문자로 받기", "문자로 온 숫자를 넣어요"],
  call: ["전화로 듣기", "전화가 오면 불러 주는 숫자를 넣어요"],
  sms_inbound: ["내가 문자 보내기", "정해진 번호로 문자를 보내요"],
  call_inbound: ["내가 전화 걸기", "정해진 번호로 전화해서 숫자를 눌러요"],
};
const telOf = (n: string) => { const d = n.replace(/\D/g, "").replace(/^82/, "0"); return d.length === 11 ? `${d.slice(0, 3)}-${d.slice(3, 7)}-${d.slice(7)}` : d.length === 10 ? `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}` : d.length === 8 ? `${d.slice(0, 4)}-${d.slice(4)}` : n; };

/** 휴대폰 인증: 번호를 넣고 방법을 고른다. 받는 방법은 숫자를 넣고, 보내는 방법은 보내면 저절로 끝난다 */
export function PhoneVerify({ onDone }: { onDone: () => void }) {
  const [phone, setPhone] = useState("");
  const [method, setMethod] = useState<Method>("sms");
  const [s, setS] = useState<Started | null>(null), [code, setCode] = useState(""), [waitMsg, setWaitMsg] = useState("");
  const methods = useApi<{ methods: Method[] }>("/api/me/phone/start");
  const { busy, run } = useAction();
  const okPhone = phone.replace(/\D/g, "").length === 11;
  const start = (m = method) => run("start", async () => { setCode(""); setWaitMsg(""); setS(await api<Started>("/api/me/phone/start", { body: { phone, method: m } })); });
  const confirm = () => run("confirm", async () => { const r = await api<Done>("/api/me/phone/confirm", { body: { token: s!.token, code: code || undefined } }); if ("ok" in r) onDone(); else setWaitMsg(r.message); }, "휴대폰 인증을 마쳤어요.");
  const back = () => { if (s) void api("/api/me/phone/confirm", { method: "DELETE", body: { token: s.token } }).catch(() => undefined); setS(null); };
  const inbound = s?.method === "sms_inbound" || s?.method === "call_inbound";

  // 내가 보내는 방법: 4초마다 도착했는지 본다
  useEffect(() => {
    if (!s || !inbound) return;
    let stop = false;
    const tick = async () => {
      if (stop) return;
      const r = await api<Done>("/api/me/phone/confirm", { body: { token: s.token } }).catch(() => null);
      if (r && "ok" in r) { stop = true; onDone(); return; }
      setTimeout(() => void tick(), 4000);
    };
    const first = setTimeout(() => void tick(), 4000);
    return () => { stop = true; clearTimeout(first); };
  }, [s, inbound, onDone]);

  if (!s) {
    const list = methods.data?.methods ?? ["sms"];
    return (
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (okPhone) void start(); }}>
        <input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" autoComplete="tel" aria-label="휴대폰 번호" placeholder="010-1234-5678" maxLength={13}
          className="w-full rounded-full border border-line bg-white/[0.03] px-5 py-2.5 text-sm outline-none focus:border-accent" />
        {list.length > 1 && <div className="grid gap-2 sm:grid-cols-2">{list.map((m) => (
          <button type="button" key={m} onClick={() => setMethod(m)} className={cx("rounded-2xl border px-4 py-3 text-left transition", method === m ? "border-accent bg-accent/15" : "border-line hover:bg-white/5")}>
            <div className="text-sm font-bold">{METHODS[m][0]}</div><div className="text-xs text-muted">{METHODS[m][1]}</div>
          </button>
        ))}</div>}
        <button disabled={!okPhone || busy === "start"} className="rounded-full bg-white px-5 py-2.5 text-sm font-bold text-[#05060a] disabled:opacity-40">{busy === "start" ? "준비 중…" : "인증하기"}</button>
      </form>
    );
  }

  const i = s.instruction;
  return (
    <div className="space-y-3">
      {s.method === "sms" || s.method === "call" ? <>
        <p className="text-sm text-white/80">{s.method === "sms" ? `${telOf(phone)} 으로 보낸 문자의 숫자 ${s.codeLength}자리를 넣어 주세요.` : `${telOf(phone)} 으로 전화를 걸고 있어요. 불러 주는 숫자 ${s.codeLength}자리를 넣어 주세요.`}</p>
        <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); void confirm(); }}>
          <input value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 8))} inputMode="numeric" autoComplete="one-time-code" aria-label="인증 숫자" placeholder={"0".repeat(s.codeLength)}
            className="w-40 rounded-full border border-line bg-white/[0.03] px-5 py-2.5 text-center font-mono text-sm tracking-widest outline-none focus:border-accent" />
          <button disabled={code.length < s.codeLength || busy === "confirm"} className="rounded-full bg-white px-5 py-2.5 text-sm font-bold text-[#05060a] disabled:opacity-40">{busy === "confirm" ? "확인 중…" : "확인"}</button>
        </form>
      </> : s.method === "sms_inbound" ? <>
        <p className="text-sm text-white/80">이 휴대폰으로 아래 내용을 <b>{telOf(i?.sendTo ?? "")}</b> 번호로 문자 보내 주세요. 보내면 저절로 끝나요.</p>
        <div className="flex items-center gap-2 rounded-2xl bg-black/30 px-4 py-3"><code className="min-w-0 flex-1 break-all font-mono text-sm text-accent">{i?.body ?? i?.code}</code><Copy text={i?.body ?? i?.code ?? ""} /></div>
        <a href={`sms:${i?.sendTo ?? ""}?&body=${encodeURIComponent(i?.body ?? i?.code ?? "")}`} className="inline-block rounded-full border border-white/20 px-5 py-2.5 text-sm font-semibold md:hidden">문자 앱 열기</a>
      </> : <>
        <p className="text-sm text-white/80">이 휴대폰으로 <b>{telOf(i?.callTo ?? "")}</b> 에 전화해서 아래 숫자를 누르고 # 을 눌러 주세요. 끝나면 저절로 넘어가요.</p>
        <div className="flex items-center gap-2 rounded-2xl bg-black/30 px-4 py-3"><code className="min-w-0 flex-1 font-mono text-lg tracking-widest text-accent">{i?.code}</code></div>
        <a href={`tel:${i?.callTo ?? ""}`} className="inline-block rounded-full border border-white/20 px-5 py-2.5 text-sm font-semibold md:hidden">전화 걸기</a>
      </>}
      {inbound && <p className="text-xs text-muted">{waitMsg || "기다리는 중이에요…"}</p>}
      <div className="flex flex-wrap gap-3 text-xs text-muted">
        {!inbound && <button type="button" disabled={busy === "start"} onClick={() => void start(s.method)} className="hover:text-white">다시 보내기</button>}
        <button type="button" onClick={back} className="hover:text-white">다른 방법 · 번호 바꾸기</button>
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
