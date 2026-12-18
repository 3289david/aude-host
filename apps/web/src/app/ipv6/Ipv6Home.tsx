"use client";
import Link from "next/link";
import { api, bytes, ago, dt } from "@/lib/api";
import { Badge, Button, Copy, Loading, ask, useAction, useApi, toast } from "@/components/ui";
import { Fold, Folds } from "@/components/Fold";
import { Ip6Rules, type Rule } from "@/components/Ip6Rules";

type Addr = { id: string; address: string; kind: string; label: string | null; serverId: string | null; serverName: string | null; serverStatus: string | null; rxBytes: number; txBytes: number; conns: number; lastSeenAt: string | null };
type Tunnel = { id: string; name: string; cidr: string; rules: Rule[]; rxBytes: number; txBytes: number; handshakeAt: string | null; createdAt: string };
type Data = { addresses: Addr[]; tunnels: Tunnel[]; limits: { extraPerServer: number; tunnels: number }; backups: { id: string; createdAt: string }[] };

const KIND: Record<string, string> = { main: "기본", extra: "더 받음", api: "API" };

export function Ipv6Home({ links }: { links: { anywhere: string; api: string } }) {
  const d = useApi<Data>("/api/ipv6");
  const { busy, run } = useAction();
  if (!d.data) return <Loading error={d.error} />;
  const { addresses, tunnels, limits, backups } = d.data;
  const post = <T,>(body: Record<string, unknown>, msg?: string) => run(String(body.do), async () => { const r = await api<T>("/api/ipv6", { body }); await d.reload(); return r; }, msg);
  const total = addresses.reduce((n, a) => n + a.rxBytes + a.txBytes, 0);

  return (
    <div>
      <section className="relative overflow-hidden border-b border-line">
        <div className="absolute inset-0 bg-[radial-gradient(55%_60%_at_50%_0%,rgba(139,107,255,.25),transparent)]" />
        <div className="relative mx-auto max-w-5xl px-5 py-14 text-center md:py-20">
          <h1 className="fp-h font-extrabold tracking-tight"><span className="text-grad">서버마다 IPv6 주소가</span><br /><span className="text-grad-accent">하나씩 생겨요</span></h1>
          <p className="fp-lead mx-auto mt-6 max-w-xl text-muted">봇과 게임 서버가 남과 주소를 나눠 쓰지 않아요. 집 컴퓨터에도 이어 쓸 수 있어요.</p>
          <div className="mx-auto mt-10 grid max-w-2xl grid-cols-3 gap-3 text-center">
            {[["받은 주소", `${addresses.length}개`], ["어디서나 연결", `${tunnels.length} / ${limits.tunnels}`], ["쓴 트래픽", bytes(total)]].map(([k, v]) => (
              <div key={k} className="rounded-2xl border border-line bg-white/[0.03] px-4 py-4"><div className="text-xs text-muted">{k}</div><div className="mt-1 text-xl font-extrabold">{v}</div></div>
            ))}
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-5xl space-y-12 px-5 py-12">
        <section>
          <h2 className="mb-4 text-xl font-extrabold">서버 주소</h2>
          {addresses.length ? (
            <Folds>
              {addresses.map((a) => (
                <div key={a.id} className="flex flex-wrap items-center justify-between gap-4 px-6 py-4">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2"><span className="break-all font-mono font-bold">{a.address}</span><Copy text={a.address} /><Badge tone={a.kind === "main" ? "brand" : "muted"}>{a.label ?? KIND[a.kind] ?? a.kind}</Badge></div>
                    <p className="mt-1 text-sm text-muted">{a.serverName ?? "서버 없음"} · 받기 {bytes(a.rxBytes)} · 보내기 {bytes(a.txBytes)}{a.lastSeenAt ? ` · ${ago(a.lastSeenAt)}` : ""}</p>
                  </div>
                  {a.serverId && <Link href={`/servers/${a.serverId}?tab=settings&sub=ipv6`} className="text-sm font-semibold text-accent">설정 →</Link>}
                </div>
              ))}
            </Folds>
          ) : (
            <div className="rounded-3xl border border-dashed border-line p-8 text-center text-sm text-muted">서버를 만들면 여기에 주소가 생겨요. <Link href="/order" className="font-semibold text-accent">서버 만들기 →</Link></div>
          )}
        </section>

        <section>
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <div><h2 className="text-xl font-extrabold">어디서나 연결</h2><p className="mt-1 text-sm text-muted">집 컴퓨터나 라즈베리파이에 IPv6 대역(/64)을 이어 줘요. 주소가 1800경 개쯤 생겨요.</p></div>
            <Button loading={busy === "tunnel"} disabled={tunnels.length >= limits.tunnels} onClick={async () => { const name = await ask.prompt("연결 이름", "내 컴퓨터", { placeholder: "예: 라즈베리파이" }); if (name !== null) await post({ do: "tunnel", name }, "연결을 만들었어요. 설정 파일을 받아 주세요."); }}>연결 만들기</Button>
          </div>
          {tunnels.length ? (
            <Folds>
              {tunnels.map((x) => (
                <div key={x.id}>
                  <div className="flex flex-wrap items-center justify-between gap-4 px-6 py-5">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2"><b>{x.name}</b>{x.handshakeAt && Date.now() - new Date(x.handshakeAt).getTime() < 180_000 ? <Badge tone="ok">연결됨</Badge> : <Badge>{x.handshakeAt ? `${ago(x.handshakeAt)} 연결` : "아직 연결 안 됨"}</Badge>}</div>
                      <p className="mt-1 break-all font-mono text-sm text-muted">{x.cidr}</p>
                      <p className="text-sm text-muted">받기 {bytes(x.rxBytes)} · 보내기 {bytes(x.txBytes)}</p>
                    </div>
                    <div className="flex items-center gap-3">
                      <a href={`/api/ipv6?config=${x.id}`} className="rounded-xl bg-white px-4 py-2 text-sm font-bold text-[#05060a]">설정 파일 받기</a>
                      <button className="text-sm text-bad" onClick={async () => { if (await ask.confirm(`'${x.name}' 연결을 지울까요? 이 대역은 다른 사람이 쓸 수 있게 돌아가요.`)) await post({ do: "deleteTunnel", id: x.id }, "연결을 지웠어요."); }}>지우기</button>
                    </div>
                  </div>
                  <Fold title="들어오는 연결" sub="처음에는 모두 막혀 있어요. 열 포트만 허용하세요." value={`규칙 ${x.rules.length}개`}>
                    <Ip6Rules rules={x.rules} busy={busy === "tunnelRules"} onSave={(rules) => void post({ do: "tunnelRules", id: x.id, rules }, "저장했어요.")} />
                  </Fold>
                </div>
              ))}
            </Folds>
          ) : (
            <div className="rounded-3xl border border-dashed border-line p-8 text-center text-sm text-muted">아직 연결이 없어요. WireGuard 앱만 있으면 어느 컴퓨터든 이어져요. <a href={links.anywhere} className="font-semibold text-accent">방법 보기 →</a></div>
          )}
        </section>

        <section>
          <h2 className="mb-4 text-xl font-extrabold">백업과 API</h2>
          <Folds>
            <Fold title="설정 백업" sub="주소 이름, 방화벽, 역방향 DNS 를 하루에 한 번 저장해요." value={backups[0] ? `${dt(backups[0].createdAt)}` : "아직 없음"} button="열기">
              <div className="space-y-4">
                <div className="flex flex-wrap gap-2">
                  <Button loading={busy === "backup"} onClick={() => void post({ do: "backup" }, "지금 상태를 저장했어요.")}>지금 저장</Button>
                  <a href="/api/ipv6?export=1" className="inline-flex items-center rounded-xl border border-line px-4 py-2 text-sm font-semibold">파일로 받기</a>
                </div>
                <ul className="divide-y divide-line rounded-2xl border border-line">
                  {backups.map((b) => (
                    <li key={b.id} className="flex items-center justify-between px-4 py-3 text-sm">
                      <span>{dt(b.createdAt)}</span>
                      <button className="font-semibold text-accent" onClick={async () => { if (await ask.confirm("이 백업으로 되돌릴까요? 지금 설정이 덮어써져요.")) { const r = await post<{ changed: number }>({ do: "restore", id: b.id }); if (r) toast.ok(`${r.changed}개를 되돌렸어요.`); } }}>되돌리기</button>
                    </li>
                  ))}
                  {!backups.length && <li className="px-4 py-3 text-sm text-muted">아직 백업이 없어요.</li>}
                </ul>
              </div>
            </Fold>
            <Fold title="API" sub="내 프로그램에서 주소를 받고 돌려줄 수 있어요." value="ipv6:read · ipv6:write" button="보기">
              <div className="space-y-3 text-sm">
                <p className="text-muted">계정 → 개발자 → API 토큰에서 IPv6 권한으로 토큰을 만들고 이렇게 불러요.</p>
                <pre className="overflow-x-auto rounded-2xl bg-black/40 p-4 text-xs leading-relaxed">{`curl -X POST https://api.audest.kr/v1/ipv6 \\
  -H "Authorization: Bearer $AUDE_TOKEN" \\
  -H "Content-Type: application/json" \\
  -d '{"action":"allocate","serverId":"서버 ID"}'`}</pre>
                <a href={links.api} className="font-semibold text-accent">API 문서 보기 →</a>
              </div>
            </Fold>
          </Folds>
        </section>
      </div>
    </div>
  );
}
