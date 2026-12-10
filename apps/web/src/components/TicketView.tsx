"use client";
import { useState } from "react";
import { api, dt } from "@/lib/api";
import { Button, Card, Textarea, StatusBadge, Loading, useApi, useAction } from "./ui";

type D = { ticket: { id: string; subject: string; status: string }; messages: { id: string; body: string; isStaff: boolean; isAi?: boolean; author: string; createdAt: string }[] };

export function TicketView({ id }: { id: string }) {
  const d = useApi<D>(`/api/tickets/${id}`);
  const [body, setBody] = useState("");
  const { busy, run } = useAction();
  if (!d.data) return <Loading error={d.error} />;
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="flex items-center justify-between"><h1 className="text-xl font-bold">{d.data.ticket.subject}</h1><StatusBadge s={d.data.ticket.status} /></div>
      {d.data.messages.map((m) => <Card key={m.id} className={m.isAi ? "border-accent/40" : m.isStaff ? "border-ok/50" : ""}><div className="mb-2 text-xs text-muted">{m.isAi ? "오드 도우미" : `${m.isStaff ? "Audest Hosting 지원팀 · " : ""}${m.author}`} · {dt(m.createdAt)}</div><div className="prose-plain text-sm">{m.body}</div></Card>)}
      {d.data.ticket.status !== "CLOSED" && <Card>
        <Textarea rows={5} className="font-sans" value={body} onChange={(e) => setBody(e.target.value)} placeholder="답장" />
        <div className="mt-3 flex gap-2"><Button disabled={!body} loading={busy === "r"} onClick={() => run("r", async () => { await api(`/api/tickets/${id}`, { body: { body } }); setBody(""); await d.reload(); })}>보내기</Button><Button variant="ghost" onClick={() => run("c", async () => { await api(`/api/tickets/${id}`, { body: { close: true } }); await d.reload(); })}>문의 닫기</Button></div>
      </Card>}
    </div>
  );
}
