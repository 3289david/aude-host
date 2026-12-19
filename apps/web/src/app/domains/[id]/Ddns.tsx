"use client";
import { useState } from "react";
import { api, ago } from "@/lib/api";
import { Button, Copy, Input, Loading, Modal, ask, useAction, useApi } from "@/components/ui";

type Host = { id: string; hostname: string; lastIp4: string | null; lastIp6: string | null; lastAt: string | null; createdAt: string };

/** 동적 DNS: 집처럼 IP 가 바뀌는 곳을 이름 하나로 */
export function Ddns({ id, name, live }: { id: string; name: string; live: boolean }) {
  const d = useApi<{ hosts: Host[]; endpoint: string }>(`/api/zones/${id}/ddns`);
  const { busy, run } = useAction();
  const [sub, setSub] = useState("");
  const [made, setMade] = useState<{ hostname: string; token: string } | null>(null);
  if (!d.data) return <Loading error={d.error} />;
  const { hosts, endpoint } = d.data;
  const post = <T,>(b: Record<string, unknown>, msg?: string) => run(String(b.do), async () => { const r = await api<T>(`/api/zones/${id}/ddns`, { body: b }); await d.reload(); return r; }, msg);
  const url = (token: string) => `${endpoint}?token=${token}`;

  return (
    <div className="space-y-6">
      <section className="rounded-3xl border border-line bg-white/[0.02] p-6">
        <h2 className="text-lg font-bold">집 인터넷 IP 가 바뀌어도 이름은 그대로예요</h2>
        <p className="mt-1 text-sm text-muted">집 컴퓨터나 라즈베리파이로 서버를 열 때 써요. 몇 분마다 주소 하나를 부르면 이름(예: home.{name})이 지금 IP 를 가리켜요. IPv4 와 IPv6 둘 다 돼요.</p>
        {live ? (
          <div className="mt-5 flex flex-wrap items-center gap-2">
            <div className="flex min-w-[240px] flex-1 items-center rounded-2xl border border-line bg-black/20 pr-3"><Input className="border-0 bg-transparent" value={sub} onChange={(e) => setSub(e.target.value.toLowerCase())} placeholder="home" /><span className="shrink-0 text-sm text-muted">.{name}</span></div>
            <Button loading={busy === "create"} disabled={!sub.trim()} onClick={async () => { const r = await post<{ hostname: string; token: string }>({ do: "create", name: sub }); if (r) { setMade(r); setSub(""); } }}>만들기</Button>
          </div>
        ) : <p className="mt-4 text-sm text-warn">도메인 연결이 끝나면 만들 수 있어요.</p>}
      </section>

      {hosts.length > 0 && (
        <section className="divide-y divide-line overflow-hidden rounded-3xl border border-line bg-white/[0.02]">
          {hosts.map((h) => (
            <div key={h.id} className="flex flex-wrap items-center justify-between gap-4 px-6 py-4">
              <div className="min-w-0">
                <div className="flex items-center gap-2 font-mono font-bold">{h.hostname}<Copy text={h.hostname} /></div>
                <p className="mt-1 text-sm text-muted">{h.lastAt ? `${[h.lastIp4, h.lastIp6].filter(Boolean).join(" · ")} · ${ago(h.lastAt)} 갱신` : "아직 한 번도 부르지 않았어요"}</p>
              </div>
              <div className="flex gap-3 text-sm">
                <button className="text-accent" onClick={async () => { if (await ask.confirm("토큰을 새로 만들까요? 지금 쓰는 장치에도 새 토큰을 넣어야 해요.")) { const r = await post<{ token: string }>({ do: "rotate", hostId: h.id }); if (r) setMade({ hostname: h.hostname, token: r.token }); } }}>토큰 다시 만들기</button>
                <button className="text-bad" onClick={async () => { if (await ask.confirm(`${h.hostname} 를 지울까요? DNS 레코드도 같이 지워요.`)) await post({ do: "delete", hostId: h.id }, "지웠어요."); }}>지우기</button>
              </div>
            </div>
          ))}
        </section>
      )}

      <Modal open={!!made} onClose={() => setMade(null)} title={made?.hostname ?? ""}>
        {made && (
          <div className="space-y-4 text-sm">
            <p className="text-muted">아래 주소는 지금 한 번만 보여요. 토큰이 들어 있으니 다른 사람에게 보여 주지 마세요.</p>
            <div className="flex items-center gap-2 rounded-2xl bg-black/40 p-3 font-mono text-xs"><span className="min-w-0 flex-1 break-all">{url(made.token)}</span><Copy text={url(made.token)} /></div>
            <div>
              <div className="mb-1 font-semibold">리눅스 · 라즈베리파이 (5분마다)</div>
              <pre className="overflow-x-auto rounded-2xl bg-black/40 p-3 text-xs">{`(crontab -l; echo "*/5 * * * * curl -fsS '${url(made.token)}' >/dev/null") | crontab -`}</pre>
            </div>
            <div>
              <div className="mb-1 font-semibold">IPv6 도 맞추려면</div>
              <pre className="overflow-x-auto rounded-2xl bg-black/40 p-3 text-xs">{`curl -6 -fsS '${url(made.token)}'`}</pre>
            </div>
            <p className="text-xs text-muted">답이 good 이면 바꾼 것이고, nochg 이면 그대로라는 뜻이에요. 공유기의 DDNS 설정에서 &apos;사용자 지정 주소&apos; 를 고를 수 있으면 이 주소를 넣어도 돼요.</p>
          </div>
        )}
      </Modal>
    </div>
  );
}
