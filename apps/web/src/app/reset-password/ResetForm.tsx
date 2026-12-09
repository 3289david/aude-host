"use client";
import Link from "next/link";
import { navTo } from "@/components/TopLoader";
import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { api } from "@/lib/api";
import { Button, Input, Field, toast } from "@/components/ui";

function Form() {
  const sp = useSearchParams();
  const router = useRouter();
  const [pw, setPw] = useState("");
  // 메일의 링크로 오지 않았으면 (토큰 없음) 다시 받는 곳으로
  if (!sp.get("token")) return (
    <div className="rounded-3xl border border-line bg-white/[0.03] p-7 text-center">
      <p className="text-muted">메일로 받은 링크로 들어와야 바꿀 수 있어요.</p>
      <Link href="/forgot-password" className="mt-6 inline-block rounded-full bg-white px-6 py-3 text-sm font-bold text-[#05060a]">링크 다시 받기</Link>
    </div>
  );
  return (
    <form className="space-y-4 rounded-3xl border border-line bg-white/[0.03] p-7" onSubmit={async (e) => { e.preventDefault(); try { await api("/api/auth/password/reset", { body: { token: sp.get("token"), password: pw } }); toast.ok("바꿨어요. 다시 로그인해 주세요."); navTo(router, "/login"); } catch (er) { toast.err(er); } }}>
      <Field label="새 비밀번호 (8자 이상)"><Input type="password" minLength={8} required value={pw} onChange={(e) => setPw(e.target.value)} /></Field>
      <Button className="w-full">변경</Button>
    </form>
  );
}

export function ResetForm() {
  return <div className="mx-auto max-w-md"><Suspense><Form /></Suspense></div>;
}
