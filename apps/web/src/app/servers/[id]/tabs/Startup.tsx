"use client";
import { useState } from "react";
import { api } from "@/lib/api";
import { useApi, useAction, Select, Toggle } from "@/components/ui";
import { Fold, Folds } from "@/components/Fold";
import { FloatArt } from "@/components/Motion";
import { startRows, isOn, boolValue, imageLabel, imageLang, byVersion, type StartRow, type StartVar } from "@/lib/startupVars";
import { noun, josa, type TabProps } from "../types";

type St = { variables: StartVar[]; meta: { startup_command: string; raw_startup_command?: string; docker_images: Record<string, string> }; image: string | null };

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

const SECRET = /TOKEN|SECRET|PASS|KEY/i;
const short = (x: string) => (!x ? "비어 있음" : x.length > 28 ? `${x.slice(0, 28)}…` : x);
const input = "w-full rounded-2xl border border-line bg-white/[0.03] px-4 py-3.5 font-mono text-base outline-none focus:border-accent";
const saveBtn = "w-full rounded-full bg-white px-6 py-3.5 text-base font-bold text-[#05060a] disabled:opacity-40";

/** 값 하나를 바꾸는 창 */
function VarEdit({ v, busy, save }: { v: StartRow; busy: boolean; save: (value: string) => Promise<unknown> }) {
  const [val, setVal] = useState(v.server_value ?? "");
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void save(val); }}>
      {v.sub && <p className="text-sm text-muted">{v.sub}</p>}
      <input aria-label={v.title} value={val} placeholder={v.example && `예: ${v.example}`} type={SECRET.test(v.env_variable) ? "password" : "text"} autoComplete="off" onChange={(e) => setVal(e.target.value)} className={input} />
      <button disabled={busy || val === (v.server_value ?? "")} className={saveBtn}>{busy ? "저장하는 중…" : "저장"}</button>
    </form>
  );
}

export function Startup({ s }: TabProps) {
  const mc = s.category === "MINECRAFT", isDb = s.category === "DATABASE";
  const st = useApi<St>(`/api/servers/${s.id}/startup`);
  const paper = useApi<{ versions: string[] }>(mc ? `/api/servers/${s.id}/mc/paper` : null);
  const [pv, setPv] = useState("");
  const [custom, setCustom] = useState("");
  const { busy, run } = useAction();

  const offline = !!st.error && !st.data;
  const images = st.data?.meta.docker_images ?? (mc ? JAVA_IMAGES : {});
  const list = Object.entries(images).map(([l, i]) => [imageLabel(l, i), i] as const).sort(([a], [b]) => byVersion(a, b));
  // 봇 · 앱: "Node.js 버전" 처럼 쓰는 언어 이름을 제목에
  const langs = [...new Set(Object.entries(images).map(([l, i]) => imageLang(l, i)))], lang = langs.length === 1 && !/[:/]/.test(langs[0]!) ? langs[0]! : "언어";
  const verTitle = mc ? "Java 버전" : isDb ? "데이터베이스 버전" : `${lang} 버전`;
  const current = st.data?.image ?? null;
  const want = pv ? javaFor(pv) : null;
  const javaImg = (n: number) => list.find(([l, i]) => javaNum(l, i) === n)?.[1];

  const isPaper = ["paper", "purpur", "spigot", "folia"].includes((s.mcLoader ?? s.egg?.variant ?? "paper").toLowerCase());
  const newest = paper.data?.versions[0];
  const setImage = (img: string) => run(`img:${img}`, async () => { await api(`/api/servers/${s.id}/startup`, { method: "PUT", body: { dockerImage: img } }); await st.reload(); }, `바꿨어요. ${josa(noun(s), "을/를")} 다시 켜면 적용돼요.`);

  const rows = st.data ? startRows(st.data.variables, { category: s.category, raw: st.data.meta.raw_startup_command, versionPicker: mc && isPaper }) : [];
  const saveVar = (v: StartRow, value: string) => run(v.env_variable, async () => { await api(`/api/servers/${s.id}/startup`, { method: "PUT", body: { variables: { [v.env_variable]: value } } }); await st.reload(); }, `저장했어요. ${josa(noun(s), "을/를")} 다시 켜면 적용돼요.`);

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

      <Box title={verTitle} sub={mc ? (isPaper ? "버전을 바꾸면 자동으로 맞춰요." : "맞지 않으면 서버가 켜지지 않아요.") : isDb ? "저장된 데이터가 있으면 바꾸지 마세요. 켜지지 않을 수 있어요." : list.length > 1 ? "잘 모르면 그대로 두세요." : undefined}>
        {list.length === 0 ? <p className="text-sm text-muted">{offline ? "버전을 불러오지 못했어요." : "고를 수 있는 버전이 하나예요."}</p> : (
          <Select value={current ?? ""} onChange={(e) => void setImage(e.target.value)} disabled={offline || !!busy?.startsWith("img:")} aria-label={verTitle} placeholder="버전 고르기" className="rounded-3xl border-2 !px-6 !py-4 !text-xl font-bold">
            {list.map(([label, img]) => <option key={img} value={img}>{label}</option>)}
          </Select>
        )}
      </Box>

      {/* 값마다 한 줄. 바꾸는 칸은 버튼을 눌러 여는 창에 */}
      {st.data && (
        <Folds>
          {rows.map((v) => v.toggle ? (
            <Fold key={v.env_variable} title={v.title} sub={v.sub} actions={<Toggle label="" checked={isOn(v)} disabled={!!busy} onChange={(on) => void saveVar(v, boolValue(v, on))} />} />
          ) : (
            <Fold key={v.env_variable} title={v.title} sub={v.sub} value={SECRET.test(v.env_variable) ? (v.server_value ? "••••••" : "비어 있음") : short(v.server_value)} button="바꾸기">
              <VarEdit v={v} busy={busy === v.env_variable} save={(value) => saveVar(v, value)} />
            </Fold>
          ))}
          {s.egg?.allowCustomImage && (
            <Fold title="직접 만든 실행 환경" sub="내 Docker 이미지로 바꿔요." button="바꾸기">
              <div className="space-y-4">
                <input aria-label="Docker 이미지 주소" placeholder="ghcr.io/me/app:latest" value={custom} onChange={(e) => setCustom(e.target.value)} className={input} />
                <button disabled={!custom || busy === "custom"} onClick={() => void run("custom", async () => { await api(`/api/servers/${s.id}/custom-image`, { method: "PUT", body: { image: custom } }); await st.reload(); }, "적용했어요.")} className={saveBtn}>적용</button>
              </div>
            </Fold>
          )}
          <Fold title="시작 명령" sub={`${josa(noun(s), "을/를")} 켤 때 자동으로 실행돼요.`} button="보기">
            <code className="block break-all rounded-2xl bg-black/30 p-4 font-mono text-sm">{st.data.meta.startup_command}</code>
          </Fold>
        </Folds>
      )}
    </div>
  );
}
