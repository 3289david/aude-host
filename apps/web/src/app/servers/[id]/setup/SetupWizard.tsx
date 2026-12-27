"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { api, mb } from "@/lib/api";
import { Loading, useApi, cx, toast } from "@/components/ui";
import { FileIcon, ActIcon } from "@/components/FileIcon";
import type { ServerInfo } from "../types";
import { SEEN, REINSTALLED } from "../AutoSetup";

type Net = { domains: { id: string; type: string; hostname: string }[] };
type McAuto = { auto: { state: string } | null; essentials: { slug: string; name: string; why: string }[] };
type Task = { id: string; label: string; state: "wait" | "run" | "ok" | "fail"; note?: string };

const MOD_LOADERS = ["fabric", "forge", "neoforge", "quilt"];
const THUMB: Record<string, string> = { MINECRAFT: "minecraft", DISCORD_BOT: "discord-bot", TELEGRAM_BOT: "telegram-bot", APP: "apps", DATABASE: "database", GENERAL: "vps" };
const KIND: Record<string, string> = { MINECRAFT: "마인크래프트 서버", DISCORD_BOT: "디스코드 봇", TELEGRAM_BOT: "텔레그램 봇", APP: "웹 · 앱", DATABASE: "데이터베이스", GENERAL: "리눅스 서버" };
const EXAMPLES: Record<string, string[]> = {
  MINECRAFT: ["친구들끼리 하는 야생 서버", "경제 · 땅 보호가 있는 20명 서버", "미니게임 서버, 로비와 스폰 보호"],
  DISCORD_BOT: ["Node.js 디스코드 봇, 24시간 켜 두기", "Python 음악 봇"],
  TELEGRAM_BOT: ["Python 텔레그램 알림 봇"],
  APP: ["Next.js 웹사이트", "Express API 서버"],
};
const size = (n: number) => (n > 1048576 ? `${(n / 1048576).toFixed(1)}MB` : `${Math.max(1, Math.round(n / 1024))}KB`);

/** 파일이 들어갈 폴더: 마크 .jar → plugins (모드 로더면 mods), 나머지 → aude-setup (AI 가 읽고 맞춘다) */
function folderOf(s: ServerInfo, f: File) {
  if (s.category === "MINECRAFT" && /\.jar$/i.test(f.name)) return MOD_LOADERS.includes((s.mcLoader ?? s.egg?.variant ?? "").toLowerCase()) ? "mods" : "plugins";
  if (s.category === "MINECRAFT" && /\.(ya?ml|properties|json|toml)$/i.test(f.name)) return "aude-setup";
  return s.category === "MINECRAFT" ? "aude-setup" : "";
}

/** 설치 화면: 서버를 처음 만들었을 때 프로그램 설치처럼 단계별로 */
export function SetupWizard({ id }: { id: string }) {
  const router = useRouter();
  const { data: s, error } = useApi<ServerInfo>(`/api/servers/${id}`);
  const net = useApi<Net>(s?.permissions.network ? `/api/servers/${id}/network` : null, [s?.permissions.network]);
  const mcPtero = s?.category === "MINECRAFT" && s.backend === "PTERODACTYL";
  const mcAuto = useApi<McAuto>(mcPtero && s?.permissions.plugins ? `/api/servers/${id}/mc/auto` : null, [mcPtero]);
  const [step, setStep] = useState(0);
  const [addr, setAddr] = useState<string | null>(null);
  const [goal, setGoal] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [drag, setDrag] = useState(false);
  const [auto, setAuto] = useState(true);
  const [tasks, setTasks] = useState<Task[]>([]);
  const pick = useRef<HTMLInputElement>(null);

  if (!s) return <Loading error={error} />;
  const mc = s.category === "MINECRAFT";
  const mod = MOD_LOADERS.includes((s.mcLoader ?? s.egg?.variant ?? "").toLowerCase());
  const main = net.data?.domains.find((d) => d.type === "SUBDOMAIN") ?? null;
  const [sub, base] = main ? [main.hostname.split(".")[0]!, main.hostname.split(".").slice(1).join(".")] : ["", "mine.pub"];
  const canAi = s.permissions.ai;
  const canFiles = s.permissions["files.write"];

  const steps = [
    { id: "hello", label: "시작" },
    ...(s.permissions.network ? [{ id: "addr", label: "주소" }] : []),
    ...(canAi ? [{ id: "goal", label: "용도" }] : []),
    ...(canFiles ? [{ id: "files", label: mc ? (mod ? "모드" : "플러그인") : "파일" }] : []),
    ...(mcPtero && s.permissions.plugins ? [{ id: "auto", label: "자동 세팅" }] : []),
    { id: "install", label: "설치" },
    { id: "done", label: "완료" },
  ];
  const cur = steps[step]!;
  const finish = () => { try { localStorage.setItem(SEEN(s.id), "1"); localStorage.removeItem(REINSTALLED(s.id)); } catch { /* 무시 */ } };
  const toPanel = () => { finish(); router.push(`/servers/${s.id}${tasks.some((t) => t.id === "ai" && t.state === "ok") ? "?ai=1" : ""}`); };
  const add = (list: FileList | null) => { if (list) setFiles((v) => [...v, ...Array.from(list).filter((f) => !v.some((x) => x.name === f.name && x.size === f.size))].slice(0, 100)); };

  const install = async () => {
    const plan: Task[] = [
      ...(addr && addr !== sub ? [{ id: "addr", label: `주소를 ${addr}.${base} 로 바꾸기`, state: "wait" as const }] : []),
      ...(files.length ? [{ id: "files", label: `파일 ${files.length}개 넣기`, state: "wait" as const }] : []),
      ...(mcPtero && auto && s.permissions.plugins ? [{ id: "auto", label: "베드락 접속 · 필수 플러그인 · 한국어 설치", state: "wait" as const }] : []),
      ...(canAi && (goal.trim().length >= 5 || files.some((f) => folderOf(s, f) === "aude-setup")) ? [{ id: "ai", label: "AI 가 원하는 대로 설정하기", state: "wait" as const }] : []),
      { id: "end", label: "마무리", state: "wait" as const },
    ];
    setTasks(plan);
    setStep(steps.findIndex((x) => x.id === "install"));
    const set = (tid: string, state: Task["state"], note?: string) => setTasks((v) => v.map((t) => (t.id === tid ? { ...t, state, note } : t)));
    const paths: string[] = [];
    for (const t of plan) {
      set(t.id, "run");
      try {
        if (t.id === "addr" && main && addr) await api(`/api/servers/${s.id}/domains/${main.id}`, { method: "PATCH", body: { name: addr } });
        if (t.id === "files") {
          const groups = new Map<string, File[]>();
          for (const f of files) groups.set(folderOf(s, f), [...(groups.get(folderOf(s, f)) ?? []), f]);
          for (const [dir, list] of groups) {
            const u = await api<{ url: string }>(`/api/servers/${s.id}/files/upload?dir=${encodeURIComponent(`/${dir}`)}`);
            const form = new FormData();
            for (const f of list) form.append("files", f);
            const res = await fetch(u.url, { method: "POST", body: form });
            if (!res.ok) throw new Error(`올리지 못했어요 (${res.status})`);
            paths.push(...list.map((f) => (dir ? `${dir}/${f.name}` : f.name)));
          }
        }
        if (t.id === "auto") await api(`/api/servers/${s.id}/mc/auto`, { method: "POST" });
        if (t.id === "ai") await api(`/api/servers/${s.id}/ai/setup`, { body: { goal: goal.trim() || "올린 파일에 맞게 설정해 줘", files: paths } });
        if (t.id === "end") await new Promise((r) => setTimeout(r, 400));
        set(t.id, "ok", t.id === "ai" ? "콘솔 옆 AI 에서 진행을 볼 수 있어요" : t.id === "auto" ? "서버를 켜면 이어서 진행돼요" : undefined);
      } catch (e) {
        set(t.id, "fail", e instanceof Error ? e.message : String(e));
      }
    }
    finish();
    setStep(steps.findIndex((x) => x.id === "done"));
  };

  const pct = Math.round((step / (steps.length - 1)) * 100);
  const isLastInput = steps[step + 1]?.id === "install";
  const next = () => (isLastInput ? void install() : setStep(step + 1));
  const failed = tasks.filter((t) => t.state === "fail");

  return (
    <div className="mx-auto max-w-5xl">
      <div className="mb-4 flex items-center justify-between text-sm">
        <Link href={`/servers/${s.id}`} onClick={finish} className="text-muted hover:text-white">← 서버 화면으로</Link>
        {cur.id !== "install" && cur.id !== "done" && <button onClick={() => toPanel()} className="text-muted hover:text-white">건너뛰고 직접 할게요</button>}
      </div>
      <div className="grid overflow-hidden rounded-[2rem] border border-line bg-panel md:grid-cols-[240px_1fr]">
        {/* 왼쪽: 단계 */}
        <aside className="border-b border-line bg-black/20 p-6 md:border-b-0 md:border-r">
          <div className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/img/thumb/${THUMB[s.category] ?? "vps"}.webp`} alt="" className="h-12 w-12 rounded-xl object-cover" />
            <div className="min-w-0"><div className="truncate font-bold">{s.name}</div><div className="text-xs text-muted">{KIND[s.category] ?? s.line} 설치</div></div>
          </div>
          <ol className="mt-6 flex gap-2 overflow-x-auto md:flex-col md:gap-1">
            {steps.map((x, i) => (
              <li key={x.id} className={cx("flex shrink-0 items-center gap-3 rounded-xl px-3 py-2 text-sm", i === step ? "bg-accent/20 font-bold text-white" : i < step ? "text-white/80" : "text-muted")}>
                <span className={cx("grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs font-bold", i < step ? "bg-ok text-[#05060a]" : i === step ? "bg-accent text-white" : "bg-white/10")}>{i < step ? "✓" : i + 1}</span>{x.label}
              </li>
            ))}
          </ol>
        </aside>

        {/* 오른쪽: 지금 단계 */}
        <section className="flex min-h-[520px] flex-col p-6 md:p-10">
          <div className="h-1.5 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-accent transition-all duration-500" style={{ width: `${pct}%` }} /></div>
          <div key={cur.id} className="sub-in flex-1 pt-8">
            {cur.id === "hello" && (
              <div>
                <h1 className="text-3xl font-extrabold tracking-tight md:text-4xl">{s.name} 설치를 시작할게요</h1>
                <p className="mt-3 text-muted">몇 가지만 고르면 나머지는 저희가 알아서 맞춰요. 언제든 건너뛸 수 있어요.</p>
                <div className="mt-8 grid gap-3 sm:grid-cols-3">
                  {[["종류", s.egg?.name ?? KIND[s.category] ?? s.line], ["메모리", mb(s.limits.memoryMb)], ["저장공간", mb(s.limits.diskMb)]].map(([k, v]) => (
                    <div key={k} className="rounded-2xl border border-line bg-white/[0.03] px-4 py-4"><div className="text-xs text-muted">{k}</div><div className="mt-1 truncate text-lg font-bold">{v}</div></div>
                  ))}
                </div>
                {main && <div className="mt-3 rounded-2xl border border-line bg-white/[0.03] px-4 py-4"><div className="text-xs text-muted">서버 주소</div><div className="mt-1 font-mono text-lg font-bold">{main.hostname}</div></div>}
              </div>
            )}

            {cur.id === "addr" && (
              <div>
                <h1 className="text-3xl font-extrabold tracking-tight">서버 주소를 정해 주세요</h1>
                <p className="mt-3 text-muted">친구들이 이 주소로 들어와요. 지금 그대로 써도 돼요.</p>
                {main ? (
                  <div className="mt-8 flex items-center overflow-hidden rounded-2xl border border-white/20 bg-black/30 focus-within:border-accent">
                    <input value={addr ?? sub} onChange={(e) => setAddr(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""))} maxLength={32}
                      className="min-w-0 flex-1 bg-transparent px-5 py-4 font-mono text-2xl font-bold outline-none" aria-label="주소 이름" />
                    <span className="pr-5 font-mono text-2xl text-muted">.{base}</span>
                  </div>
                ) : <p className="mt-8 rounded-2xl bg-white/[0.04] p-4 text-sm text-muted">주소를 만드는 중이에요. 나중에 설정 › 주소에서 바꿀 수 있어요.</p>}
                <p className="mt-3 text-xs text-muted">영문 소문자 · 숫자 · - 로 3자 이상. 내 도메인은 설치가 끝난 뒤 설정 › 주소에서 붙일 수 있어요.</p>
              </div>
            )}

            {cur.id === "goal" && (
              <div>
                <h1 className="text-3xl font-extrabold tracking-tight">어떤 서버로 만들까요?</h1>
                <p className="mt-3 text-muted">적어 주면 AI 가 설정을 맞춰요. 비워 두면 기본 그대로 설치해요.</p>
                <textarea value={goal} onChange={(e) => setGoal(e.target.value)} rows={4} maxLength={2000} placeholder={`예: ${(EXAMPLES[s.category] ?? ["원하는 용도"])[0]}`}
                  className="mt-8 w-full resize-none rounded-3xl border border-white/15 bg-white/[0.04] px-5 py-4 text-lg outline-none placeholder:text-white/25 focus:border-accent focus:ring-4 focus:ring-accent/25" />
                <div className="mt-3 flex flex-wrap gap-2">
                  {(EXAMPLES[s.category] ?? []).map((x) => <button key={x} onClick={() => setGoal(x)} className={cx("rounded-full border px-4 py-2 text-sm transition", goal === x ? "border-accent bg-accent/15 text-white" : "border-line text-muted hover:text-white")}>{x}</button>)}
                </div>
              </div>
            )}

            {cur.id === "files" && (
              <div>
                <h1 className="text-3xl font-extrabold tracking-tight">{mc ? `쓰고 싶은 ${mod ? "모드" : "플러그인"}가 있나요?` : "넣을 파일이 있나요?"}</h1>
                <p className="mt-3 text-muted">{mc ? `.jar 는 ${mod ? "mods" : "plugins"} 폴더에 바로 들어가요. 설정 파일은 AI 가 읽고 맞춰요.` : "올린 파일은 서버에 바로 들어가요."}</p>
                <div onClick={() => pick.current?.click()}
                  onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
                  onDrop={(e) => { e.preventDefault(); setDrag(false); add(e.dataTransfer.files); }}
                  className={cx("mt-8 grid cursor-pointer place-items-center rounded-3xl border-2 border-dashed px-5 py-10 text-center transition", drag ? "border-accent bg-accent/10" : "border-white/15 hover:border-white/35")}>
                  <span className="grid h-12 w-12 place-items-center rounded-full bg-white/[0.06]"><ActIcon name="upload" size={22} /></span>
                  <div className="mt-3 font-semibold">끌어다 놓거나 눌러서 고르세요</div>
                  <div className="mt-1 text-sm text-muted">{mc ? ".jar · .yml · .zip" : "여러 개도 돼요"}</div>
                  <input ref={pick} type="file" multiple hidden onChange={(e) => { add(e.target.files); e.target.value = ""; }} />
                </div>
                {files.length > 0 && (
                  <div className="mt-4 max-h-56 space-y-1.5 overflow-y-auto">
                    {files.map((f) => (
                      <div key={f.name + f.size} className="flex items-center gap-3 rounded-2xl bg-white/[0.04] px-3 py-2 text-sm">
                        <FileIcon name={f.name} size={24} />
                        <span className="min-w-0 flex-1 truncate">{f.name}</span>
                        <span className="shrink-0 rounded-full bg-white/10 px-2 py-0.5 text-[11px] text-muted">{folderOf(s, f) === "aude-setup" ? "AI 가 맞춤" : folderOf(s, f) ? `${folderOf(s, f)} 폴더` : "맨 위 폴더"}</span>
                        <span className="shrink-0 text-xs text-muted">{size(f.size)}</span>
                        <button onClick={() => setFiles((v) => v.filter((x) => x !== f))} aria-label="빼기" className="shrink-0 text-muted hover:text-white"><ActIcon name="x" size={14} /></button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {cur.id === "auto" && (
              <div>
                <h1 className="text-3xl font-extrabold tracking-tight">필요한 것들을 같이 깔까요?</h1>
                <p className="mt-3 text-muted">대부분의 서버에 쓰는 것들이에요. 켜 두는 걸 추천해요.</p>
                <button onClick={() => setAuto((v) => !v)} className={cx("mt-8 flex w-full items-center gap-4 rounded-3xl border px-5 py-4 text-left transition", auto ? "border-accent bg-accent/10" : "border-line")}>
                  <span className={cx("grid h-7 w-7 shrink-0 place-items-center rounded-lg border-2 text-sm font-bold", auto ? "border-accent bg-accent text-white" : "border-white/30")}>{auto ? "✓" : ""}</span>
                  <span><span className="block font-bold">자동 세팅 하기</span><span className="block text-sm text-muted">버튼 하나로 아래를 모두 깔고 맞춰요.</span></span>
                </button>
                <div className={cx("mt-3 grid gap-2 sm:grid-cols-2", !auto && "opacity-40")}>
                  {[{ name: "베드락 접속", why: "휴대폰 · 콘솔에서도 들어와요" }, ...(mcAuto.data?.essentials ?? []), { name: "한국어", why: "서버 안내 문구를 한국어로" }].map((x) => (
                    <div key={x.name} className="flex items-center gap-3 rounded-2xl border border-line px-4 py-3">
                      <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-ok/15 text-sm font-bold text-ok">✓</span>
                      <span className="min-w-0"><span className="block font-semibold">{x.name}</span><span className="block text-xs text-muted">{x.why}</span></span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {cur.id === "install" && (
              <div>
                <h1 className="text-3xl font-extrabold tracking-tight">설치하는 중이에요</h1>
                <p className="mt-3 text-muted">창을 닫지 말고 잠시만 기다려 주세요.</p>
                <TaskList tasks={tasks} />
              </div>
            )}

            {cur.id === "done" && (
              <div>
                <div className={cx("grid h-16 w-16 place-items-center rounded-full text-3xl", failed.length ? "bg-warn/20 text-warn" : "bg-ok/20 text-ok")}>{failed.length ? "!" : "✓"}</div>
                <h1 className="mt-5 text-3xl font-extrabold tracking-tight md:text-4xl">{failed.length ? "거의 다 됐어요" : "설치가 끝났어요!"}</h1>
                <p className="mt-3 text-muted">{failed.length ? "몇 가지는 못 했어요. 서버 화면에서 다시 해 볼 수 있어요." : "이제 서버를 켜고 친구를 불러 보세요."}</p>
                {tasks.length > 0 && <TaskList tasks={tasks} />}
                {main && <div className="mt-6 rounded-2xl border border-line bg-white/[0.03] px-4 py-4"><div className="text-xs text-muted">서버 주소</div><div className="mt-1 font-mono text-lg font-bold">{addr && addr !== sub && !failed.some((t) => t.id === "addr") ? `${addr}.${base}` : main.hostname}</div></div>}
              </div>
            )}
          </div>

          {/* 아래: 이전 · 다음 */}
          {cur.id !== "install" && (
            <div className="mt-8 flex items-center justify-between gap-3 border-t border-line pt-6">
              {cur.id === "done" || step === 0 ? <span /> : <button onClick={() => setStep(step - 1)} className="rounded-full px-5 py-3 text-sm font-semibold text-muted hover:text-white">이전</button>}
              {cur.id === "done" ? (
                <div className="flex flex-wrap gap-2">
                  {s.permissions.power && <button onClick={async () => { try { if (!s.needsEula) await api(`/api/servers/${s.id}/power`, { body: { action: "start" } }); } catch (e) { toast.err(e); } toPanel(); }} className="rounded-full bg-ok px-6 py-3 text-sm font-bold text-[#05060a] transition hover:-translate-y-px">서버 켜고 콘솔 보기</button>}
                  <button onClick={() => toPanel()} className="rounded-full border border-white/25 px-6 py-3 text-sm font-bold hover:border-white/50">서버 화면으로</button>
                </div>
              ) : (
                <button onClick={next} disabled={cur.id === "addr" && addr !== null && addr.length < 3}
                  className="rounded-full bg-white px-7 py-3 text-sm font-bold text-[#05060a] transition hover:-translate-y-px disabled:opacity-40">
                  {step === 0 ? "설치 시작하기" : isLastInput ? "설치하기" : "다음"}
                </button>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

function TaskList({ tasks }: { tasks: Task[] }) {
  return (
    <ol className="mt-8 space-y-2">
      {tasks.map((t) => (
        <li key={t.id} className={cx("flex items-start gap-3 rounded-2xl border px-4 py-3", t.state === "fail" ? "border-bad/50 bg-bad/10" : t.state === "run" ? "border-accent/50 bg-accent/10" : "border-line")}>
          <span className={cx("mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs font-bold",
            t.state === "ok" ? "bg-ok text-[#05060a]" : t.state === "fail" ? "bg-bad text-white" : t.state === "run" ? "animate-spin border-2 border-accent border-t-transparent" : "bg-white/10")}>
            {t.state === "ok" ? "✓" : t.state === "fail" ? "!" : ""}
          </span>
          <span className="min-w-0"><span className={cx("block font-semibold", t.state === "wait" && "text-muted")}>{t.label}</span>
            {t.note && <span className={cx("block text-sm", t.state === "fail" ? "text-bad" : "text-muted")}>{t.state === "fail" ? `원인: ${t.note}` : t.note}</span>}</span>
        </li>
      ))}
    </ol>
  );
}
