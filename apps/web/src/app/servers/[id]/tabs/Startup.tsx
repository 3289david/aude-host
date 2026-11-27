"use client";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useApi, useAction, cx } from "@/components/ui";
import type { TabProps } from "../types";

type V = { name: string; description: string; env_variable: string; server_value: string; default_value: string; is_editable: boolean; rules: string };
type St = { variables: V[]; meta: { startup_command: string; docker_images: Record<string, string> }; image: string | null };

/** 서버에 못 닿을 때도 보여 줄 기본 Java 목록 */
const JAVA_FALLBACK: Record<string, string> = {
  "Java 8": "ghcr.io/pterodactyl/yolks:java_8",
  "Java 11": "ghcr.io/pterodactyl/yolks:java_11",
  "Java 17": "ghcr.io/pterodactyl/yolks:java_17",
  "Java 21": "ghcr.io/pterodactyl/yolks:java_21",
};

/** 마크 버전에 맞는 Java: 1.20.5+ → 21, 1.17+ → 17, 그 전 → 8 */
function javaFor(mc: string) {
  const [, minor = 0, patch = 0] = mc.split(".").map((x) => parseInt(x, 10) || 0);
  if (minor > 20 || (minor === 20 && patch >= 5)) return 21;
  if (minor >= 17) return 17;
  return 8;
}
const javaNum = (label: string, img: string) => Number((label.match(/java\s*(\d+)/i) ?? img.match(/java_?(\d+)/i) ?? [])[1] ?? 0);

function Box({ title, sub, children, right }: { title: string; sub?: string; children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <section className="rounded-3xl border border-line bg-white/[0.02] p-6">
      <div className="flex items-start justify-between gap-3"><div><h2 className="text-lg font-bold">{title}</h2>{sub && <p className="mt-1 text-sm text-muted">{sub}</p>}</div>{right}</div>
      <div className="mt-5">{children}</div>
    </section>
  );
}
const pill = (on: boolean) => cx("rounded-2xl border px-4 py-3 text-left transition disabled:opacity-40", on ? "border-accent bg-accent/15 text-white ring-2 ring-accent/40" : "border-line text-muted hover:border-white/30 hover:text-white");

export function Startup({ s }: TabProps) {
  const mc = s.category === "MINECRAFT";
  const st = useApi<St>(`/api/servers/${s.id}/startup`);
  const paper = useApi<{ versions: string[] }>(mc ? `/api/servers/${s.id}/mc/paper` : null);
  const [vals, setVals] = useState<Record<string, string>>({});
  const [pv, setPv] = useState("");
  const [custom, setCustom] = useState("");
  const [adv, setAdv] = useState(false);
  const { busy, run } = useAction();
  useEffect(() => { if (st.data) setVals(Object.fromEntries(st.data.variables.map((v) => [v.env_variable, v.server_value ?? ""]))); }, [st.data]);

  const offline = !!st.error && !st.data;
  const images = st.data?.meta.docker_images ?? (mc ? JAVA_FALLBACK : {});
  const list = Object.entries(images).sort(([a, ai], [b, bi]) => javaNum(a, ai) - javaNum(b, bi));
  const current = st.data?.image ?? null;
  const changed = st.data ? Object.fromEntries(Object.entries(vals).filter(([k, v]) => st.data!.variables.find((x) => x.env_variable === k)?.server_value !== v)) : {};
  const want = pv ? javaFor(pv) : null;
  const javaImg = (n: number) => list.find(([l, i]) => javaNum(l, i) === n)?.[1];

  const setImage = (img: string) => run(`img:${img}`, async () => { await api(`/api/servers/${s.id}/startup`, { method: "PUT", body: { dockerImage: img } }); await st.reload(); }, "바꿨어요. 서버를 다시 켜면 적용돼요.");

  return (
    <div className="space-y-5">
      {offline && <div className="rounded-2xl border border-warn/40 bg-warn/10 px-4 py-3 text-sm text-warn">지금 서버 설정을 불러오지 못했어요. 잠시 뒤 다시 열어 주세요.</div>}

      {mc && (
        <Box title="마인크래프트 버전" sub="고르면 그 버전의 Paper 서버 파일을 받고, 맞는 Java 로 같이 바꿔요.">
          <div className="flex flex-wrap gap-2">
            <select value={pv} onChange={(e) => setPv(e.target.value)} disabled={!paper.data}
              className="min-w-[180px] flex-1 rounded-2xl border border-line bg-[#0b0a14] px-4 py-3 outline-none focus:border-accent">
              <option value="">{paper.data ? "버전 고르기" : "버전 목록 불러오는 중…"}</option>
              {[...(paper.data?.versions ?? [])].reverse().map((v) => <option key={v}>{v}</option>)}
            </select>
            <button disabled={!pv || offline || busy === "paper"} onClick={() => void run("paper", async () => {
              await api(`/api/servers/${s.id}/mc/paper`, { body: { version: pv } });
              const img = want ? javaImg(want) : undefined;
              if (img && img !== current) await api(`/api/servers/${s.id}/startup`, { method: "PUT", body: { dockerImage: img } });
              await st.reload();
            }, `${pv} 으로 바꿨어요. 서버를 다시 켜 주세요.`)} className="rounded-full bg-white px-6 py-3 text-sm font-bold text-[#05060a] transition hover:-translate-y-px disabled:opacity-40">{busy === "paper" ? "받는 중…" : "이 버전으로"}</button>
          </div>
          {want && <p className="mt-3 text-sm text-muted">{pv} 에는 <b className="text-white">Java {want}</b> 가 맞아요. 같이 바꿔 드려요.</p>}
        </Box>
      )}

      <Box title={mc ? "Java 버전" : "런타임 버전"} sub={mc ? "버전이 안 맞으면 서버가 켜지지 않아요. 1.20.5 이상은 Java 21, 1.17 ~ 1.20.4 는 Java 17." : "앱이 돌아가는 언어 버전이에요."}>
        {list.length === 0 ? <p className="text-sm text-muted">이 서버는 고를 수 있는 버전이 하나예요.</p> : (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {list.map(([label, img]) => {
              const on = current === img;
              return (
                <button key={img} disabled={offline || on || busy?.startsWith("img:")} onClick={() => void setImage(img)} className={pill(on)}>
                  <div className="font-bold">{label}</div>
                  <div className="mt-0.5 text-xs">{on ? "지금 쓰는 중" : busy === `img:${img}` ? "바꾸는 중…" : want && javaNum(label, img) === want ? "추천" : " "}</div>
                </button>
              );
            })}
          </div>
        )}
      </Box>

      {st.data && (
        <Box title="고급" sub="시작 명령과 템플릿 변수예요. 잘 모르면 그대로 두세요." right={<button onClick={() => setAdv(!adv)} className="rounded-full border border-line px-4 py-2 text-sm text-muted transition hover:text-white">{adv ? "접기" : "펼치기"}</button>}>
          {adv ? (
            <div className="space-y-5">
              <div><div className="mb-2 text-sm text-muted">시작 명령</div><code className="block break-all rounded-2xl bg-black/30 p-4 font-mono text-xs">{st.data.meta.startup_command}</code></div>
              {st.data.variables.length > 0 && (
                <div className="grid gap-4 md:grid-cols-2">
                  {st.data.variables.map((v) => (
                    <label key={v.env_variable} className="block">
                      <div className="text-sm font-semibold">{v.name}</div>
                      <input value={vals[v.env_variable] ?? ""} disabled={!v.is_editable} type={/TOKEN|SECRET|PASSWORD/.test(v.env_variable) ? "password" : "text"} onChange={(e) => setVals({ ...vals, [v.env_variable]: e.target.value })}
                        className="mt-1.5 w-full rounded-2xl border border-line bg-white/[0.03] px-4 py-3 font-mono text-sm outline-none focus:border-accent disabled:opacity-50" />
                      {v.description && <div className="mt-1 text-xs text-muted">{v.description}</div>}
                    </label>
                  ))}
                </div>
              )}
              {Object.keys(changed).length > 0 && <button disabled={busy === "vars"} onClick={() => void run("vars", async () => { await api(`/api/servers/${s.id}/startup`, { method: "PUT", body: { variables: changed } }); await st.reload(); }, "저장했어요.")} className="rounded-full bg-white px-6 py-3 text-sm font-bold text-[#05060a]">저장</button>}
              {s.egg?.allowCustomImage && (
                <div>
                  <div className="mb-2 text-sm text-muted">직접 만든 Docker 이미지</div>
                  <div className="flex gap-2">
                    <input placeholder="ghcr.io/me/app:latest" value={custom} onChange={(e) => setCustom(e.target.value)} className="flex-1 rounded-2xl border border-line bg-white/[0.03] px-4 py-3 font-mono text-sm outline-none focus:border-accent" />
                    <button disabled={!custom || busy === "custom"} onClick={() => void run("custom", async () => { await api(`/api/servers/${s.id}/custom-image`, { method: "PUT", body: { image: custom } }); await st.reload(); }, "적용했어요.")} className="rounded-full border border-line px-5 text-sm transition hover:border-white/30 disabled:opacity-40">적용</button>
                  </div>
                </div>
              )}
            </div>
          ) : <p className="text-sm text-muted">{st.data.variables.length}개 변수{s.egg?.allowCustomImage ? " · 직접 만든 이미지" : ""}</p>}
        </Box>
      )}
    </div>
  );
}
