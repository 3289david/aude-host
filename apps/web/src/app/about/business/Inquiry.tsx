"use client";
import { useRef, useState } from "react";
import { api } from "@/lib/api";
import { Button, Input, Textarea, Field, toast } from "@/components/ui";
import { Captcha, type CaptchaHandle } from "@/components/Captcha";

export function Inquiry() {
  const captcha = useRef<CaptchaHandle>(null);
  const [f, setF] = useState({ company: "", name: "", email: "", phone: "", message: "" }), [busy, setBusy] = useState(false), [done, setDone] = useState(false);
  const on = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  if (done) return <div role="status" className="pop-in mt-8 rounded-3xl border border-ok/40 bg-ok/10 p-8 text-center"><div className="text-xl font-bold">문의를 받았어요</div><p className="mt-2 text-sm text-muted">{f.email} 주소로 답해 드릴게요.</p></div>;
  return (
    <form className="mt-8 space-y-4 rounded-3xl border border-line bg-white/[0.03] p-6" onSubmit={async (e) => {
      e.preventDefault(); setBusy(true);
      try { await api("/api/business/inquiry", { body: { ...f, phone: f.phone || undefined, altcha: await captcha.current?.token() } }); setDone(true); } catch (er) { toast.err(er); } finally { setBusy(false); }
    }}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="회사 이름"><Input required minLength={2} value={f.company} onChange={on("company")} autoComplete="organization" /></Field>
        <Field label="담당자 이름"><Input required minLength={2} value={f.name} onChange={on("name")} autoComplete="name" /></Field>
        <Field label="이메일"><Input required type="email" value={f.email} onChange={on("email")} autoComplete="email" /></Field>
        <Field label="전화번호 (선택)"><Input value={f.phone} onChange={on("phone")} autoComplete="tel" inputMode="tel" /></Field>
      </div>
      <Field label="문의 내용"><Textarea required minLength={5} rows={5} value={f.message} onChange={on("message")} placeholder="쓰려는 기능과 인원, 지금 쓰는 서비스를 적어 주세요." /></Field>
      <Captcha ref={captcha} />
      <Button className="w-full" loading={busy}>문의 보내기</Button>
    </form>
  );
}
