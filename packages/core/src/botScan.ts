// 봇 코드 자동 인식: 언어 · 시작 파일 · 패키지 · 환경변수를 파일에서 읽고, 빠진 것을 채운다.
// 규칙으로만 찾는다 (AI 를 쓰지 않아 빠르고 무료). 환경변수의 "값" 은 밖으로 내보내지 않는다.
import { builtinModules } from "node:module";
import { db, t, eq, and } from "@aude/db";
import { ops, type ServerRow } from "./serverOps";
import { pteroClient, ptero } from "./pterodactyl";
import { logActivity } from "./activity";
import { parseEnv, setEnv } from "./envFile";
export { parseEnv };

// bun 은 예전에 만든 서버를 위해서만 남겨 둔다. 새로 고를 수 있는 것은 BOT_VARIANTS (catalog.ts)
export type Lang = "node" | "bun" | "python" | "java" | "rust";
export const LANG_NAME: Record<Lang, string> = { node: "Node.js", bun: "Bun", python: "Python", java: "Java", rust: "Rust" };
const VARIANT: Record<Lang, string> = { node: "nodejs", bun: "bun", python: "python", java: "java", rust: "rust" };
export const langOfVariant = (v?: string | null): Lang | null => (Object.entries(VARIANT).find(([, x]) => x === v?.toLowerCase())?.[0] as Lang) ?? null;

export type SourceFile = { path: string; text: string };
export type EnvUse = { name: string; /** 코드에 기본값이 있어 비워도 된다 */ optional: boolean; /** 값이 들어 있다 */ set: boolean; file: string };
export type Detected = {
  lang: Lang | null; entry: string | null;
  packages: { file: string | null; have: string[]; missing: string[]; /** 이름을 확신할 수 없어 직접 확인이 필요한 것 */ unknown: string[] };
  env: EnvUse[]; loadsEnv: boolean;
};

/** 파이썬: import 이름 → 설치 이름. 여기 있는 것만 자동으로 넣는다 (비슷한 이름의 다른 패키지를 깔지 않게) */
const PIP: Record<string, string> = {
  discord: "discord.py", nextcord: "nextcord", disnake: "disnake", interactions: "discord-py-interactions", dotenv: "python-dotenv", aiohttp: "aiohttp", aiosqlite: "aiosqlite", aiofiles: "aiofiles", asyncpg: "asyncpg", aiomysql: "aiomysql",
  requests: "requests", httpx: "httpx", PIL: "Pillow", nacl: "PyNaCl", yaml: "PyYAML", bs4: "beautifulsoup4", lxml: "lxml", pymongo: "pymongo", motor: "motor", redis: "redis", pymysql: "PyMySQL", MySQLdb: "mysqlclient", mysql: "mysql-connector-python",
  psycopg2: "psycopg2-binary", sqlalchemy: "SQLAlchemy", yt_dlp: "yt-dlp", youtube_dl: "youtube-dl", wavelink: "wavelink", lavalink: "lavalink", openai: "openai", anthropic: "anthropic", numpy: "numpy", pandas: "pandas", matplotlib: "matplotlib",
  flask: "Flask", fastapi: "fastapi", uvicorn: "uvicorn", pytz: "pytz", dateutil: "python-dateutil", apscheduler: "APScheduler", schedule: "schedule", psutil: "psutil", colorama: "colorama", rich: "rich", loguru: "loguru", pydantic: "pydantic",
  jwt: "PyJWT", cv2: "opencv-python-headless", sklearn: "scikit-learn", websockets: "websockets", telegram: "python-telegram-bot", telebot: "pyTelegramBotAPI", aiogram: "aiogram", gtts: "gTTS", emoji: "emoji", feedparser: "feedparser", easy_pil: "easy-pil", mcstatus: "mcstatus", koreanbots: "koreanbots",
};
const PY_STD = new Set("__future__ abc argparse array ast asyncio atexit base64 bisect builtins calendar cmath codecs collections colorsys concurrent configparser contextlib copy csv ctypes dataclasses datetime decimal difflib dis email enum errno fnmatch fractions functools gc getpass glob gzip hashlib heapq hmac html http imaplib importlib inspect io ipaddress itertools json keyword linecache locale logging lzma math mimetypes multiprocessing numbers operator os pathlib pickle pkgutil platform pprint queue random re sched secrets select shelve shlex shutil signal smtplib socket sqlite3 ssl stat statistics string struct subprocess sys tempfile textwrap threading time timeit token tomllib trace traceback types typing typing_extensions unicodedata unittest urllib uuid warnings wave weakref webbrowser xml xmlrpc zipfile zlib zoneinfo audioop".split(" "));
const NODE_STD = new Set([...builtinModules, "bun", "test"]);
/** 실행 환경이 알아서 주는 값 */
const SYSTEM_ENV = new Set(["NODE_ENV", "PATH", "HOME", "PWD", "USER", "PORT", "SERVER_PORT", "SERVER_IP", "SERVER_MEMORY", "TZ", "LANG", "DEBUG", "CI", "PYTHONUNBUFFERED"]);

const uniq = <T,>(a: T[]) => [...new Set(a)];
/** 여러 줄 주석 빼기. 정규식으로 하면 닫히지 않은 주석이 많은 파일에서 아주 오래 걸린다 */
function noBlock(x: string) {
  let out = "", at = 0;
  for (;;) { const a = x.indexOf("/*", at), b = a < 0 ? -1 : x.indexOf("*/", a + 2); if (b < 0) return out + x.slice(at); out += x.slice(at, a); at = b + 2; }
}
/** 주석은 빼고 본다 (// 앞이 : 면 주소라서 남긴다) */
const noComment = (x: string, lang: Lang) => (lang === "python" ? x.replace(/^[ \t]*#.*$/gm, "") : noBlock(x).replace(/(^|[^:"'`])\/\/.*$/gm, "$1"));

export function nodeImports(text: string): string[] {
  const out: string[] = [];
  for (const m of noComment(text, "node").matchAll(/(?:\brequire\s*\(\s*|\bimport\s*\(\s*|\bfrom\s*|\bimport\s*)["']([^"'\n]+)["']/g)) {
    const x = m[1]!;
    if (/^[./#]|^(node|bun|https?|data):/.test(x) || x.length > 200 || !/^(@[\w.-]+\/)?[\w.-]+(\/|$)/.test(x)) continue;
    const name = x.startsWith("@") ? x.split("/").slice(0, 2).join("/") : x.split("/")[0]!;
    if (name === "@" || (name.startsWith("@") && !/^@[\w.-]+\/[\w.-]+$/.test(name)) || NODE_STD.has(name)) continue;
    out.push(name);
  }
  return uniq(out);
}
export function pyImports(text: string, local: Set<string>): string[] {
  const out: string[] = [], src = noComment(text, "python");
  for (const m of src.matchAll(/^[ \t]*(?:from\s+([A-Za-z_]\w*)(?:\.[\w.]*)?\s+import\b|import\s+([^\n;]+))/gm)) {
    const names = m[1] ? [m[1]] : m[2]!.split(",").map((x) => x.trim().split(/[\s.]/)[0]!);
    for (const n of names) if (/^[A-Za-z_]\w*$/.test(n) && !PY_STD.has(n) && !local.has(n)) out.push(n);
  }
  return uniq(out);
}
/** 코드에서 읽는 환경변수 이름 */
export function envNames(text: string, lang: Lang): { name: string; optional: boolean }[] {
  const src = noComment(text, lang), out = new Map<string, boolean>();
  const put = (name: string, optional: boolean) => { if (/^[A-Za-z_]\w*$/.test(name) && !SYSTEM_ENV.has(name)) out.set(name, (out.get(name) ?? true) && optional); };
  if (lang === "python") {
    for (const m of src.matchAll(/\b(?:os\.)?(?:getenv|environ\.get)\(\s*["'](\w+)["']\s*(,)?/g)) put(m[1]!, !!m[2]);
    for (const m of src.matchAll(/\b(?:os\.)?environ\[\s*["'](\w+)["']\s*\]/g)) put(m[1]!, false);
  } else if (lang === "java") {
    for (const m of src.matchAll(/\bSystem\.getenv\(\s*"(\w+)"\s*\)/g)) put(m[1]!, false);
  } else if (lang === "rust") {
    for (const m of src.matchAll(/\b(?:env|dotenvy|dotenv)::var(?:_os)?\(\s*"(\w+)"\s*\)\s*(\.unwrap_or|\.ok\(\))?/g)) put(m[1]!, !!m[2]);
  } else {
    for (const m of src.matchAll(/\b(?:process\.env|Bun\.env|import\.meta\.env)(?:\.([A-Za-z_]\w*)|\[\s*["'](\w+)["']\s*\])\s*(\|\||\?\?)?/g)) put((m[1] ?? m[2])!, !!m[3]);
    for (const m of src.matchAll(/\{([^{}]+)\}\s*=\s*(?:process|Bun)\.env\b/g)) for (const x of m[1]!.split(",")) { const [k, d] = x.split("="); put(k!.split(":")[0]!.trim(), d !== undefined); }
  }
  return [...out].map(([name, optional]) => ({ name, optional }));
}

const reqNames = (text: string) => text.split(/\r?\n/).map((l) => l.replace(/#.*/, "").trim()).filter((l) => l && !l.startsWith("-")).map((l) => l.split(/[\s<>=!~;[@]/)[0]!).filter(Boolean);
/** Cargo.toml 의 [dependencies] 에 적힌 이름 */
export function cargoDeps(text: string): string[] {
  const out: string[] = [];
  let on = false;
  for (const raw of text.split(/\r?\n/)) {
    const l = raw.trim(), h = l.match(/^\[([^\]]+)\]/)?.[1];
    if (h) { const one = h.match(/^dependencies\.([\w-]+)$/)?.[1]; if (one) out.push(one); on = h === "dependencies"; continue; }
    const k = on ? l.match(/^([\w-]+)(?:\.\w+)?\s*=/)?.[1] : null;
    if (k) out.push(k);
  }
  return uniq(out);
}
const norm = (x: string) => x.toLowerCase().replace(/[-_.]+/g, "-");
const json = <T,>(x: string | undefined): T | null => { try { return x ? (JSON.parse(x) as T) : null; } catch { return null; } };
/** 손님이 쓴 파일이라 모양이 다를 수 있다 */
const pkgOf = (x: string | undefined): Pkg | null => {
  const p = json<Pkg>(x), obj = (v: unknown) => (v && typeof v === "object" && !Array.isArray(v) ? v : undefined);
  if (!obj(p)) return null;
  const s = obj(p!.scripts) as Record<string, unknown> | undefined;
  return { ...p, main: typeof p!.main === "string" ? p!.main : undefined, scripts: s && Object.fromEntries(Object.entries(s).filter(([, v]) => typeof v === "string" && v.length < 2000)) as Record<string, string>, dependencies: obj(p!.dependencies) as Pkg["dependencies"], devDependencies: obj(p!.devDependencies) as Pkg["dependencies"], optionalDependencies: obj(p!.optionalDependencies) as Pkg["dependencies"] };
};
type Pkg = { main?: string; scripts?: Record<string, string>; dependencies?: Record<string, string>; devDependencies?: Record<string, string>; optionalDependencies?: Record<string, string> };

/** 파일 이름과 내용만으로 알아낸다 (서버에 닿지 않아 따로 시험할 수 있다) */
export function detect(names: { path: string; size: number }[], files: SourceFile[], current: Lang | null): Detected {
  const has = (p: string) => names.some((x) => x.path === p), text = (p: string) => files.find((x) => x.path === p)?.text;
  const root = names.filter((x) => !x.path.slice(1).includes("/")).map((x) => x.path.slice(1));
  const by = (re: RegExp) => names.filter((x) => re.test(x.path));
  const js = by(/\.(js|mjs|cjs|ts|mts)$/i), py = by(/\.py$/i), jar = by(/^\/[^/]+\.jar$/i).filter((x) => !/(sources|javadoc)\.jar$/i.test(x.path));
  const pkg = pkgOf(text("/package.json"));

  let lang: Lang | null = null;
  if (has("/Cargo.toml") && !has("/package.json") && !has("/requirements.txt")) lang = "rust";
  else if (js.length && (!py.length || has("/package.json") || js.length > py.length)) lang = current === "bun" ? "bun" : "node";
  else if (py.length) lang = "python";
  else if (jar.length || has("/pom.xml") || has("/build.gradle") || has("/build.gradle.kts")) lang = "java";
  // 둘 다 있으면 지금 서버 언어를 믿는다
  if (lang !== "rust" && js.length && py.length && !has("/package.json")) lang = current === "python" || current === "node" || current === "bun" ? current : lang;

  let entry: string | null = null;
  if (lang === "node" || lang === "bun") {
    const start = pkg?.scripts?.start?.match(/(?:^|&&|\s)(?:node|bun(?:\s+run)?|tsx|ts-node)\s+(?:-[\w=./-]+\s+)*([\w./-]+\.[mc]?[jt]s)\b/)?.[1];
    const pick = [start, pkg?.main, "index.js", "bot.js", "main.js", "app.js", "index.mjs", "index.cjs", "index.ts", "bot.ts", "main.ts", "src/index.js", "src/bot.js", "src/main.js", "src/index.ts", "src/bot.ts", "src/main.ts"].filter((x): x is string => !!x).map((x) => x.replace(/^\.?\//, ""));
    entry = pick.find((x) => has(`/${x}`)) ?? files.find((f) => /\.[mc]?[jt]s$/.test(f.path) && /\.login\s*\(/.test(f.text))?.path.slice(1) ?? null;
  } else if (lang === "python") {
    const runs = files.filter((f) => f.path.endsWith(".py") && /\.(run|start)\s*\(/.test(f.text)).map((f) => f.path.slice(1));
    const pick = ["app.py", "main.py", "bot.py", "run.py", "__main__.py", "index.py", "src/main.py", "src/bot.py"];
    entry = pick.find((x) => runs.includes(x)) ?? runs[0] ?? pick.find((x) => has(`/${x}`)) ?? null;
  } else if (lang === "java") entry = [...jar].sort((a, b) => b.size - a.size)[0]?.path.slice(1) ?? null;
  else if (lang === "rust") entry = ["src/main.rs", ...by(/^\/src\/bin\/[^/]+\.rs$/i).map((x) => x.path.slice(1))].find((x) => has(`/${x}`)) ?? null;

  const code = files.filter((f) => (lang === "python" ? /\.py$/ : lang === "java" ? /\.java$/ : lang === "rust" ? /\.rs$/ : /\.[mc]?[jt]s$/).test(f.path));
  const packages: Detected["packages"] = { file: null, have: [], missing: [], unknown: [] };
  if (lang === "node" || lang === "bun") {
    const deps = Object.keys({ ...pkg?.dependencies, ...pkg?.devDependencies, ...pkg?.optionalDependencies });
    packages.file = has("/package.json") ? "package.json" : null;
    packages.have = Object.keys(pkg?.dependencies ?? {});
    packages.missing = uniq(code.flatMap((f) => nodeImports(f.text))).filter((x) => !deps.includes(x));
  } else if (lang === "python") {
    const local = new Set(names.flatMap((x) => x.path.slice(1).split("/").map((y) => y.replace(/\.py$/, ""))).concat(root.map((x) => x.replace(/\.py$/, ""))));
    packages.file = has("/requirements.txt") ? "requirements.txt" : null;
    packages.have = reqNames(text("/requirements.txt") ?? "");
    const have = new Set(packages.have.map(norm));
    // discord.py 를 고친 버전들은 import 이름이 모두 discord 다
    if (["py-cord", "discord-py-self", "discord"].some((x) => have.has(x))) have.add("discord-py");
    if (have.has("discord-py") || have.has("nextcord") || have.has("disnake")) have.add("aiohttp");
    for (const n of uniq(code.flatMap((f) => pyImports(f.text, local)))) {
      const p = PIP[n];
      if (!p) { if (!have.has(norm(n))) packages.unknown.push(n); }
      else if (!have.has(norm(p))) packages.missing.push(p);
    }
    if (packages.missing.includes("discord.py")) packages.missing = packages.missing.filter((x) => x !== "aiohttp");
  }

  if (lang === "rust") { packages.file = "Cargo.toml"; packages.have = cargoDeps(text("/Cargo.toml") ?? ""); }

  const values = parseEnv(text("/.env") ?? ""), uses = new Map<string, EnvUse>();
  if (lang) for (const f of code) for (const e of envNames(f.text, lang)) {
    const cur = uses.get(e.name);
    uses.set(e.name, { name: e.name, optional: (cur?.optional ?? true) && e.optional, set: !!values.get(e.name), file: cur?.file ?? f.path.slice(1) });
  }
  // 예시 파일(.env.example)에만 적힌 것은 있으면 좋은 값으로
  for (const f of files.filter((x) => /^\/\.env\.(example|sample|template)$/.test(x.path))) for (const k of parseEnv(f.text).keys()) if (!uses.has(k) && !SYSTEM_ENV.has(k)) uses.set(k, { name: k, optional: true, set: !!values.get(k), file: f.path.slice(1) });
  const loadsEnv = lang === "bun" || code.some((f) => (lang === "python" ? /load_dotenv|dotenv_values|from_dotenv|BaseSettings/ : /dotenv|loadEnvFile/).test(f.text)) || /--env-file|dotenv/.test(Object.values(pkg?.scripts ?? {}).join(" "));
  return { lang, entry, packages, env: [...uses.values()], loadsEnv };
}

const CODE = /\.(js|mjs|cjs|ts|mts|py|java|rs)$/i, META = /^(package\.json|Cargo\.toml|requirements\.txt|\.env|\.env\.(example|sample|template))$/;
const SKIP = /^(node_modules|\.git|venv|\.venv|__pycache__|\.local|\.npm|\.cache|dist|build|target|\.cargo|logs?|tmp|public|assets)$/i;
const MAX_FILES = 40, MAX_SIZE = 200_000;

/** 서버 파일을 읽어 온다: 맨 위 폴더 + 안쪽 두 단계까지 */
async function collect(s: ServerRow) {
  const names: { path: string; size: number }[] = [];
  let dirs = ["/"];
  for (let depth = 0; depth < 3 && dirs.length; depth++) {
    const got = await Promise.all(dirs.slice(0, 12).map(async (d) => ({ d, list: depth === 0 ? await ops.files.list(s, d) : await ops.files.list(s, d).catch(() => []) })));
    dirs = [];
    for (const { d, list } of got) for (const f of list) {
      const path = d === "/" ? `/${f.name}` : `${d}/${f.name}`;
      if (f.is_file) names.push({ path, size: f.size }); else if (!SKIP.test(f.name)) dirs.push(path);
    }
  }
  const want = names.filter((x) => x.size <= MAX_SIZE && (META.test(x.path.slice(1)) || (CODE.test(x.path) && !/\.(min\.js|d\.ts)$/.test(x.path))))
    .sort((a, b) => Number(META.test(b.path.slice(1))) - Number(META.test(a.path.slice(1))) || a.path.split("/").length - b.path.split("/").length).slice(0, MAX_FILES);
  const files: SourceFile[] = [];
  for (let i = 0; i < want.length; i += 8) files.push(...(await Promise.all(want.slice(i, i + 8).map(async (x) => ({ path: x.path, text: String(await ops.files.read(s, x.path).catch(() => "")) })))));
  return { names, files };
}

const ENTRY_VAR = /^(MAIN|JS|BOT_JS|PY|BOT_PY|PYTHON|BUN|JAR|INDEX|APP|START)_?FILE$|^(MAIN|JARFILE|STARTUP_FILE)$/i;

export async function scanBot(s: ServerRow) {
  const egg = s.eggId ? await db.query.eggs.findFirst({ where: eq(t.eggs.id, s.eggId) }) : null;
  const current = langOfVariant(egg?.variant);
  const [{ names, files }, st] = await Promise.all([collect(s), s.backend === "PTERODACTYL" && s.pteroIdentifier ? pteroClient.startup(s.pteroIdentifier).catch(() => null) : null]);
  const d = detect(names, files, current);
  // Rust 는 Cargo.toml 을 보고 켜서 시작 파일을 따로 정하지 않는다
  const v = current === "rust" ? undefined : st?.variables.find((x) => ENTRY_VAR.test(x.env_variable));
  const other = d.lang && current && d.lang !== current ? await db.query.eggs.findFirst({ where: and(eq(t.eggs.category, s.category), eq(t.eggs.variant, VARIANT[d.lang]), eq(t.eggs.enabled, true)) }) : null;
  return {
    ...d, current, empty: !d.lang, tokenVar: tokenVarOf(d.env.map((x) => x.name)),
    startup: v ? { name: v.env_variable, value: v.server_value || v.default_value, editable: v.is_editable } : null,
    /** 코드와 서버 언어가 다를 때 바꿀 수 있는지 */
    canSwitch: !!other,
    // 노드 봇이 .env 를 읽지 않으면 실행 옵션으로 읽게 할 수 있다
    nodeArgs: d.lang === "node" ? (() => { const a = st?.variables.find((x) => x.env_variable === "NODE_ARGS"); return a?.is_editable ? { value: a.server_value ?? "" } : null; })() : null,
  };
}
export type BotScan = Awaited<ReturnType<typeof scanBot>>;

/** 코드가 토큰을 읽는 이름 (DISCORD_TOKEN 이 아닐 수 있다) */
export function tokenVarOf(names: string[]): string {
  return names.find((x) => x === "DISCORD_TOKEN") ?? names.find((x) => /^(DISCORD_)?(BOT_)?TOKEN$/i.test(x)) ?? names.find((x) => /TOKEN/i.test(x) && /DISCORD|(^|_)BOT/i.test(x) && !/KOREAN|TOP_?GG|DBL|TELEGRAM|SLACK|WEBHOOK/i.test(x)) ?? "DISCORD_TOKEN";
}

/** 레지스트리에 정말 있는 패키지인지 보고 버전을 정한다 */
async function npmVersion(name: string): Promise<string | null> {
  const r = await fetch(`https://registry.npmjs.org/${name.replace("/", "%2f")}/latest`, { signal: AbortSignal.timeout(6000) }).catch(() => null);
  if (!r?.ok) return null;
  return ((await r.json().catch(() => ({}))) as { version?: string }).version ?? null;
}

/** 자동 설정: 빠진 패키지 · 환경변수 이름 · 시작 파일을 채운다. 이미 있는 값은 건드리지 않는다 */
export async function autoSetupBot(s: ServerRow, actorId: string, canStartup: boolean) {
  const x = await scanBot(s), done: string[] = [], left: string[] = [];
  if (!x.lang) throw new Error("아직 봇 코드가 없어요. 코드를 올리거나 시작 코드를 넣어 주세요.");
  if ((x.lang === "node" || x.lang === "bun") && (x.packages.missing.length || !x.packages.file)) {
    const raw = x.packages.file ? await ops.files.read(s, "/package.json") : "{}";
    const pkg = json<Pkg & Record<string, unknown>>(raw);
    if (!pkg || typeof pkg !== "object" || Array.isArray(pkg)) throw new Error("package.json 파일이 깨져 있어요. 파일 메뉴에서 확인해 주세요.");
    const found = await Promise.all(x.packages.missing.slice(0, 40).map(async (n) => [n, await npmVersion(n)] as const));
    const ok = found.filter(([, v]) => v);
    left.push(...found.filter(([, v]) => !v).map(([n]) => `${n} 패키지를 찾지 못했어요.`));
    if (ok.length || !x.packages.file) {
      const esm = x.entry?.endsWith(".mjs") ? {} : await usesEsm(s, x.entry);
      const next = { ...(x.packages.file ? {} : { name: "discord-bot", version: "1.0.0", private: true, ...(x.entry ? { main: x.entry } : {}), ...esm }), ...pkg, dependencies: Object.fromEntries(Object.entries({ ...pkg.dependencies, ...Object.fromEntries(ok.map(([n, v]) => [n, `^${v}`])) }).sort(([a], [b]) => a.localeCompare(b))) };
      await ops.files.write(s, "/package.json", JSON.stringify(next, null, 2) + "\n");
      done.push(ok.length ? `패키지 ${ok.length}개를 추가했어요.` : "package.json 을 만들었어요.");
    }
  }
  if (x.lang === "python" && x.packages.missing.length) {
    const cur = x.packages.file ? await ops.files.read(s, "/requirements.txt") : "";
    await ops.files.write(s, "/requirements.txt", `${cur.trimEnd()}${cur.trim() ? "\n" : ""}${x.packages.missing.join("\n")}\n`);
    done.push(`패키지 ${x.packages.missing.length}개를 추가했어요.`);
  }
  if (x.packages.unknown.length) left.push(`${x.packages.unknown.join(", ")} 패키지는 직접 확인해 주세요.`);

  const raw = await ops.files.list(s, "/").then((l) => l.some((f) => f.name === ".env")) ? await ops.files.read(s, "/.env") : "";
  const keys = parseEnv(raw), add = x.env.filter((e) => !keys.has(e.name) && !e.optional).map((e) => e.name);
  if (add.length) {
    await ops.files.write(s, "/.env", setEnv(raw, Object.fromEntries(add.map((k) => [k, ""]))));
    done.push(`환경변수 ${add.length}개의 이름을 넣었어요.`);
  }
  if (canStartup && s.pteroIdentifier) {
    if (x.entry && x.startup && x.startup.value !== x.entry && x.current === x.lang) {
      if (x.startup.editable) {
        const ok = await pteroClient.setVariable(s.pteroIdentifier, x.startup.name, x.entry).then(() => true, () => false);
        if (ok) done.push(`시작 파일을 ${x.entry} 로 바꿨어요.`);
        else left.push(`시작 파일 이름이 길어서 넣지 못했어요. ${x.entry} 파일의 이름을 줄여 주세요.`);
      }
      else left.push(`시작 파일이 ${x.startup.value} 로 되어 있어요. ${x.entry} 파일 이름을 바꿔 주세요.`);
    }
    if (x.lang === "node" && x.current === "node" && x.env.length && !x.loadsEnv && x.nodeArgs && !/--env-file/.test(x.nodeArgs.value)) {
      await pteroClient.setVariable(s.pteroIdentifier, "NODE_ARGS", `${x.nodeArgs.value} --env-file=.env`.trim());
      done.push("봇이 환경변수를 읽게 했어요.");
    }
  }
  const empty = x.env.filter((e) => !e.optional && !e.set).map((e) => e.name);
  if (empty.length) left.push(`${empty.join(", ")} 값을 넣어 주세요.`);
  await logActivity({ serverId: s.id, userId: actorId, action: "bot.auto_setup", meta: { lang: x.lang, done: done.length } });
  return { done, left };
}
/** 올린 zip 을 푼다. 폴더 하나에 다 들어 있으면 (GitHub 에서 받은 zip) 맨 위로 꺼낸다 */
export async function unpackBot(s: ServerRow, file: string) {
  if (!/^[^/\\]+\.(zip|tar\.gz|tgz)$/i.test(file)) throw new Error("zip 파일만 풀 수 있어요.");
  const before = new Set((await ops.files.list(s, "/")).map((f) => f.name));
  await ops.files.decompress(s, "/", file);
  await ops.files.remove(s, "/", [file]).catch(() => undefined);
  const added = (await ops.files.list(s, "/")).filter((f) => !before.has(f.name) && f.name !== "__MACOSX");
  const only = added.length === 1 && !added[0]!.is_file ? added[0]!.name : null;
  if (!only || /^(src|lib|bot|commands|cogs)$/i.test(only)) return;
  for (const f of await ops.files.list(s, `/${only}`)) if (!before.has(f.name)) await ops.files.rename(s, "/", `${only}/${f.name}`, f.name);
  if (!(await ops.files.list(s, `/${only}`)).length) await ops.files.remove(s, "/", [only]);
}
/** import 문법을 쓰는 .js 면 package.json 에 type: module 이 있어야 켜진다 */
async function usesEsm(s: ServerRow, entry: string | null): Promise<{ type?: "module" }> {
  if (!entry?.endsWith(".js")) return {};
  const src = noComment(await ops.files.read(s, `/${entry}`).catch(() => ""), "node");
  return /^[ \t]*import\s[^(]/m.test(src) && !/\brequire\s*\(/.test(src) ? { type: "module" } : {};
}

/** 서버 언어 바꾸기: 파일은 그대로 두고 실행 환경만 바꾼다 */
export async function switchLang(s: ServerRow, lang: Lang, actorId: string) {
  if (s.backend !== "PTERODACTYL" || !s.pteroServerId) throw new Error("이 서버에서는 언어를 바꿀 수 없어요.");
  const egg = await db.query.eggs.findFirst({ where: and(eq(t.eggs.category, s.category), eq(t.eggs.variant, VARIANT[lang]), eq(t.eggs.enabled, true)) });
  if (!egg?.pteroEggId) throw new Error(`${LANG_NAME[lang]} 는 아직 준비되지 않았어요.`);
  const p = await ptero.getEgg(egg.pteroNestId, egg.pteroEggId), cur = await ptero.getServer(s.pteroServerId);
  const environment: Record<string, string> = {};
  for (const v of p.relationships?.variables?.data ?? []) environment[v.attributes.env_variable] = v.attributes.default_value ?? "";
  Object.assign(environment, egg.environment ?? {});
  for (const k of Object.keys(environment)) if (!ENTRY_VAR.test(k) && cur.container.environment[k] !== undefined) environment[k] = String(cur.container.environment[k] ?? "");
  await ptero.updateStartup(s.pteroServerId, { startup: egg.startup || p.startup, environment, egg: egg.pteroEggId, image: egg.dockerImage || p.docker_image || Object.values(p.docker_images)[0]!, skip_scripts: true });
  await db.update(t.servers).set({ eggId: egg.id }).where(eq(t.servers.id, s.id));
  await logActivity({ serverId: s.id, userId: actorId, action: "bot.language_changed", meta: { lang } });
}
