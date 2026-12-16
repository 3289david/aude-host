"use client";
import { useState } from "react";
import { api } from "@/lib/api";
import { Button, useAction } from "@/components/ui";

export function Approve({ c, t, name, by }: { c: string; t: string; name: string; by: string }) {
  const { busy, run } = useAction(), [done, setDone] = useState(false);
  return (
    <div className="mx-auto max-w-md py-16 text-center">
      {done ? <div role="status"><h1 className="text-2xl font-extrabold">승인했어요</h1><p className="mt-2 text-muted">이 창은 닫아도 돼요.</p></div> : <>
        <h1 className="break-all text-3xl font-extrabold">{name}</h1><p className="mt-3 text-white/80"><b>{by}</b> 계정이 이 도메인을 Audest에 연결하려고 해요.</p><p className="mt-2 text-sm text-muted">승인하면 이 계정이 DNS를 관리할 수 있어요. 모르는 계정이면 창을 닫아 주세요.</p>
        <Button className="mt-8 !px-8 !py-3.5 !text-base" loading={busy === "ok"} onClick={() => void run("ok", async () => { await api("/api/domain-claims", { body: { c, t } }); setDone(true); })}>승인</Button></>}
    </div>
  );
}
