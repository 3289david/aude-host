"use client";
import { useState } from "react";
import { api } from "@/lib/api";
import { Button, Input, Field, toast } from "@/components/ui";

export function ForgotForm() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  return (
    <div className="mx-auto max-w-md">
      {sent ? <p className="mt-6 text-muted">가입된 이메일이라면 재설정 링크를 보냈습니다.</p> : (
        <form className="space-y-4 rounded-3xl border border-line bg-white/[0.03] p-7" onSubmit={async (e) => { e.preventDefault(); try { await api("/api/auth/password/forgot", { body: { email } }); setSent(true); } catch (er) { toast.err(er); } }}>
          <Field label="이메일"><Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
          <Button className="w-full">재설정 링크 받기</Button>
        </form>
      )}
    </div>
  );
}
