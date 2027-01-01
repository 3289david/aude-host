"use client";
import Link from "next/link";
import { useState } from "react";
import { api } from "@/lib/api";
import { Copy, Loading, Modal, useApi, useAction, ask } from "@/components/ui";
import type { DbInfo } from "@aude/core/dbAdmin";
import type { MyDb } from "@aude/core/dbLink";
import { OldDatabases, type Db } from "./Databases";
import type { TabProps } from "../types";

const primary = "rounded-full bg-white px-5 py-2.5 text-sm font-bold text-[#05060a] transition hover:-translate-y-px disabled:opacity-40";
const ghost = "whitespace-nowrap rounded-full border border-white/20 px-4 py-2 text-sm font-semibold transition hover:border-white/50 disabled:opacity-40";
const ORDER = "/order?mode=pool&line=DATABASE";
const dbApi = <T,>(id: string, body: Record<string, unknown>) => api<T>(`/api/servers/${id}/db`, { body });

/** 접속 정보. MySQL 은 처음에 계정이 없어서, 켜져 있으면 만들고 가져온다 */
async function dbInfo(id: string): Promise<DbInfo> {
  const get = () => api<DbInfo>(`/api/servers/${id}/db`);
  const x = await get();
  if (x.ready) return x;
  if (!x.running) throw new Error("데이터베이스가 꺼져 있어요. 먼저 켜 주세요.");
  await dbApi(id, { action: "prepare" });
  return get();
}

/** 데이터베이스 요금제로 만든 것을 이 서버에 연결한다 */
export function LinkDb(p: TabProps) {
  const { s } = p, mc = s.category === "MINECRAFT";
  // 봇 · 앱은 환경변수에 대신 넣어 주고, 나머지는 넣을 값을 보여 준다
  const auto = ["DISCORD_BOT", "TELEGRAM_BOT", "APP"].includes(s.category);
  const d = useApi<{ databases: Db[]; mine: MyDb[]; preparing?: boolean }>(`/api/servers/${s.id}/databases`);
  const [done, setDone] = useState<{ db: MyDb; info?: DbInfo; env?: string } | null>(null);
  const { busy, run } = useAction();
  if (!d.data) return <Loading error={d.error} />;
  const { mine } = d.data;

  const link = (x: MyDb) => run(x.id, async () => {
    const info = await dbInfo(x.id);
    if (!auto) return setDone({ db: x, info });
    const go = (replace: boolean) => dbApi<{ envNames: string[] }>(x.id, { action: "link", target: s.id, replace });
    let r: { envNames: string[] };
    try { r = await go(false); } catch (e) {
      if (!(e instanceof Error) || !e.message.includes("이미 다른 데이터베이스")) throw e;
      if (!(await ask.confirm(`이미 다른 데이터베이스가 연결되어 있어요. ${x.name}(으)로 바꿀까요?`))) return;
      r = await go(true);
    }
    setDone({ db: x, env: r.envNames[0] });
    await d.reload();
  });

  return (
    <div className="space-y-5">
      {mine.length === 0 ? (
        <section className="rounded-3xl border border-line bg-white/[0.02] p-8 text-center">
          <h3 className="text-lg font-bold">연결할 데이터베이스가 없어요</h3>
          <p className="mt-1.5 text-sm text-muted">데이터베이스 요금제로 만들면 여기에서 바로 연결할 수 있어요.</p>
          <Link href={ORDER} className={`${primary} mt-5 inline-block`}>데이터베이스 만들기</Link>
        </section>
      ) : (
        <>
          <div className="divide-y divide-line overflow-hidden rounded-3xl border border-line bg-white/[0.02]">
            {mine.map((x) => (
              <div key={x.id} className="flex items-center gap-3 px-4 py-4 sm:px-6">
                <Link href={`/servers/${x.id}`} className="min-w-0 flex-1"><span className="block truncate font-bold">{x.name}</span><span className="text-sm text-muted">{x.kind}{x.linked && <b className="text-ok"> · 연결됨</b>}</span></Link>
                <button disabled={!!busy} onClick={() => void link(x)} className={x.linked ? ghost : primary}>{busy === x.id ? "연결하는 중…" : x.linked ? "다시 연결" : "연결"}</button>
              </div>
            ))}
          </div>
          <Link href={ORDER} className={`${ghost} inline-block`}>데이터베이스 더 만들기</Link>
        </>
      )}

      {d.data.databases.length > 0 && (
        <section className="space-y-3">
          <h3 className="text-sm font-semibold text-muted">전에 만든 MySQL</h3>
          <OldDatabases {...p} list={d.data.databases} onChange={d.reload} />
        </section>
      )}

      <Modal open={!!done} onClose={() => setDone(null)} title={auto ? "연결했어요" : mc ? "플러그인에 넣을 접속 정보" : "접속 정보"}>
        {done && (done.info ? <PluginInfo d={done.info} mc={mc} /> : (
          <div className="space-y-4 text-sm">
            <p>{s.name}의 환경변수에 접속 정보를 넣었어요. 다시 켜면 적용돼요.</p>
            <p className="text-muted">코드에서 <span className="font-mono text-white/80">{done.env}</span> 을(를) 읽으면 연결돼요.</p>
            {s.permissions.power && <button disabled={!!busy} onClick={() => void run("re", async () => { await api(`/api/servers/${s.id}/power`, { body: { action: "restart" } }); setDone(null); }, "다시 켜는 중이에요.")} className={`${primary} w-full !py-3`}>{busy === "re" ? "켜는 중…" : "지금 다시 켜기"}</button>}
          </div>
        ))}
      </Modal>
    </div>
  );
}

/** 마인크래프트 플러그인 설정 파일에 넣을 값 */
export function PluginInfo({ d, mc = true }: { d: DbInfo; mc?: boolean }) {
  const [show, setShow] = useState(false);
  const rows = ([["주소", d.host], ["포트", String(d.port)], ["데이터베이스", d.database], ["사용자", d.user], ["비밀번호", d.password]] as [string, string][]).filter(([, v]) => v);
  return (
    <div className="space-y-4 text-sm">
      <p className="text-muted">{mc ? "플러그인" : "프로그램"} 설정 파일에 넣고 서버를 다시 켜면 연결돼요.</p>
      <dl>{rows.map(([k, v]) => (
        <div key={k} className="flex items-center gap-3 border-b border-line/60 py-2.5"><dt className="w-24 shrink-0 text-muted">{k}</dt><dd className="min-w-0 flex-1 break-all font-mono">{k === "비밀번호" && !show ? "••••••••" : v}</dd><Copy text={v} /></div>
      ))}</dl>
      <button onClick={() => setShow(!show)} className={ghost}>{show ? "비밀번호 숨기기" : "비밀번호 보기"}</button>
    </div>
  );
}
