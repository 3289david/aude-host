"use client";
import { useRef, useState } from "react";
import { api } from "@/lib/api";
import { Button, Input, Field, toast } from "@/components/ui";
import { Captcha, type CaptchaHandle } from "@/components/Captcha";

export function ForgotForm() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const captcha = useRef<CaptchaHandle>(null);
  return (
    <div className="mx-auto max-w-md">
      {sent ? <p className="mt-6 text-muted">가입된 이메일이라면 재설정 링크를 보냈어요.</p> : (
        <form className="space-y-4 rounded-3xl border border-line bg-white/[0.03] p-7" onSubmit={async (e) => { e.preventDefault(); try { await api("/api/auth/password/forgot", { body: { email, altcha: await captcha.current?.token() } }); setSent(true); } catch (er) { toast.err(er); } }}>
          <Field label="이메일"><Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
          <Captcha ref={captcha} />
          <Button className="w-full">재설정 링크 받기</Button>
        </form>
      )}
    </div>
  );
}
