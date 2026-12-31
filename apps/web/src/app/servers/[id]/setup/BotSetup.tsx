"use client";
// 디스코드 봇 설치 화면: 코드 → 토큰 → 설치. 한 화면에 하나씩만 묻는다
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { api, mb } from "@/lib/api";
import { cx, toast } from "@/components/ui";
import { FileIcon, ActIcon } from "@/components/FileIcon";
import { FloatArt, Blocks, Confetti } from "@/components/Motion";
import type { ServerInfo } from "../types";
import { SEEN, REINSTALLED } from "../AutoSetup";
import { Head, BigChoice, TaskList, Progress, waitInstall, retry, useKeepOpen, type Task } from "./parts";

type From = "starter" | "files" | "git";
type Bot = { username: string; avatar: string | null };
/** 언어마다 다른 것: 올릴 파일과 시작 코드 */
const LANG: Record<string, { files: string; starter?: { id: "node" | "python"; name: string } }> = {
  nodejs: { files: "package.json 과 .js 파일을 올려 주세요. zip 도 돼요.", starter: { id: "node", name: "discord.js" } },
  python: { files: "requirements.txt 와 .py 파일을 올려 주세요. zip 도 돼요.", starter: { id: "python", name: "discord.py" } },
  java: { files: "빌드한 .jar 파일을 올려 주세요." },
  rust: { files: "Cargo.toml 이 있는 프로젝트를 zip 으로 올려 주세요." },
};
const isZip = (n: string) => /\.(zip|tar\.gz|tgz)$/i.test(n);
const TOKEN = /^[\w-]{20,}\.[\w-]{4,}\.[\w-]{20,}$/;
const size = (n: number) => (n > 1048576 ? `${(n / 1048576).toFixed(1)}MB` : `${Math.max(1, Math.round(n / 1024))}KB`);
const STEPS = [{ id: "hello", label: "시작" }, { id: "code", label: "코드" }, { id: "token", label: "토큰" }, { id: "install", label: "설치" }, { id: "done", label: "완료" }];

export function BotSetup({ s }: { s: ServerInfo }) {
  const router = useRouter();
  const lang = LANG[(s.egg?.variant ?? "").toLowerCase()] ?? { files: "봇 코드를 올려 주세요. zip 도 돼요." };
  const canFiles = s.permissions["files.write"], canBot = s.permissions.settings;
  const steps = STEPS.filter((x) => (x.id !== "code" || canFiles) && (x.id !== "token" || canBot));
  const [step, setStep] = useState(0);
  const [from, setFrom] = useState<From>(lang.starter ? "starter" : "files");
  const [files, setFiles] = useState<File[]>([]);
  const [drag, setDrag] = useState(false);
  const [token, setToken] = useState("");
  const [bot, setBot] = useState<{ token: string; ok: Bot | null; error?: string } | null>(null);
  const [appId, setAppId] = useState<string | null>(null);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [late, setLate] = useState<"slow" | "failed" | null>(null);
  const pick = useRef<HTMLInputElement>(null);
  useEffect(() => { window.scrollTo({ top: 0, behavior: "smooth" }); }, [step]);
  useKeepOpen(steps[step]!.id === "install");

  // 토큰을 붙여 넣으면 어떤 봇인지 바로 보여 준다
  const tk = token.trim();
  useEffect(() => {
    if (!TOKEN.test(tk)) return;
    let off = false;
    const t = setTimeout(() => { api<Bot>(`/api/servers/${s.id}/discord-bot`, { body: { check: tk } }).then((ok) => { if (!off) setBot({ token: tk, ok }); }, (e) => { if (!off) setBot({ token: tk, ok: null, error: e instanceof Error ? e.message : String(e) }); }); }, 300);
    return () => { off = true; clearTimeout(t); };
  }, [tk, s.id]);
  const checked = bot?.token === tk ? bot : null;

  const cur = steps[step]!, last = steps[step + 1]?.id === "install";
  const finish = () => { try { localStorage.setItem(SEEN(s.id), "1"); localStorage.removeItem(REINSTALLED(s.id)); } catch { /* 무시 */ } };
  const leave = (to = "") => { finish(); router.push(`/servers/${s.id}${to}`); };
  const add = (list: FileList | null) => { if (!list) return; const got = Array.from(list); /* 입력칸을 비우면 목록도 비워져서 먼저 옮겨 담는다 */ setFiles((v) => [...v, ...got.filter((f) => !v.some((x) => x.name === f.name && x.size === f.size))].slice(0, 100)); };

  const hasCode = canFiles && (from === "starter" ? !!lang.starter : from === "files" && files.length > 0);
  const run = async () => {
    const list: Task[] = [
      { id: "ready", label: "서버 준비", state: "wait" },
      ...(hasCode ? [{ id: "code", label: from === "starter" ? `${lang.starter!.name} 시작 코드 넣기` : `내 파일 ${files.length}개 올리기`, state: "wait" as const }] : []),
      ...(tk && canBot ? [{ id: "token", label: "봇 토큰 연결", state: "wait" as const }] : []),
      ...(hasCode ? [{ id: "check", label: "패키지와 시작 파일 맞추기", state: "wait" as const }] : []),
    ];
    setTasks(list);
    setStep(steps.findIndex((x) => x.id === "install"));
    const set = (id: string, state: Task["state"], note?: string) => setTasks((v) => v.map((t) => (t.id === id ? { ...t, state, note } : t)));
    const post = <T,>(path: string, body: unknown) => api<T>(`/api/servers/${s.id}${path}`, { body });
    for (const t of list) {
      set(t.id, "run");
      let note: string | undefined;
      try {
        if (t.id === "ready") {
          const r = await waitInstall(s.id, (x) => set(t.id, "run", x));
          if (r !== "ready") { setLate(r); set(t.id, r === "slow" ? "run" : "fail", r === "slow" ? "아직 설치하고 있어요" : "저희가 확인하고 있어요."); break; }
        }
        if (t.id === "code" && from === "starter") await retry(() => post("/discord-bot", { starter: lang.starter!.id }), 2);
        if (t.id === "code" && from === "files") {
          await retry(async () => {
            const u = await api<{ url: string }>(`/api/servers/${s.id}/files/upload?dir=%2F`), form = new FormData();
            for (const f of files) form.append("files", f);
            const res = await fetch(u.url, { method: "POST", body: form });
            if (!res.ok) throw new Error(`올리지 못했어요 (${res.status})`);
          });
          for (const f of files.filter((x) => isZip(x.name))) { set(t.id, "run", `${f.name} 푸는 중`); await post("/bot", { action: "unzip", file: f.name }); }
        }
        if (t.id === "token") { const r = await retry(() => post<{ username: string }>("/discord-bot", { token: tk }), 2); note = r.username; }
        if (t.id === "check") { const r = await post<{ done: string[]; left: string[] }>("/bot", { action: "auto" }); note = r.left.filter((x) => !(!tk && /TOKEN/.test(x))).join(" ") || undefined; }
        set(t.id, "ok", note);
      } catch (e) { set(t.id, "fail", e instanceof Error ? e.message : String(e)); }
    }
    if (tk) await api<{ appId?: string }>(`/api/servers/${s.id}/discord-bot`).then((x) => setAppId(x.appId ?? null), () => undefined);
    finish();
    setStep(steps.findIndex((x) => x.id === "done"));
  };

  const ok = (id: string) => tasks.some((t) => t.id === id && t.state === "ok"), failed = tasks.some((t) => t.state === "fail");
  const canStart = ok("code") && ok("token") && s.permissions.power;
  const start = async () => { try { await api(`/api/servers/${s.id}/power`, { body: { action: "start" } }); toast.ok("봇을 켜는 중이에요."); } catch (e) { toast.err(e); } leave(); };
  const blocked = cur.id === "token" && !!tk && (!TOKEN.test(tk) || !checked?.ok);
  const big = "block w-full rounded-3xl py-5 text-center text-xl font-bold";

  return (
    <div className="easy-ui mx-auto max-w-4xl">
      <div className="mb-4 flex items-center justify-between text-sm">
        <Link href={`/servers/${s.id}`} onClick={(e) => { e.preventDefault(); if (cur.id !== "install") leave(); }} className="text-muted hover:text-white">← 봇 화면으로</Link>
        {cur.id !== "install" && cur.id !== "done" && <button onClick={() => leave()} className="text-muted hover:text-white">건너뛰기</button>}
      </div>
      <Progress steps={steps} step={step} />

      <section key={cur.id} className="sub-in relative">
        {cur.id === "hello" && (
          <div className="text-center">
            <FloatArt src="/img/discord-bot.webp" cubes className="mx-auto h-64 w-80" />
            <h1 className="text-3xl font-extrabold md:text-4xl">{s.name}</h1>
            <p className="mt-3 text-lg text-muted">봇 코드와 토큰을 넣으면 바로 켤 수 있어요.</p>
            <div className="mt-6 flex flex-wrap justify-center gap-2 text-sm">{[s.egg?.name ?? "디스코드 봇", `메모리 ${mb(s.limits.memoryMb)}`, `저장공간 ${mb(s.limits.diskMb)}`].map((x) => <span key={x} className="rounded-full bg-white/[0.07] px-4 py-2 font-semibold">{x}</span>)}</div>
          </div>
        )}

        {cur.id === "code" && (
          <div>
            <Head art={`/img/variant/${LANG[(s.egg?.variant ?? "").toLowerCase()] ? s.egg!.variant!.toLowerCase() : "nodejs"}.webp`} title="봇 코드를 넣어 주세요" sub="나중에 파일 메뉴에서 바꿀 수 있어요." />
            <div className={cx("grid gap-3", lang.starter ? "sm:grid-cols-3" : "sm:grid-cols-2")}>
              {lang.starter && <BigChoice on={from === "starter"} onClick={() => setFrom("starter")} title="시작 코드" sub={`${lang.starter.name} 로 만든 봇이 들어가요.`} />}
              <BigChoice on={from === "files"} onClick={() => setFrom("files")} title="내 파일" sub="가진 코드를 올려요." />
              <BigChoice on={from === "git"} onClick={() => setFrom("git")} title="GitHub" sub="설치한 뒤에 저장소를 연결해요." />
            </div>
            {from === "files" && (
              <>
                <button type="button" onClick={() => pick.current?.click()} onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={(e) => { e.preventDefault(); setDrag(false); add(e.dataTransfer.files); }}
                  className={cx("mt-4 flex w-full items-center gap-4 rounded-3xl border-2 border-dashed p-6 text-left transition", drag ? "border-accent bg-accent/10" : "border-white/20 hover:border-white/40")}>
                  <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-white/[0.07]"><ActIcon name="upload" size={26} /></span>
                  <span><span className="block text-lg font-bold">파일 올리기</span><span className="block text-sm text-muted">{lang.files}</span></span>
                </button>
                <input ref={pick} type="file" multiple hidden onChange={(e) => { add(e.target.files); e.target.value = ""; }} />
                {files.map((f) => (
                  <div key={f.name + f.size} className="mt-2 flex items-center gap-3 rounded-2xl bg-white/[0.04] px-4 py-3 text-base">
                    <FileIcon name={f.name} size={30} /><span className="min-w-0 flex-1 truncate font-semibold">{f.name}</span>
                    <span className="shrink-0 text-sm text-muted">{size(f.size)}</span>
                    <button onClick={() => setFiles((v) => v.filter((x) => x !== f))} aria-label={`${f.name} 빼기`} className="shrink-0 text-muted hover:text-white"><ActIcon name="x" size={18} /></button>
                  </div>
                ))}
              </>
            )}
          </div>
        )}

        {cur.id === "token" && (
          <div>
            <Head art="/img/discord-bot.webp" title="봇 토큰을 넣어 주세요" sub="지금 없으면 비워 두고 나중에 넣어도 돼요." />
            <input autoFocus type="password" autoComplete="off" value={token} onChange={(e) => setToken(e.target.value)} placeholder="봇 토큰" aria-label="봇 토큰"
              className={cx("w-full rounded-3xl border-2 bg-black/30 px-6 py-5 font-mono text-xl outline-none placeholder:font-sans placeholder:text-white/30", checked && !checked.ok ? "border-bad" : checked?.ok ? "border-ok" : "border-white/20 focus:border-accent")} />
            <div className="mt-4 min-h-14 text-base" aria-live="polite">
              {!tk ? <a href="https://discord.com/developers/applications" target="_blank" rel="noopener noreferrer" className="inline-flex rounded-full border border-white/20 px-5 py-2.5 text-sm font-bold hover:border-white/50">디스코드 개발자 포털 열기</a>
                : !TOKEN.test(tk) ? <span className="text-muted">토큰을 끝까지 복사했는지 확인해 주세요.</span>
                : !checked ? <span className="text-muted">확인 중…</span>
                : !checked.ok ? <span className="font-semibold text-bad">{checked.error}</span>
                : <span className="flex items-center gap-3 font-bold">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {checked.ok.avatar ? <img src={checked.ok.avatar} alt="" className="h-11 w-11 rounded-2xl" /> : <span className="h-3 w-3 rounded-full bg-ok" />}{checked.ok.username}
                  </span>}
            </div>
            {!tk && <p className="mt-2 text-sm text-muted">내 앱의 Bot 메뉴에서 Reset Token 을 누르면 받을 수 있어요.</p>}
          </div>
        )}

        {cur.id === "install" && (
          <div className="mx-auto max-w-2xl text-center">
            <Blocks className="mx-auto mt-6 h-20 scale-150" />
            <h1 className="mt-6 text-3xl font-extrabold md:text-4xl">봇을 설치하고 있어요</h1>
            <p className="mt-2 text-lg text-muted">끝날 때까지 이 창을 닫지 마세요.</p>
            <TaskList tasks={tasks} />
          </div>
        )}

        {cur.id === "done" && (
          <div className="mx-auto max-w-2xl text-center">
            {!failed && !late && <Confetti />}
            <FloatArt src={failed ? "/img/servers/empty.webp" : "/img/discord-bot.webp"} cubes={!failed && !late} className="mx-auto h-52 w-64" />
            <h1 className="text-3xl font-extrabold md:text-4xl">{late === "slow" ? "아직 설치하고 있어요" : late ? "서버를 만들지 못했어요" : failed ? "확인할 것이 있어요" : "설치가 끝났어요"}</h1>
            {late === "slow" && <p className="mt-3 text-lg text-muted">이 창을 닫아도 설치는 계속돼요.</p>}
            <TaskList tasks={tasks.filter((t) => !late || t.state !== "wait")} />
            <div className="mt-8 grid gap-3">
              {late ? <button onClick={() => leave()} className={cx(big, "bg-white text-[#05060a]")}>봇 화면으로 이동</button>
                : from === "git" ? <button onClick={() => leave("?tab=deploy")} className={cx(big, "bg-white text-[#05060a]")}>GitHub 연결하기</button>
                : canStart ? <button onClick={() => void start()} className={cx(big, "bg-ok text-[#05060a]")}>봇 켜기</button>
                : <button onClick={() => leave(ok("code") ? "?tab=bot" : "?tab=files")} className={cx(big, "bg-white text-[#05060a]")}>{ok("code") ? "토큰 넣으러 가기" : "코드 넣으러 가기"}</button>}
              {appId && !late && <a href={`https://discord.com/oauth2/authorize?client_id=${appId}&scope=bot+applications.commands&permissions=117824`} target="_blank" rel="noopener noreferrer" className={cx(big, "bg-[#5865F2] text-white")}>디스코드 서버에 초대하기</a>}
              {!late && <button onClick={() => leave()} className="py-3 text-base font-semibold text-muted hover:text-white">봇 화면으로 이동</button>}
            </div>
          </div>
        )}
      </section>

      {cur.id !== "install" && cur.id !== "done" && (
        <div className="sticky bottom-0 z-30 mt-8 border-t border-line bg-bg/95 backdrop-blur">
          <div className="flex items-center gap-3 py-4">
            {step > 0 && <button onClick={() => setStep(step - 1)} className="rounded-2xl border-2 border-white/15 px-7 py-4 text-lg font-bold hover:border-white/40">이전</button>}
            <button onClick={() => (last ? void run() : setStep(step + 1))} disabled={blocked} className="flex-1 rounded-2xl bg-white py-4 text-xl font-bold text-[#05060a] transition hover:-translate-y-px disabled:opacity-40">{step === 0 ? "시작하기" : last ? "설치하기" : "다음"}</button>
          </div>
        </div>
      )}
    </div>
  );
}
