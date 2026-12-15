"use client";
import { useState } from "react";
import { api } from "@/lib/api";
import { Button, Modal, Input, Field, useApi, useAction, ask, toast } from "@/components/ui";

export const box = "rounded-3xl border border-line bg-white/[0.02] p-6";
export const area = "w-full rounded-xl border border-line bg-white/[0.04] px-3.5 py-2.5 font-mono text-xs outline-none focus:border-accent";
export function Head({ title, sub, children }: { title: string; sub?: React.ReactNode; children?: React.ReactNode }) {
  return <div className="mb-6 flex flex-wrap items-end justify-between gap-3"><div><h1 className="text-3xl font-extrabold tracking-tight">{title}</h1>{sub && <p className="mt-1 text-sm text-muted">{sub}</p>}</div><div className="flex gap-2">{children}</div></div>;
}
export const None = ({ children }: { children: React.ReactNode }) => <div className="rounded-3xl border border-dashed border-line p-12 text-center text-sm text-muted">{children}</div>;
/** 콘솔 하나의 상태: 읽기 · 실행 · 지우기 확인 */
export function useCloud<T>(query: string | null) {
  const d = useApi<T>(query === null ? null : `/api/cloud?${query}`), { busy, run } = useAction();
  const act = async <R = unknown,>(body: Record<string, unknown>, ok?: string): Promise<R | undefined> => { let r: R | undefined; await run(String(body.do), async () => { r = await api<R>("/api/cloud", { body }); await d.reload(); }, ok); return r; };
  const del = async (q: string, body: Record<string, unknown>) => { if (await ask.confirm(q)) await act(body, "지웠어요."); };
  return { ...d, busy, act, del };
}
export function Create({ open, onClose, title, children, busy, onSubmit, ready = true, label = "만들기" }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode; busy?: boolean; ready?: boolean; label?: string; onSubmit: () => void }) {
  return <Modal open={open} onClose={onClose} title={title}><form className="space-y-4" onSubmit={(e) => { e.preventDefault(); onSubmit(); }}>{children}<Button className="w-full" loading={busy} disabled={!ready}>{label}</Button></form></Modal>;
}
/** 비밀 값을 보기 전에 본인 확인 */
export function Reveal({ name, onClose }: { name: string | null; onClose: () => void }) {
  const me = useApi<{ totpEnabled: boolean; hasPassword: boolean }>("/api/me"), [v, setV] = useState(""), [val, setVal] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const close = () => { setV(""); setVal(null); onClose(); };
  return (
    <Modal open={!!name} onClose={close} title={name ?? ""}>
      {val !== null ? <pre className="max-h-72 overflow-auto whitespace-pre-wrap break-all rounded-xl bg-black/40 p-4 font-mono text-sm">{val}</pre> : (
        <form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); setBusy(true); try { setVal((await api<{ value: string }>("/api/cloud", { body: { do: "secret.read", name, secret: v } })).value); } catch (er) { toast.err(er); } finally { setBusy(false); } }}>
          {me.data?.totpEnabled ? <Field label="인증 앱 숫자"><Input autoFocus value={v} onChange={(e) => setV(e.target.value)} autoComplete="one-time-code" /></Field> : me.data?.hasPassword ? <Field label="비밀번호"><Input autoFocus type="password" value={v} onChange={(e) => setV(e.target.value)} autoComplete="current-password" /></Field> : null}
          <Button className="w-full" loading={busy}>값 보기</Button>
        </form>
      )}
    </Modal>
  );
}
