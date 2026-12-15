"use client";
import { useState } from "react";
import { api } from "@/lib/api";
import { Button, Input, toast } from "@/components/ui";

export function QrApprove({ id }: { id: string }) {
  const [n, setN] = useState(""), [done, setDone] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const send = async (ok: boolean) => {
    setBusy(true);
    try { await api("/api/auth/qr/approve", { body: { id, number: n, ok } }); setDone(ok ? "컴퓨터에서 로그인했어요. 이 화면은 닫아도 돼요." : "로그인을 취소했어요."); }
    catch (e) { toast.err(e); if (ok) setDone("로그인하지 않았어요. 컴퓨터에서 QR 을 새로 만들어 주세요."); } finally { setBusy(false); }
  };
  if (done) return <p role="status" className="mt-5 text-sm font-semibold">{done}</p>;
  return (
    <div className="mt-5 space-y-3">
      <label className="block text-sm">컴퓨터 화면에 보이는 두 자리 숫자를 적어 주세요
        <Input value={n} onChange={(e) => setN(e.target.value.replace(/\D/g, "").slice(0, 2))} inputMode="numeric" className="mt-2 text-center text-2xl font-extrabold" />
      </label>
      <div className="grid grid-cols-2 gap-2"><Button variant="ghost" disabled={busy} onClick={() => void send(false)}>취소</Button><Button loading={busy} disabled={n.length !== 2} onClick={() => void send(true)}>로그인시키기</Button></div>
    </div>
  );
}
