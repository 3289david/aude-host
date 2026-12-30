"use client";
import { useEffect, useState } from "react";
import { cx } from "@/components/ui";
import { MsLogo } from "@/components/MsLogo";

type Info = { name: string; bedrock: boolean; /** 계정으로 등록하는 주소 (없으면 이름 입력) */ login: string | null };

/** 링크 하나로 화이트리스트 등록: 마인크래프트 계정으로 로그인하면 끝 */
export function Join({ token }: { token: string }) {
  const [info, setInfo] = useState<Info | null>(null);
  const [err, setErr] = useState("");
  const [name, setName] = useState("");
  const [edition, setEdition] = useState<"java" | "bedrock">("java");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState("");

  // 계정 로그인에서 돌아온 결과
  useEffect(() => {
    const q = new URLSearchParams(location.search), ok = q.get("done"), no = q.get("mcError");
    if (!ok && !no) return;
    if (ok) setDone(ok); else setErr(no!);
    history.replaceState(null, "", location.pathname);
  }, []);
  useEffect(() => {
    fetch(`/api/join/${token}`).then(async (r) => { const j = await r.json(); if (!r.ok) throw new Error(j.error ?? "쓸 수 없는 링크예요."); setInfo(j); })
      .catch((e) => setErr(e instanceof Error ? e.message : String(e)));
  }, [token]);

  const submit = async () => {
    setBusy(true); setErr("");
    try {
      const r = await fetch(`/api/join/${token}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name, edition }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? "등록하지 못했어요.");
      setDone(j.name);
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  };

  return (
    <div className="theme-dark grid min-h-screen place-items-center bg-[radial-gradient(60%_50%_at_50%_0%,rgba(139,107,255,.25),transparent)] bg-[#05060a] px-5 text-white">
      <div className="w-full max-w-md">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img loading="lazy" decoding="async" src="/img/thumb/minecraft.webp" alt="" className="mx-auto mb-6 h-32 w-44 rounded-3xl object-cover" />
        {!info && !err && <p className="text-center text-white/60">불러오는 중…</p>}
        {!info && err && <p className="text-center text-white/70">{err}</p>}
        {info && !done && (
          <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-7">
            <div className="text-center text-sm text-white/50">화이트리스트 등록</div>
            <h1 className="mt-1 text-center text-2xl font-extrabold">{info.name}</h1>
            {info.bedrock && (
              <div className="mt-6 grid grid-cols-2 gap-2 rounded-full bg-white/5 p-1">
                {(["java", "bedrock"] as const).map((e) => <button key={e} onClick={() => setEdition(e)} className={cx("rounded-full py-2 text-sm font-semibold transition", edition === e ? "bg-white text-[#05060a]" : "text-white/60")}>{e === "java" ? "자바" : "베드락"}</button>)}
              </div>
            )}
            {info.login ? (
              <>
                {err && <p className="mt-5 text-center text-sm text-red-400">{err}</p>}
                <a href={`${info.login}&edition=${edition}`} className="mt-5 flex w-full items-center justify-center gap-3 rounded-full bg-white py-3.5 font-bold text-[#05060a] transition hover:-translate-y-px"><MsLogo />Microsoft 계정으로 등록</a>
                <p className="mt-3 text-center text-xs text-white/50">마인크래프트를 하는 계정으로 로그인해 주세요. 닉네임만 확인해요.</p>
              </>
            ) : <>
            <input value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && name.trim().length >= 3) void submit(); }}
              placeholder={edition === "java" ? "마인크래프트 닉네임" : "Xbox 게이머태그"} maxLength={16} autoFocus
              className="mt-5 w-full rounded-2xl border border-white/15 bg-white/[0.04] px-5 py-4 text-center text-lg font-bold outline-none focus:border-[#8b6bff] focus:ring-4 focus:ring-[#8b6bff]/25" />
            {err && <p className="mt-3 text-center text-sm text-red-400">{err}</p>}
            <button disabled={busy || name.trim().length < 3} onClick={() => void submit()} className="mt-4 w-full rounded-full bg-white py-3.5 font-bold text-[#05060a] transition hover:-translate-y-px disabled:opacity-40">{busy ? "등록 중…" : "등록하기"}</button>
            </>}
          </div>
        )}
        {done && (
          <div className="rounded-3xl border border-emerald-400/30 bg-emerald-400/10 p-7 text-center">
            <div className="text-4xl">✅</div>
            <h1 className="mt-3 text-2xl font-extrabold">등록됐어요!</h1>
            <p className="mt-2 text-white/70"><b className="text-white">{done}</b> 으로 <b className="text-white">{info?.name}</b> 에 들어갈 수 있어요.</p>
          </div>
        )}
      </div>
    </div>
  );
}
