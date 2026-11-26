"use client";
import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { cx, toast } from "@/components/ui";
import type { ServerInfo } from "./types";

const EXAMPLES: Record<string, string[]> = {
  MINECRAFT: ["20명 야생 서버, 경제 플러그인과 땅 보호", "친구들끼리 하는 모드팩 서버", "미니게임 서버, 로비와 스폰 보호"],
  DISCORD_BOT: ["Node.js 디스코드 봇, 24시간 켜 두기", "Python 음악 봇"],
  TELEGRAM_BOT: ["Python 텔레그램 알림 봇"],
  APP: ["Next.js 웹사이트", "Express API 서버"],
};
const SEEN = (id: string) => `aude-setup-seen-${id}`;
export const REINSTALLED = (id: string) => `aude-reinstalled-${id}`;
const MOD_LOADERS = ["fabric", "forge", "neoforge", "quilt"];
const size = (n: number) => (n > 1048576 ? `${(n / 1048576).toFixed(1)}MB` : `${Math.max(1, Math.round(n / 1024))}KB`);

/** 파일이 들어갈 폴더: 마크 .jar → plugins (모드 로더면 mods), 나머지 → aude-setup (AI 가 읽고 적용) */
function folderOf(s: ServerInfo, f: File) {
  if (s.category === "MINECRAFT" && f.name.toLowerCase().endsWith(".jar")) return MOD_LOADERS.includes((s.mcLoader ?? "").toLowerCase()) ? "mods" : "plugins";
  return "aude-setup";
}

/**
 * AI 자동 세팅: 서버를 처음 만들었을 때(하루 안)나 재설치한 직후에만 큰 창으로 한 번 뜬다.
 * 모드·플러그인·설정 파일을 같이 올리면 AI 가 그 파일까지 맞춰서 설정한다.
 */
export function AutoSetup({ s, onStarted }: { s: ServerInfo; onStarted: () => void }) {
  const [open, setOpen] = useState(false);
  const [goal, setGoal] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [drag, setDrag] = useState(false);
  const [step, setStep] = useState<"" | "upload" | "setup">("");
  const pick = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!s.permissions.ai || s.status !== "ACTIVE") return;
    const fresh = Date.now() - new Date(s.createdAt).getTime() < 86_400_000;
    const reinstalled = localStorage.getItem(REINSTALLED(s.id)) === "1";
    if ((fresh && !localStorage.getItem(SEEN(s.id))) || reinstalled) setOpen(true);
  }, [s.id, s.createdAt, s.status, s.permissions.ai]);

  const add = (list: FileList | null) => {
    if (!list) return;
    setFiles((v) => [...v, ...Array.from(list).filter((f) => !v.some((x) => x.name === f.name && x.size === f.size))].slice(0, 100));
  };
  const close = () => { localStorage.setItem(SEEN(s.id), "1"); localStorage.removeItem(REINSTALLED(s.id)); setOpen(false); };

  const start = async () => {
    try {
      // 1) 폴더별로 묶어서 서버에 올리기
      const paths: string[] = [];
      if (files.length) {
        setStep("upload");
        const groups = new Map<string, File[]>();
        for (const f of files) groups.set(folderOf(s, f), [...(groups.get(folderOf(s, f)) ?? []), f]);
        for (const [dir, list] of groups) {
          const u = await api<{ url: string }>(`/api/servers/${s.id}/files/upload?dir=${encodeURIComponent(`/${dir}`)}`);
          const form = new FormData();
          for (const f of list) form.append("files", f);
          const res = await fetch(u.url, { method: "POST", body: form });
          if (!res.ok) throw new Error(`파일 올리기 실패 (${res.status})`);
          paths.push(...list.map((f) => `${dir}/${f.name}`));
        }
      }
      // 2) AI 에게 세팅 맡기기
      setStep("setup");
      await api(`/api/servers/${s.id}/ai/setup`, { body: { goal, files: paths } });
      close(); onStarted(); toast.ok("세팅을 시작했어요. AI 탭에서 진행 상황을 볼 수 있어요.");
    } catch (e) { toast.err(e); } finally { setStep(""); }
  };

  if (!open) return null;
  const ex = EXAMPLES[s.category] ?? ["원하는 용도를 적어 주세요"];
  const mc = s.category === "MINECRAFT";
  const busy = step !== "";
  return (
    <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-black/75 p-4 backdrop-blur-md">
      <div className="relative my-8 w-full max-w-2xl overflow-hidden rounded-[2rem] border border-accent/40 bg-[#0b0a14] p-8 shadow-[0_40px_140px_-30px_rgba(139,107,255,.7)] md:p-12">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(60%_80%_at_50%_0%,rgba(139,107,255,.28),transparent)]" />
        <button onClick={close} aria-label="닫기" className="absolute right-5 top-5 grid h-9 w-9 place-items-center rounded-full text-xl text-muted hover:bg-white/10 hover:text-white">×</button>
        <div className="relative text-center">
          <div className="text-sm font-semibold tracking-widest text-accent">AI 자동 세팅</div>
          <h2 className="mt-3 text-3xl font-extrabold tracking-tight md:text-4xl">어떤 서버로 만들까요?</h2>
          <p className="mt-3 text-muted">{mc ? "원하는 걸 적고, 쓰고 싶은 모드·플러그인·설정 파일을 올려 주세요." : "원하는 걸 적고, 필요한 파일이 있으면 올려 주세요."}</p>

          <textarea value={goal} onChange={(e) => setGoal(e.target.value)} rows={3} maxLength={2000} autoFocus
            placeholder={`예: ${ex[0]}`}
            className="mt-8 w-full resize-none rounded-3xl border border-white/15 bg-white/[0.04] px-5 py-4 text-lg outline-none transition placeholder:text-white/25 focus:border-accent focus:ring-4 focus:ring-accent/25" />
          <div className="mt-3 flex flex-wrap justify-center gap-2">
            {ex.map((x) => <button key={x} onClick={() => setGoal(x)} className={cx("rounded-full border px-4 py-2 text-sm transition", goal === x ? "border-accent bg-accent/15 text-white" : "border-line text-muted hover:text-white")}>{x}</button>)}
          </div>

          {/* 파일 올리기 */}
          <div onClick={() => pick.current?.click()}
            onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
            onDrop={(e) => { e.preventDefault(); setDrag(false); add(e.dataTransfer.files); }}
            className={cx("mt-6 cursor-pointer rounded-3xl border-2 border-dashed px-5 py-6 transition", drag ? "border-accent bg-accent/10" : "border-white/15 hover:border-white/35")}>
            <div className="font-semibold">{mc ? "모드 · 플러그인 · 설정 파일 올리기" : "파일 올리기"}</div>
            <div className="mt-1 text-sm text-muted">끌어다 놓거나 눌러서 고르세요{mc ? " (.jar · .yml · .zip …)" : ""}</div>
            <input ref={pick} type="file" multiple hidden onChange={(e) => { add(e.target.files); e.target.value = ""; }} />
          </div>
          {files.length > 0 && (
            <div className="mt-3 max-h-48 space-y-1.5 overflow-y-auto text-left">
              {files.map((f) => (
                <div key={f.name + f.size} className="flex items-center gap-3 rounded-2xl bg-white/[0.04] px-4 py-2 text-sm">
                  <span className="min-w-0 flex-1 truncate">{f.name}</span>
                  <span className="shrink-0 rounded-full bg-white/10 px-2 py-0.5 text-[11px] text-muted">{folderOf(s, f) === "aude-setup" ? "AI 가 적용" : `${folderOf(s, f)} 폴더`}</span>
                  <span className="shrink-0 text-xs text-muted">{size(f.size)}</span>
                  <button disabled={busy} onClick={() => setFiles((v) => v.filter((x) => x !== f))} aria-label="빼기" className="shrink-0 text-muted hover:text-white">×</button>
                </div>
              ))}
            </div>
          )}

          <button onClick={() => void start()} disabled={(goal.trim().length < 5 && files.length === 0) || busy}
            className="mt-8 w-full rounded-full bg-white py-4 text-lg font-bold text-[#05060a] transition hover:-translate-y-px disabled:opacity-40">
            {step === "upload" ? "파일 올리는 중…" : step === "setup" ? "세팅하는 중… (1~2분)" : "자동 세팅 시작"}
          </button>
          <button onClick={close} disabled={busy} className="mt-3 text-sm text-muted hover:text-white">직접 할게요</button>
        </div>
      </div>
    </div>
  );
}
