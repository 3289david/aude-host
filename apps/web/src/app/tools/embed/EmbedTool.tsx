"use client";
import { copyText } from "@/lib/copy";
import { useMemo, useState } from "react";
import { cx } from "@/components/ui";

type Field = { name: string; value: string; inline: boolean };
type E = { username: string; content: string; title: string; url: string; description: string; color: string; image: string; thumbnail: string; footer: string; fields: Field[] };
const inp = "w-full min-w-0 rounded-xl border border-line bg-white/[0.04] px-3 py-2 text-sm outline-none focus:border-accent";
const HOOK_RE = /^https:\/\/(?:ptb\.|canary\.)?discord(?:app)?\.com\/api\/webhooks\/\d+\/[\w-]+$/;

/** 아주 간단한 디스코드 마크다운 (굵게 · 기울임 · 코드 · 줄바꿈) */
function Md({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g);
  return <>{parts.map((p, i) => p.startsWith("**") ? <b key={i}>{p.slice(2, -2)}</b> : p.startsWith("`") ? <code key={i} className="rounded bg-black/40 px-1 text-[0.85em]">{p.slice(1, -1)}</code> : p.startsWith("*") && p.length > 2 ? <i key={i}>{p.slice(1, -1)}</i> : <span key={i}>{p}</span>)}</>;
}

export function EmbedTool() {
  const [e, setE] = useState<E>({ username: "", content: "", title: "서버 업데이트 안내", url: "", description: "**1.21.4** 로 업데이트했어요!\n새 이벤트도 열렸으니 접속해 보세요.", color: "#8b6cff", image: "", thumbnail: "", footer: "우리 서버", fields: [{ name: "주소", value: "play.example.com", inline: true }, { name: "버전", value: "1.21.4", inline: true }] });
  const [hook, setHook] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof E, v: string) => setE((x) => ({ ...x, [k]: v }));
  const payload = useMemo(() => {
    const em: Record<string, unknown> = { color: parseInt(e.color.slice(1), 16) };
    if (e.title) em.title = e.title; if (e.url) em.url = e.url; if (e.description) em.description = e.description;
    if (e.image) em.image = { url: e.image }; if (e.thumbnail) em.thumbnail = { url: e.thumbnail }; if (e.footer) em.footer = { text: e.footer };
    const f = e.fields.filter((x) => x.name && x.value); if (f.length) em.fields = f;
    return { ...(e.username ? { username: e.username } : {}), ...(e.content ? { content: e.content } : {}), embeds: [em] };
  }, [e]);
  const json = JSON.stringify(payload, null, 2);
  const send = async () => {
    setBusy(true); setMsg(null);
    try {
      // 브라우저에서 디스코드로 바로 보낸다 (웹훅 주소는 우리 서버로 가지 않아요)
      const r = await fetch(hook, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      setMsg(r.ok ? { ok: true, text: "보냈어요!" } : { ok: false, text: `디스코드가 거절했어요 (${r.status}). 웹훅 주소와 내용을 확인해 주세요.` });
    } catch { setMsg({ ok: false, text: "보내지 못했어요. 웹훅 주소를 확인해 주세요." }); }
    setBusy(false);
  };
  const copy = async () => { setMsg((await copyText(json)) ? { ok: true, text: "JSON을 복사했어요." } : { ok: false, text: "복사하지 못했어요." }); };
  return (
    <div className="mx-auto grid max-w-6xl gap-6 lg:grid-cols-2">
      <section className="space-y-3 rounded-3xl border border-line bg-white/[0.03] p-6">
        <div className="grid grid-cols-2 gap-2"><input value={e.username} onChange={(x) => set("username", x.target.value)} placeholder="보내는 이름 (선택)" className={inp} /><div className="flex items-center gap-2"><input type="color" value={e.color} onChange={(x) => set("color", x.target.value)} className="h-9 w-12 cursor-pointer rounded-lg bg-transparent" aria-label="색" /><span className="text-sm text-muted">옆줄 색</span></div></div>
        <textarea value={e.content} onChange={(x) => set("content", x.target.value)} rows={2} maxLength={2000} placeholder="임베드 위에 보이는 메시지 (선택, @everyone 등)" className={inp} />
        <input value={e.title} onChange={(x) => set("title", x.target.value)} maxLength={256} placeholder="제목" className={inp} />
        <input value={e.url} onChange={(x) => set("url", x.target.value)} placeholder="제목 링크 (선택)" className={inp} />
        <textarea value={e.description} onChange={(x) => set("description", x.target.value)} rows={4} maxLength={4096} placeholder="내용 (**굵게**, *기울임*, `코드`)" className={inp} />
        <div className="space-y-2">
          {e.fields.map((f, i) => (
            <div key={i} className="flex gap-2">
              <input value={f.name} onChange={(x) => setE((s) => ({ ...s, fields: s.fields.map((y, j) => (j === i ? { ...y, name: x.target.value } : y)) }))} placeholder="항목 이름" className={cx(inp, "w-1/3")} />
              <input value={f.value} onChange={(x) => setE((s) => ({ ...s, fields: s.fields.map((y, j) => (j === i ? { ...y, value: x.target.value } : y)) }))} placeholder="값" className={inp} />
              <label className="flex shrink-0 items-center gap-1 text-xs text-muted"><input type="checkbox" checked={f.inline} onChange={(x) => setE((s) => ({ ...s, fields: s.fields.map((y, j) => (j === i ? { ...y, inline: x.target.checked } : y)) }))} />한 줄</label>
              <button onClick={() => setE((s) => ({ ...s, fields: s.fields.filter((_, j) => j !== i) }))} className="shrink-0 px-1 text-muted hover:text-bad" aria-label="항목 지우기">✕</button>
            </div>
          ))}
          {e.fields.length < 25 && <button onClick={() => setE((s) => ({ ...s, fields: [...s.fields, { name: "", value: "", inline: true }] }))} className="text-sm text-accent">+ 항목 추가</button>}
        </div>
        <div className="grid grid-cols-2 gap-2"><input value={e.thumbnail} onChange={(x) => set("thumbnail", x.target.value)} placeholder="작은 그림 주소 (선택)" className={inp} /><input value={e.image} onChange={(x) => set("image", x.target.value)} placeholder="큰 그림 주소 (선택)" className={inp} /></div>
        <input value={e.footer} onChange={(x) => set("footer", x.target.value)} maxLength={2048} placeholder="아래 작은 글씨 (선택)" className={inp} />
      </section>
      <section className="space-y-4">
        <div className="rounded-3xl bg-[#313338] p-5">
          <div className="flex gap-3">
            <div className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#5865F2] text-sm font-bold text-white">{(e.username || "웹훅").slice(0, 1)}</div>
            <div className="min-w-0 flex-1">
              <div className="text-[15px] font-semibold text-white">{e.username || "웹훅"} <span className="ml-1 rounded bg-[#5865F2] px-1 text-[10px] font-bold">앱</span></div>
              {e.content && <div className="mt-1 whitespace-pre-wrap text-[15px] text-[#dbdee1]"><Md text={e.content} /></div>}
              <div className="mt-2 max-w-[520px] rounded border-l-4 bg-[#2b2d31] p-3 pr-4" style={{ borderColor: e.color }}>
                <div className="flex gap-3">
                  <div className="min-w-0 flex-1">
                    {e.title && <div className={cx("font-semibold", e.url ? "text-[#00a8fc]" : "text-white")}>{e.title}</div>}
                    {e.description && <div className="mt-1 whitespace-pre-wrap text-sm text-[#dbdee1]"><Md text={e.description} /></div>}
                    {e.fields.some((f) => f.name && f.value) && (
                      <div className="mt-2 grid grid-cols-3 gap-x-4 gap-y-2">
                        {e.fields.filter((f) => f.name && f.value).map((f, i) => <div key={i} className={f.inline ? "" : "col-span-3"}><div className="text-xs font-semibold text-white">{f.name}</div><div className="whitespace-pre-wrap text-sm text-[#dbdee1]"><Md text={f.value} /></div></div>)}
                      </div>
                    )}
                  </div>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {e.thumbnail && <img src={e.thumbnail} alt="" className="h-20 w-20 shrink-0 rounded object-cover" />}
                </div>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {e.image && <img src={e.image} alt="" className="mt-3 max-h-72 rounded" />}
                {e.footer && <div className="mt-2 text-xs text-[#b5bac1]">{e.footer}</div>}
              </div>
            </div>
          </div>
        </div>
        <div className="space-y-2 rounded-3xl border border-line bg-white/[0.03] p-5">
          <input value={hook} onChange={(x) => setHook(x.target.value.trim())} placeholder="웹훅 주소 (채널 설정 → 연동 → 웹후크)" className={inp} />
          <div className="flex flex-wrap items-center gap-2">
            <button disabled={busy || !HOOK_RE.test(hook)} onClick={() => void send()} className="rounded-full bg-[#5865F2] px-5 py-2 text-sm font-bold text-white disabled:opacity-40">{busy ? "보내는 중…" : "디스코드로 보내기"}</button>
            <button onClick={() => void copy()} className="rounded-full border border-line px-5 py-2 text-sm font-bold hover:border-accent">JSON 복사</button>
            {msg && <span className={cx("text-sm", msg.ok ? "text-ok" : "text-bad")}>{msg.text}</span>}
          </div>
          <p className="text-xs text-muted">웹훅 주소는 내 브라우저에서 디스코드로 바로 보내고, 우리 서버에 저장하지 않아요.</p>
        </div>
      </section>
    </div>
  );
}
