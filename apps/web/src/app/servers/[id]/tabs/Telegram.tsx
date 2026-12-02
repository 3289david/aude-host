"use client";
import { useState } from "react";
import { api, dt } from "@/lib/api";
import { Button, Card, Input, Field, Loading, useApi, useAction, Badge } from "@/components/ui";
import type { TabProps } from "../types";

type Info = { bot?: { username: string; first_name: string }; webhook?: { url: string; pending_update_count: number; last_error_message?: string; last_error_date?: number }; mode?: string; error?: string };

export function Telegram({ s, reload }: TabProps) {
  const info = useApi<Info>(`/api/servers/${s.id}/telegram`);
  const [token, setToken] = useState("");
  const [path, setPath] = useState("/telegram");
  const { busy, run } = useAction();
  if (!info.data) return <Loading error={info.error} />;
  const d = info.data;
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Card title="봇 토큰">
        {d.bot ? <p className="mb-3 text-sm">연결된 봇: <b>@{d.bot.username}</b> ({d.bot.first_name})</p> : <p className="mb-3 text-sm text-muted">{d.error ?? "토큰이 없습니다."}</p>}
        <Field label="BotFather 토큰" hint="저장하면 BOT_TOKEN 환경변수로 봇에 전달됩니다."><Input type="password" value={token} onChange={(e) => setToken(e.target.value)} placeholder="123456789:AA..." /></Field>
        <Button className="mt-3" disabled={!token} loading={busy === "t"} onClick={() => run("t", async () => { await api(`/api/servers/${s.id}/telegram`, { body: { token } }); setToken(""); await info.reload(); }, "토큰을 저장했습니다.")}>저장 · 검증</Button>
      </Card>
      <Card title="업데이트 방식">
        <p className="text-sm">현재: <Badge tone="brand">{d.mode ?? s.botMode ?? "POLLING"}</Badge></p>
        {d.webhook?.url && <p className="mt-2 break-all text-xs text-muted">Webhook {d.webhook.url} · 대기 {d.webhook.pending_update_count}{d.webhook.last_error_message ? ` · 마지막 오류 ${d.webhook.last_error_message} (${dt(new Date((d.webhook.last_error_date ?? 0) * 1000))})` : ""}</p>}
        <div className="mt-4"><Field label="Webhook 경로" hint="봇 코드는 WEBHOOK_URL / WEBHOOK_SECRET 환경변수를 읽어 이 경로로 받도록 작성하세요."><Input value={path} onChange={(e) => setPath(e.target.value)} /></Field></div>
        <div className="mt-3 flex gap-2">
          <Button variant="subtle" loading={busy === "p"} onClick={() => run("p", async () => { await api(`/api/servers/${s.id}/telegram`, { body: { mode: "POLLING" } }); await info.reload(); await reload(); }, "Polling 으로 전환하고 재시작했습니다.")}>Polling</Button>
          <Button loading={busy === "w"} onClick={() => run("w", async () => { await api(`/api/servers/${s.id}/telegram`, { body: { mode: "WEBHOOK", path } }); await info.reload(); await reload(); }, "Webhook 으로 전환하고 재시작했습니다.")}>Webhook</Button>
        </div>
      </Card>
    </div>
  );
}
