"use client";
import { api, bytes, ago } from "@/lib/api";
import { Badge, Button, Copy, Input, Loading, ask, useAction, useApi, Sparkline } from "@/components/ui";
import { Fold, Folds } from "@/components/Fold";
import { Ip6Rules, type Rule } from "@/components/Ip6Rules";
import type { TabProps } from "../types";

type Addr = { id: string; address: string; kind: string; label: string | null; ptr: string | null; rules: Rule[]; openServerPorts: boolean; rxBytes: number; txBytes: number; conns: number; lastSeenAt: string | null };
type Usage = { addressId: string; hour: string; rx: number; tx: number };
type Data = { addresses: Addr[]; usage: Usage[]; limit: number; ptrReady: boolean; live: boolean };

/** 서버의 IPv6: 기본 주소, 더 받은 주소, 방화벽, 역방향 DNS, 트래픽 */
export function Ipv6({ s }: TabProps) {
  const d = useApi<Data>(`/api/servers/${s.id}/ipv6`);
  const { busy, run } = useAction();
  if (!d.data) return <Loading error={d.error} />;
  const { addresses, usage, limit, ptrReady, live } = d.data;
  const post = (body: Record<string, unknown>, msg?: string) => run(String(body.do), async () => { await api(`/api/servers/${s.id}/ipv6`, { body }); await d.reload(); }, msg);
  const extra = addresses.filter((a) => a.kind !== "main").length;

  if (!addresses.length) {
    return (
      <div className="rounded-3xl border border-line bg-white/[0.02] p-8 text-center">
        <p className="font-bold">이 서버가 있는 곳에는 아직 IPv6 가 준비되지 않았어요.</p>
        <p className="mt-2 text-sm text-muted">준비되면 이 서버에 IPv6 주소가 자동으로 하나 생겨요.</p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {!live && <p className="rounded-2xl bg-warn/10 px-5 py-3 text-sm text-warn">주소는 받았고, 서버 쪽 연결을 준비하고 있어요. 곧 쓸 수 있어요.</p>}
      <Folds>
        {addresses.map((a) => {
          const pts = usage.filter((u) => u.addressId === a.id).map((u) => u.rx + u.tx);
          return (
            <div key={a.id}>
              <div className="flex flex-wrap items-center justify-between gap-4 px-6 py-5">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="break-all font-mono font-bold">{a.address}</span><Copy text={a.address} />
                    {a.kind === "main" ? <Badge tone="brand">기본 · 나가는 주소</Badge> : <Badge>{a.label ?? (a.kind === "api" ? "API 로 받음" : "더 받은 주소")}</Badge>}
                  </div>
                  <p className="mt-1 text-sm text-muted">받기 {bytes(a.rxBytes)} · 보내기 {bytes(a.txBytes)} · 연결 {a.conns}개{a.lastSeenAt ? ` · ${ago(a.lastSeenAt)} 사용` : ""}</p>
                </div>
                {pts.length > 1 && <div className="w-32"><Sparkline points={pts} height={32} /></div>}
              </div>
              <Fold title="방화벽" sub={a.openServerPorts ? "서버 포트만 열려 있어요" : "규칙에 맞는 연결만 들어와요"} value={`규칙 ${a.rules.length}개`}>
                <Ip6Rules rules={a.rules} open={a.openServerPorts} busy={busy === "rules"} onSave={(rules, open) => void post({ do: "rules", addressId: a.id, rules, openServerPorts: open }, "방화벽을 저장했어요.")} />
              </Fold>
              <Fold title="역방향 DNS" sub="이 주소를 이름으로 보여 줘요. 메일 서버에 필요해요." value={a.ptr ?? "없음"}>
                <Ptr a={a} ready={ptrReady} busy={busy === "ptr"} save={(host) => void post({ do: "ptr", addressId: a.id, host }, host ? "역방향 DNS 를 저장했어요." : "역방향 DNS 를 지웠어요.")} />
              </Fold>
              {a.kind !== "main" && (
                <div className="flex justify-end gap-4 px-6 pb-5 text-sm">
                  <button className="text-muted hover:text-white" onClick={async () => { const v = await ask.prompt("이 주소의 이름", a.label ?? ""); if (v !== null) void post({ do: "label", addressId: a.id, label: v }); }}>이름 바꾸기</button>
                  <button className="text-bad" onClick={async () => { if (await ask.confirm(`${a.address} 를 돌려줄까요? 이 주소로 오던 연결이 끊겨요.`)) void post({ do: "remove", addressId: a.id }, "주소를 돌려줬어요."); }}>돌려주기</button>
                </div>
              )}
            </div>
          );
        })}
      </Folds>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-line px-6 py-5">
        <div><p className="font-bold">주소 더 받기</p><p className="text-sm text-muted">서버마다 {limit + 1}개까지 무료예요. 지금 {addresses.length}개.</p></div>
        <Button loading={busy === "add"} disabled={extra >= limit} onClick={async () => { const v = await ask.prompt("새 주소의 이름 (비워도 돼요)", "", { placeholder: "예: 두 번째 봇" }); if (v !== null) void post({ do: "add", label: v }, "주소를 하나 더 받았어요."); }}>더 받기</Button>
      </div>
      <p className="text-sm text-muted">이 서버가 밖으로 보내는 요청은 기본 주소로 나가요. 다른 사람과 주소를 나눠 쓰지 않아서, 남의 봇 때문에 막히지 않아요.</p>
    </div>
  );
}

function Ptr({ a, ready, busy, save }: { a: Addr; ready: boolean; busy: boolean; save: (host: string) => void }) {
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save(String(new FormData(e.currentTarget).get("host") ?? "")); }}>
      <p className="text-sm text-muted">먼저 그 이름의 AAAA 레코드가 <span className="font-mono">{a.address}</span> 를 가리키게 해 주세요. 남의 이름을 쓰지 못하게 확인해요.</p>
      <Input name="host" defaultValue={a.ptr ?? ""} placeholder="예: bot.mine.pub" />
      {!ready && <p className="text-xs text-warn">저장은 되고, 역방향 DNS 가 켜지면 바로 반영돼요.</p>}
      <div className="flex justify-end"><Button loading={busy} type="submit">저장</Button></div>
    </form>
  );
}
