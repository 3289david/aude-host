"use client";
import Link from "next/link";
import { mcName } from "@/lib/mcTypes";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { api, mb } from "@/lib/api";
import { Loading, Select, Copy, useApi, cx, toast } from "@/components/ui";
import { FileIcon, ActIcon } from "@/components/FileIcon";
import { FloatArt, Blocks, Confetti } from "@/components/Motion";
import type { ServerInfo } from "../types";
import { SEEN, REINSTALLED } from "../AutoSetup";
import { StarterPick, PickCard, type StarterData, type StarterResult } from "../tabs/Starter";
import { javaFor, JAVA_IMAGES } from "../tabs/Startup";
import { Head, BigChoice, TaskList, Progress, waitInstall, retry, sleep, useKeepOpen, type Task } from "./parts";
import { uri } from "../tabs/DbStudio";
import type { DbInfo } from "@aude/core/dbAdmin";
import { BotSetup } from "./BotSetup";

// 첫 화면의 움직이는 3D 섬 (무거워서 브라우저에서만, 필요할 때)
const VoxelStage = dynamic(() => import("@/components/VoxelStage").then((m) => m.VoxelStage), { ssr: false });

type Net = { domains: { id: string; type: string; hostname: string }[] };
type McAuto = { auto: { state: string; until?: string; items?: string[] } | null; items: { id: string; name: string; why: string; port: boolean }[] };

const MOD_LOADERS = ["fabric", "forge", "neoforge", "quilt"], PLUGIN_LOADERS = ["paper", "purpur", "spigot", "folia"];
const THUMB: Record<string, string> = { MINECRAFT: "minecraft", DISCORD_BOT: "discord-bot", TELEGRAM_BOT: "telegram-bot", APP: "apps", DATABASE: "database", GENERAL: "vps" };
const KIND: Record<string, string> = { MINECRAFT: "마인크래프트 서버", DISCORD_BOT: "디스코드 봇", TELEGRAM_BOT: "텔레그램 봇", APP: "웹 · 앱", DATABASE: "데이터베이스", GENERAL: "리눅스 서버" };
const ITEM_ART: Record<string, string> = { geyser: "/img/variant/bedrock.webp", bluemap: "/img/landing/domain.webp", "simple-voice-chat": "/img/ai/hero.webp", spark: "/img/servers/install.webp", korean: "/img/order/name.webp" };
const size = (n: number) => (n > 1048576 ? `${(n / 1048576).toFixed(1)}MB` : `${Math.max(1, Math.round(n / 1024))}KB`);

/** 아무것도 안 적었을 때 쓸 주소 이름: brave-fox-42 */
const A = ["brave", "happy", "sunny", "lucky", "tiny", "swift", "cozy", "magic", "crazy", "shiny", "jolly", "super"], B = ["fox", "panda", "whale", "tiger", "bunny", "otter", "koala", "dragon", "penguin", "hamster", "turtle", "cookie"];
const randomName = () => { const r = crypto.getRandomValues(new Uint32Array(3)); return `${A[r[0]! % A.length]}-${B[r[1]! % B.length]}-${10 + (r[2]! % 90)}`; };

/** 파일이 들어갈 폴더: 마크 .jar → plugins (모드 로더면 mods), 다른 서버는 맨 위 폴더 */
function folderOf(s: ServerInfo, f: File) {
  if (s.category !== "MINECRAFT") return "";
  return MOD_LOADERS.includes((s.mcLoader ?? s.egg?.variant ?? "").toLowerCase()) ? "mods" : "plugins";
}

/** 디스코드 봇은 봇 전용 설치 화면으로 */
export function SetupWizard({ id }: { id: string }) {
  const { data: s, error } = useApi<ServerInfo>(`/api/servers/${id}`);
  if (!s) return <Loading error={error} />;
  return s.category === "DISCORD_BOT" ? <BotSetup s={s} /> : <ServerSetup id={id} />;
}

/** 설치 화면: 한 화면에 하나씩 크게 묻고, 고른 것을 순서대로 설치한다 */
function ServerSetup({ id }: { id: string }) {
  const router = useRouter();
  const { data: s, error } = useApi<ServerInfo>(`/api/servers/${id}`);
  const loader = (s?.mcLoader ?? s?.egg?.variant ?? "").toLowerCase();
  const isDb = s?.category === "DATABASE", dbReady = isDb && !!s?.permissions.settings && !!s?.permissions.power && s?.backend === "PTERODACTYL";
  const [conn, setConn] = useState<DbInfo | null>(null);
  const mc = s?.category === "MINECRAFT", mod = MOD_LOADERS.includes(loader);
  const plug = !!s && mc && s.backend === "PTERODACTYL" && PLUGIN_LOADERS.includes(loader) && s.permissions.plugins;
  const canVersion = !!s && mc && loader === "paper" && s.backend === "PTERODACTYL" && s.permissions.startup;
  const net = useApi<Net>(s?.permissions.network ? `/api/servers/${id}/network` : null);
  const bases = useApi<{ base: string | null }>(s?.permissions.network ? `/api/servers/${id}/domains` : null);
  const mcAuto = useApi<McAuto>(plug ? `/api/servers/${id}/mc/auto` : null);
  const starter = useApi<StarterData>(plug ? `/api/servers/${id}/mc/starter` : null);
  const papers = useApi<{ versions: string[] }>(canVersion ? `/api/servers/${id}/mc/paper` : null);

  const [step, setStep] = useState(0);
  const [first, setFirst] = useState(false); // 만든 지 하루 안이고 설치 화면을 끝낸 적이 없음
  const [addr, setAddr] = useState("");
  const [random, setRandom] = useState("");
  const [check, setCheck] = useState<{ name: string; reason: string | null } | null>(null);
  const [ver, setVer] = useState("");
  const [picks, setPicks] = useState<string[]>([]);
  const [items, setItems] = useState<string[] | null>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [drag, setDrag] = useState(false);
  const [tasks, setTasks] = useState<Task[]>([]);
  /** 설치가 오래 걸리거나 안 돼서 여기서 멈춤 */
  const [late, setLate] = useState<"slow" | "failed" | null>(null);
  const pick = useRef<HTMLInputElement>(null);

  useEffect(() => { setRandom(randomName()); }, []);
  useEffect(() => { if (s) try { setFirst(Date.now() - new Date(s.createdAt).getTime() < 86_400_000 && !localStorage.getItem(SEEN(s.id))); } catch { /* 저장소를 못 쓰면 처음이 아닌 것으로 */ } }, [s]);
  const main = net.data?.domains.find((d) => d.type === "SUBDOMAIN") ?? null;
  const sub = main?.hostname.split(".")[0] ?? "", base = main?.hostname.split(".").slice(1).join(".") ?? bases.data?.base ?? "";
  // 적는 동안 쓸 수 있는 이름인지 바로 알려 준다
  useEffect(() => {
    if (!addr || addr === sub) { setCheck(null); return; }
    let off = false;
    const t = setTimeout(() => { api<{ reason: string | null }>(`/api/servers/${id}/domains?name=${encodeURIComponent(addr)}&base=${encodeURIComponent(base)}`).then((r) => { if (!off) setCheck({ name: addr, reason: r.reason }); }, () => { if (!off) setCheck(null); }); }, 350);
    return () => { off = true; clearTimeout(t); };
  }, [addr, sub, base, id]);
  useEffect(() => { window.scrollTo({ top: 0, behavior: "smooth" }); }, [step]);

  useKeepOpen(tasks.length > 0 && tasks.some((t) => t.state === "run") && !late);

  if (!s) return <Loading error={error} />;
  const canFiles = s.permissions["files.write"] && !isDb;
  // 비워 두면: 처음 만드는 서버는 랜덤, 이미 쓰던 서버는 지금 주소 그대로
  const finalAddr = addr || (main && !first ? sub : random);
  // 지도 · 음성 채팅은 포트를 하나씩 쓴다. 남는 포트가 하나면 둘 중 하나만
  const onePort = s.limits.allocations < 3;
  const autoItems = mcAuto.data?.items ?? [];
  const chosen = items ?? mcAuto.data?.auto?.items ?? autoItems.map((x) => x.id).filter((x) => !onePort || x !== "simple-voice-chat");
  // Paper 1.21 부터는 spark 가 서버에 들어 있어서 끄고 켤 게 없다
  const [vMajor = 0, vMinor = 0] = (ver || starter.data?.version || "").split(".").map(Number);
  const builtIn = (k: string) => k === "spark" && loader !== "spigot" && (vMajor > 1 || (vMajor === 1 && vMinor >= 21));
  const flip = (k: string) => {
    const port = autoItems.find((x) => x.id === k)?.port, on = !chosen.includes(k);
    const rest = chosen.filter((x) => x !== k && !(on && port && onePort && autoItems.find((y) => y.id === x)?.port));
    setItems(on ? [...rest, k] : rest);
  };

  const steps = [
    { id: "hello", label: "시작" },
    ...(s.permissions.network ? [{ id: "addr", label: "주소" }] : []),
    ...(canVersion ? [{ id: "version", label: "버전" }] : []),
    ...(plug || canFiles ? [{ id: "files", label: mc ? (mod ? "모드" : "플러그인") : "파일" }] : []),
    ...(plug ? [{ id: "auto", label: "기본 구성" }] : []),
    { id: "install", label: "설치" },
    { id: "done", label: "완료" },
  ];
  const cur = steps[step]!;
  const finish = () => { try { localStorage.setItem(SEEN(s.id), "1"); localStorage.removeItem(REINSTALLED(s.id)); } catch { /* 무시 */ } };
  const toPanel = () => { finish(); router.push(`/servers/${s.id}`); };
  // 고르지 않고 나가면 기본 세팅은 기다리지 않고 바로 시작한다
  const skip = () => { const a = mcAuto.data?.auto; if (a?.state === "PENDING" && a.until) void api(`/api/servers/${s.id}/mc/auto`, { body: { items: chosen } }).catch(() => undefined); toPanel(); };
  const add = (list: FileList | null) => { if (!list) return; const got = Array.from(list); /* 입력칸을 비우면 목록도 비워져서 먼저 옮겨 담는다 */ setFiles((v) => [...v, ...got.filter((f) => !mc || /\.jar$/i.test(f.name)).filter((f) => !v.some((x) => x.name === f.name && x.size === f.size))].slice(0, 100)); };

  const todo = picks.filter((x) => !starter.data?.installed.includes(x));
  const plan = (): Task[] => {
    const t = (tid: string, label: string, on: boolean): Task[] => (on ? [{ id: tid, label, state: "wait" }] : []);
    return [
      ...t("ready", "서버 준비", s.backend === "PTERODACTYL"),
      ...t("addr", `주소를 ${finalAddr}.${base} 로 설정`, s.permissions.network && finalAddr !== sub),
      ...t("version", `마인크래프트 ${ver} 설치`, !!ver),
      ...t("starter", `플러그인 ${todo.length}개 설치`, todo.length > 0),
      ...t("files", `내 파일 ${files.length}개 올리기`, files.length > 0),
      ...t("auto", `기본 구성 ${chosen.length}개 설치`, plug),
      ...t("db", "데이터베이스 켜고 비밀번호 만들기", dbReady),
    ];
  };

  const run = async (list: Task[]) => {
    setTasks(list);
    setStep(steps.findIndex((x) => x.id === "install"));
    const set = (tid: string, state: Task["state"], note?: string) => setTasks((v) => v.map((t) => (t.id === tid ? { ...t, state, note } : t)));
    const put = (path: string, body: unknown, method = "POST") => api<Record<string, unknown>>(`/api/servers/${s.id}${path}`, { method, body });
    for (const t of list) {
      set(t.id, "run");
      let note: string | undefined;
      try {
        if (t.id === "ready") {
          const r = await waitInstall(s.id, (x) => set(t.id, "run", x));
          if (r !== "ready") { setLate(r); set(t.id, r === "slow" ? "run" : "fail", r === "slow" ? "아직 설치하고 있어요" : "서버를 만들지 못했어요. 저희가 확인하고 있어요."); break; }
        }
        if (t.id === "addr") {
          // 랜덤 이름이 마침 겹치면 다른 이름으로 다시
          for (let i = 0, name = finalAddr; ; i++) {
            try { await put(main ? `/domains/${main.id}` : "/domains", main ? { name } : { type: "SUBDOMAIN", name: `${name}.${base}` }, main ? "PATCH" : "POST"); break; }
            catch (e) { if (addr || i >= 3 || !(e instanceof Error && e.message.includes("이미"))) throw e; name = randomName(); setRandom(name); }
          }
        }
        if (t.id === "version") {
          await retry(() => put("/mc/paper", { version: ver }));
          const img = JAVA_IMAGES[`Java ${javaFor(ver)}`];
          if (img) await put("/startup", { dockerImage: img }, "PUT");
          note = `Java ${javaFor(ver)} 로 맞췄어요`;
        }
        if (t.id === "starter") {
          const bad: StarterResult[] = [];
          for (const [i, slug] of todo.entries()) {
            set(t.id, "run", `${i + 1} / ${todo.length} · ${starter.data?.items.find((x) => x.slug === slug)?.name ?? slug}`);
            const get = async () => (await put("/mc/starter", { slugs: [slug], ...(ver ? { version: ver } : {}) })) as { results: StarterResult[] };
            let r = await retry(get);
            if (r.results.some((x) => !x.ok)) r = await get();
            bad.push(...r.results.filter((x) => !x.ok));
          }
          if (bad.length) { set(t.id, "fail", bad.map((x) => `${x.name}: ${x.reason ?? "받지 못했어요."}`).join(" ")); continue; }
          note = "서버를 켜면 기본 설정을 적용해요";
        }
        if (t.id === "files") {
          const groups = new Map<string, File[]>();
          for (const f of files) groups.set(folderOf(s, f), [...(groups.get(folderOf(s, f)) ?? []), f]);
          for (const [dir, l] of groups) {
            const u = await api<{ url: string }>(`/api/servers/${s.id}/files/upload?dir=${encodeURIComponent(`/${dir}`)}`);
            const form = new FormData();
            for (const f of l) form.append("files", f);
            await retry(async () => { const res = await fetch(u.url, { method: "POST", body: form }); if (!res.ok) throw new Error(`올리지 못했어요 (${res.status})`); });
          }
        }
        if (t.id === "auto") {
          const get = async () => (await put("/mc/auto", { items: chosen })) as { failed: string[] };
          let r = await retry(get);
          if (r.failed?.length) r = await get();
          if (r.failed?.length) { set(t.id, "fail", `${r.failed.join(", ")} 을(를) 받지 못했어요. 나머지는 설치했어요.`); continue; }
          note = "서버를 켜면 설정을 마무리해요";
        }
        if (t.id === "db") {
          await retry(() => put("/power", { action: "start" }));
          let ok = false, why = "";
          for (const from = Date.now(); !ok && Date.now() - from < 3 * 60_000; ) {
            await sleep(4000);
            try { ok = (await put("/db", { action: "setup" })).ok === true; } catch (e) { why = e instanceof Error ? e.message : String(e); }
          }
          if (!ok) throw new Error(why || "아직 켜지는 중이에요. 잠시 뒤 DB 메뉴에서 확인해 주세요.");
        }
        set(t.id, "ok", note);
      } catch (e) { set(t.id, "fail", e instanceof Error ? e.message : String(e)); }
    }
    if (isDb) await api<DbInfo>(`/api/servers/${s.id}/db`).then((x) => setConn(x.ready ? x : null), () => undefined);
    finish();
    await Promise.all([net.reload(), starter.reload()]).catch(() => undefined);
    setStep(steps.findIndex((x) => x.id === "done"));
  };

  const lastInput = steps[step + 1]?.id === "install";
  const failed = tasks.filter((t) => t.state === "fail");
  const addrBad = !!addr && (addr.length < 3 || (check?.name === addr && !!check.reason));
  const next = () => (lastInput ? void run(plan()) : setStep(step + 1));
  const word = mod ? "모드가" : "플러그인이";

  return (
    <div className="easy-ui mx-auto max-w-5xl">
      <div className="mb-4 flex items-center justify-between text-sm">
        <Link href={`/servers/${s.id}`} onClick={(e) => { if (cur.id === "install") e.preventDefault(); else { e.preventDefault(); skip(); } }} className="text-muted hover:text-white">← {isDb ? "데이터베이스 화면으로" : "서버 화면으로"}</Link>
        {cur.id !== "install" && cur.id !== "done" && <button onClick={skip} className="text-muted hover:text-white">건너뛰기</button>}
      </div>
      <Progress steps={steps} step={step} />

      <section key={cur.id} className="sub-in relative">
        {cur.id === "hello" && (
          <div className="text-center">
            {mc ? <VoxelStage preset="island" className="mx-auto h-72 w-full max-w-xl md:h-80" /> : <FloatArt src={`/img/${THUMB[s.category] === "vps" ? "apps" : THUMB[s.category]}.webp`} cubes className="mx-auto h-64 w-80" />}
            <h1 className="text-3xl font-extrabold md:text-4xl">{s.name}</h1>
            <p className="mt-3 text-lg text-muted">{isDb ? "주소만 정하면 켜고 비밀번호까지 만들어요." : "몇 가지만 선택하면 나머지는 자동으로 설치해요."}</p>
            <div className="mt-6 flex flex-wrap justify-center gap-2 text-sm">{[(s.egg && (s.category === "MINECRAFT" ? mcName(s.egg) : s.egg.name)) ?? KIND[s.category] ?? s.line, `메모리 ${mb(s.limits.memoryMb)}`, `저장공간 ${mb(s.limits.diskMb)}`].map((x) => <span key={x} className="rounded-full bg-white/[0.07] px-4 py-2 font-semibold">{x}</span>)}</div>
          </div>
        )}

        {cur.id === "addr" && (
          <div>
            <Head art="/img/order/name.webp" title={isDb ? "데이터베이스 주소를 정해 주세요" : "서버 주소를 정해 주세요"} sub={isDb ? "봇이나 프로그램이 이 주소로 연결해요." : "이 주소로 서버에 접속해요."} />
            <div className={cx("flex items-center overflow-hidden rounded-3xl border-2 bg-black/30 transition", addrBad ? "border-bad" : "border-white/20 focus-within:border-accent")}>
              <input autoFocus value={addr} onChange={(e) => setAddr(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""))} onKeyDown={(e) => { if (e.key === "Enter" && !addrBad) next(); }} maxLength={32} placeholder={main && !first ? sub : random}
                className="min-w-0 flex-1 bg-transparent py-6 pl-5 font-mono text-base font-extrabold sm:text-2xl md:pl-6 outline-none placeholder:text-white/30 md:text-4xl" aria-label="주소 이름" />
              <span className="shrink-0 pr-5 font-mono text-sm text-muted sm:text-lg md:pr-6 md:text-3xl">.{base}</span>
            </div>
            <div className="mt-4 flex min-h-12 flex-wrap items-center justify-between gap-3 text-base" aria-live="polite">
              {!addr ? <span className="text-muted">{main && !first ? "입력하지 않으면 현재 주소를 유지해요." : <>입력하지 않으면 <b className="font-mono text-white">{random}</b> 로 만들어요.</>}</span>
                : addr.length < 3 ? <span className="text-muted">영문 · 숫자로 3자 이상 적어 주세요.</span>
                : addr === sub ? <span className="text-muted">현재 주소예요.</span>
                : check?.name !== addr ? <span className="text-muted">확인 중…</span>
                : check.reason ? <span className="font-semibold text-bad">{check.reason}</span> : <span className="font-semibold text-ok">사용할 수 있는 주소예요.</span>}
              <button type="button" onClick={() => { const n = randomName(); setRandom(n); setAddr(n); }} className="inline-flex items-center gap-2 rounded-full border border-white/20 px-5 py-2.5 text-sm font-bold hover:border-white/50"><ActIcon name="refresh" />랜덤 이름</button>
            </div>
          </div>
        )}

        {cur.id === "version" && (
          <div>
            <Head art="/img/order/version.webp" title="마인크래프트 버전" sub="접속할 게임과 같은 버전을 선택해 주세요." />
            <div className="grid gap-3 sm:grid-cols-2">
              <BigChoice on={!ver} onClick={() => setVer("")} title="현재 버전" sub={starter.data?.version ? `마인크래프트 ${starter.data.version}` : "바꾸지 않아요"} />
              <BigChoice on={!!ver && ver === papers.data?.versions[0]} disabled={!papers.data} onClick={() => setVer(papers.data!.versions[0]!)} title="최신 버전" sub={papers.data ? `마인크래프트 ${papers.data.versions[0]}` : "불러오는 중…"} />
            </div>
            <div className="mt-6 text-base font-bold">다른 버전</div>
            <Select value={ver} onChange={(e) => setVer(e.target.value)} disabled={!papers.data} placeholder="버전 고르기" aria-label="마인크래프트 버전" className="mt-2 rounded-3xl border-2 !px-6 !py-5 !text-xl font-bold">
              {(papers.data?.versions ?? []).map((v) => <option key={v} value={v}>{v}</option>)}
            </Select>
            {papers.error && <p className="mt-3 text-sm text-warn">버전 목록을 불러오지 못했어요. 설치한 뒤 게임 › 버전에서 바꿀 수 있어요.</p>}
          </div>
        )}

        {cur.id === "files" && (
          <div>
            <Head art="/img/variant/modpack.webp" title={mc ? `쓰고 싶은 ${word} 있나요?` : "넣을 파일이 있나요?"} sub={plug ? "선택하면 설치하고 기본 설정까지 해요. 없으면 다음을 누르세요." : mc ? "가진 .jar 파일을 올려 주세요. 없으면 다음을 누르세요." : "올린 파일은 서버에 바로 들어가요."} />
            {plug && (starter.data ? <StarterPick data={starter.data} value={picks} onChange={setPicks} /> : <Loading error={starter.error} />)}
            {canFiles && (
              <div onClick={() => pick.current?.click()} onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={(e) => { e.preventDefault(); setDrag(false); add(e.dataTransfer.files); }}
                className={cx("mt-5 flex cursor-pointer items-center gap-4 rounded-3xl border-2 border-dashed p-6 transition", drag ? "border-accent bg-accent/10" : "border-white/20 hover:border-white/40")}>
                <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-white/[0.07]"><ActIcon name="upload" size={26} /></span>
                <span><span className="block text-lg font-bold">파일 올리기</span><span className="block text-sm text-muted">끌어다 놓거나 눌러서 고르세요{mc ? " (.jar)" : ""}</span></span>
                <input ref={pick} type="file" multiple hidden accept={mc ? ".jar" : undefined} onClick={(e) => e.stopPropagation()} onChange={(e) => { add(e.target.files); e.target.value = ""; }} />
              </div>
            )}
            {files.map((f) => (
              <div key={f.name + f.size} className="mt-2 flex items-center gap-3 rounded-2xl bg-white/[0.04] px-4 py-3 text-base">
                <FileIcon name={f.name} size={30} /><span className="min-w-0 flex-1 truncate font-semibold">{f.name}</span>
                <span className="shrink-0 text-sm text-muted">{folderOf(s, f) ? `${folderOf(s, f)} 폴더` : ""} {size(f.size)}</span>
                <button onClick={() => setFiles((v) => v.filter((x) => x !== f))} aria-label={`${f.name} 빼기`} className="shrink-0 text-muted hover:text-white"><ActIcon name="x" size={18} /></button>
              </div>
            ))}
          </div>
        )}

        {cur.id === "auto" && (
          <div>
            <Head art="/img/servers/install.webp" title="기본 구성" sub="필요 없는 항목은 끄세요." />
            {!mcAuto.data ? <Loading error={mcAuto.error} /> : (
              <div className="grid gap-3">
                {autoItems.map((x) => <PickCard key={x.id} name={x.name} why={x.why} on={builtIn(x.id) || chosen.includes(x.id)} disabled={builtIn(x.id)} badge={builtIn(x.id) ? "기본 포함" : undefined} onClick={() => flip(x.id)} icon={<FloatArt src={ITEM_ART[x.id] ?? "/img/servers/install.webp"} dim={!builtIn(x.id) && !chosen.includes(x.id)} className="h-20 w-20" />} />)}
              </div>
            )}
            {onePort && <p className="mt-4 text-sm text-muted">이 서버는 포트가 {s.limits.allocations}개라 BlueMap 과 Simple Voice Chat 중 하나만 켤 수 있어요.</p>}
          </div>
        )}

        {cur.id === "install" && (
          <div className="mx-auto max-w-2xl text-center">
            <Blocks className="mx-auto mt-6 h-20 scale-150" />
            <h1 className="mt-6 text-3xl font-extrabold md:text-4xl">설치 중</h1>
            <p className="mt-2 text-lg text-muted">끝날 때까지 이 창을 닫지 마세요.</p>
            <TaskList tasks={tasks} />
          </div>
        )}

        {cur.id === "done" && (
          <div className="mx-auto max-w-2xl text-center">
            {!failed.length && !late && <Confetti />}
            <FloatArt src={failed.length ? "/img/servers/empty.webp" : isDb ? "/img/database.webp" : "/img/landing/start.webp"} cubes={!failed.length && !late} className="mx-auto h-60 w-60" />
            <h1 className="text-3xl font-extrabold md:text-4xl">{late === "slow" ? "아직 설치하고 있어요" : late ? "서버를 만들지 못했어요" : failed.length ? "일부를 설치하지 못했어요" : isDb ? "데이터베이스가 준비됐어요" : "설치 완료"}</h1>
            {late === "slow" && <p className="mt-3 text-lg text-muted">끝날 때까지 이 창을 닫아도 돼요.</p>}
            {isDb && conn ? (
              <div className="mt-6 rounded-3xl border border-line bg-black/30 p-5 text-left">
                <div className="flex items-center justify-between gap-3"><span className="font-bold">연결 주소</span><Copy text={uri(conn, encodeURIComponent(conn.password))} /></div>
                <div className="mt-2 break-all font-mono text-sm leading-6 text-white/80">{uri(conn, "••••••••")}</div>
              </div>
            ) : main && <p className="mt-3 font-mono text-xl font-bold text-accent">{main.hostname}</p>}
            {tasks.length > 0 && <TaskList tasks={tasks.filter((t) => !late || t.state !== "wait")} />}
            <div className="mt-8 grid gap-3">
              {late ? <button onClick={toPanel} className="rounded-3xl bg-white py-5 text-xl font-bold text-[#05060a]">{isDb ? "데이터베이스 화면으로 이동" : "서버 화면으로 이동"}</button> : isDb ? <button onClick={toPanel} className="rounded-3xl bg-white py-5 text-xl font-bold text-[#05060a]">연결 정보 보기</button> : s.permissions.power && <button onClick={async () => { if (!s.needsEula) try { await api(`/api/servers/${s.id}/power`, { body: { action: "start" } }); toast.ok("서버를 켜는 중이에요."); } catch (e) { toast.err(e); } toPanel(); }} className={cx("rounded-3xl py-5 text-xl font-bold", "bg-ok text-[#05060a]")}>{s.needsEula ? "서버 화면으로 이동" : "서버 켜기"}</button>}
              {!late && !isDb && !s.needsEula && <button onClick={toPanel} className="py-3 text-base font-semibold text-muted hover:text-white">나중에 켜기</button>}
            </div>
          </div>
        )}
      </section>

      {/* 아래에 늘 보이는 이전 · 다음 */}
      {cur.id !== "install" && cur.id !== "done" && (
        <div className="sticky bottom-0 z-30 mt-8 border-t border-line bg-bg/95 backdrop-blur">
          <div className="flex items-center gap-3 py-4">
            {step > 0 && <button onClick={() => setStep(step - 1)} className="rounded-2xl border-2 border-white/15 px-7 py-4 text-lg font-bold hover:border-white/40">이전</button>}
            <button onClick={next} disabled={cur.id === "addr" && addrBad} className="flex-1 rounded-2xl bg-white py-4 text-xl font-bold text-[#05060a] transition hover:-translate-y-px disabled:opacity-40">{step === 0 ? "시작하기" : lastInput ? "설치하기" : "다음"}</button>
          </div>
        </div>
      )}
    </div>
  );
}
