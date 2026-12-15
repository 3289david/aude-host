"use client";
import { useState } from "react";
import { api } from "@/lib/api";
import { Button, Input, toast } from "@/components/ui";

/** 메일 검사 프로그램이 링크를 먼저 열어도 로그인되지 않게, 버튼을 눌러야 로그인한다 */
export function MagicLogin({ token, next }: { token: string; next: string }) {
  const [busy, setBusy] = useState(false), [need, setNeed] = useState(false), [totp, setTotp] = useState("");
  const go = async () => {
    setBusy(true);
    try {
      const r = await api<{ needsTotp?: boolean }>("/api/auth/magic/verify", { body: { token, totp: totp || undefined } });
      if (r.needsTotp) { setNeed(true); setBusy(false); return; }
      window.location.href = next;
    } catch (e) { toast.err(e); setBusy(false); }
  };
  return (
    <form onSubmit={(e) => { e.preventDefault(); void go(); }} className="space-y-3">
      <p className="text-sm text-muted">{need ? "인증 앱의 6자리 숫자나 백업 코드를 적어 주세요." : "버튼을 누르면 이 브라우저에서 로그인해요."}</p>
      {need && <Input autoFocus value={totp} onChange={(e) => setTotp(e.target.value)} autoComplete="one-time-code" aria-label="2단계 인증 코드" />}
      <Button className="w-full" loading={busy} disabled={!token}>로그인하기</Button>
    </form>
  );
}
