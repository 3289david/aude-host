"use client";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useApi, useAction, cx, Select } from "@/components/ui";
import { FloatArt } from "@/components/Motion";
import type { TabProps } from "../types";

type V = { name: string; description: string; env_variable: string; server_value: string; default_value: string; is_editable: boolean; rules: string };
type St = { variables: V[]; meta: { startup_command: string; docker_images: Record<string, string> }; image: string | null };

/** 서버에 못 닿을 때도 보여 줄 기본 Java 목록 */
export const JAVA_IMAGES: Record<string, string> = {
  "Java 8": "ghcr.io/pterodactyl/yolks:java_8",
  "Java 11": "ghcr.io/pterodactyl/yolks:java_11",
  "Java 17": "ghcr.io/pterodactyl/yolks:java_17",
  "Java 21": "ghcr.io/pterodactyl/yolks:java_21",
  "Java 25": "ghcr.io/pterodactyl/yolks:java_25",
};

/** 마크 버전에 맞는 Java: 26.x+ → 25, 1.20.5+ → 21, 1.17+ → 17, 그 전 → 8 */
export function javaFor(mc: string) {
  const [major = 1, minor = 0, patch = 0] = mc.split(".").map((x) => parseInt(x, 10) || 0);
  // 새 버전 이름(26.1 같은 연도식)부터는 Java 25
  if (major >= 26) return 25;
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

export function Startup({ s }: TabProps) {
  const mc = s.category === "MINECRAFT", isDb = s.category === "DATABASE";
  const st = useApi<St>(`/api/servers/${s.id}/startup`);
  const paper = useApi<{ versions: string[] }>(mc ? `/api/servers/${s.id}/mc/paper` : null);
  const [vals, setVals] = useState<Record<string, string>>({});
  const [pv, setPv] = useState("");
  const [custom, setCustom] = useState("");
  const [adv, setAdv] = useState(false);
  const { busy, run } = useAction();
  useEffect(() => { if (st.data) setVals(Object.fromEntries(st.data.variables.map((v) => [v.env_variable, v.server_value ?? ""]))); }, [st.data]);

  const offline = !!st.error && !st.data;
  const images = st.data?.meta.docker_images ?? (mc ? JAVA_IMAGES : {});
  const list = Object.entries(images).sort(([a, ai], [b, bi]) => javaNum(a, ai) - javaNum(b, bi));
  const current = st.data?.image ?? null;
  const changed = st.data ? Object.fromEntries(Object.entries(vals).filter(([k, v]) => st.data!.variables.find((x) => x.env_variable === k)?.server_value !== v)) : {};
  const want = pv ? javaFor(pv) : null;
  const javaImg = (n: number) => list.find(([l, i]) => javaNum(l, i) === n)?.[1];

  const isPaper = ["paper", "purpur", "spigot", "folia"].includes((s.mcLoader ?? s.egg?.variant ?? "paper").toLowerCase());
  const newest = paper.data?.versions[0];
  const setImage = (img: string) => run(`img:${img}`, async () => { await api(`/api/servers/${s.id}/startup`, { method: "PUT", body: { dockerImage: img } }); await st.reload(); }, "바꿨어요. 서버를 다시 켜면 적용돼요.");

  return (
    <div className="space-y-5">
      {offline && <div className="rounded-2xl border border-warn/40 bg-warn/10 px-4 py-3 text-sm text-warn">설정을 불러오지 못했어요.</div>}

      {mc && isPaper && (
        <section className="rounded-3xl border border-line bg-white/[0.02] p-5 md:p-8">
          <div className="flex items-center gap-5">
            <FloatArt src="/img/order/version.webp" className="h-24 w-24 md:h-36 md:w-36" />
            <div><h2 className="text-2xl font-extrabold md:text-3xl">마인크래프트 버전</h2><p className="mt-1 text-base text-muted">맞는 Java 버전으로 함께 바꿔요.</p></div>
          </div>
          <Select value={pv} onChange={(e) => setPv(e.target.value)} disabled={!paper.data} aria-label="마인크래프트 버전" placeholder={paper.data ? "버전 선택" : paper.error ? "목록을 불러오지 못했어요" : "버전 목록 불러오는 중…"} className="mt-6 rounded-3xl border-2 !px-6 !py-5 !text-2xl font-extrabold">
            {(paper.data?.versions ?? []).map((v) => <option key={v} value={v}>{v === newest ? `${v} (최신)` : v}</option>)}
          </Select>
          <button disabled={!pv || offline || busy === "paper"} onClick={() => void run("paper", async () => {
            await api(`/api/servers/${s.id}/mc/paper`, { body: { version: pv } });
            const img = want ? javaImg(want) : undefined;
            if (img && img !== current) await api(`/api/servers/${s.id}/startup`, { method: "PUT", body: { dockerImage: img } });
            await st.reload();
          }, `${pv} 으로 바꿨어요. 서버를 다시 켜 주세요.`)} className="mt-3 w-full rounded-3xl bg-white py-5 text-xl font-bold text-[#05060a] transition hover:-translate-y-px disabled:opacity-40">{busy === "paper" ? "받는 중…" : pv ? `${pv} 로 바꾸기` : "버전을 선택해 주세요"}</button>
          {pv && <p className="mt-3 text-center text-sm text-muted">월드가 있으면 낮은 버전으로 내리지 마세요. 월드가 손상될 수 있어요.</p>}
        </section>
      )}

      <Box title={mc ? "Java 버전" : isDb ? "데이터베이스 버전" : "런타임 버전"} sub={mc ? (isPaper ? "버전을 바꾸면 자동으로 맞춰요." : "맞지 않으면 서버가 켜지지 않아요.") : isDb ? "저장된 데이터가 있으면 바꾸지 마세요. 켜지지 않을 수 있어요." : undefined}>
        {list.length === 0 ? <p className="text-sm text-muted">고를 수 있는 버전이 하나예요.</p> : (
          <Select value={current ?? ""} onChange={(e) => void setImage(e.target.value)} disabled={offline || !!busy?.startsWith("img:")} aria-label={mc ? "Java 버전" : "런타임 버전"} placeholder="버전 고르기" className="rounded-3xl border-2 !px-6 !py-4 !text-xl font-bold">
            {list.map(([label, img]) => <option key={img} value={img}>{label}</option>)}
          </Select>
        )}
      </Box>

      {st.data && (!isDb || st.data.variables.length > 0) && (
        <Box title="고급" right={<button onClick={() => setAdv(!adv)} className="rounded-full border border-line px-4 py-2 text-sm text-muted transition hover:text-white">{adv ? "접기" : "펼치기"}</button>}>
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
