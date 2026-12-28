// 마인크래프트 전용: Modrinth 플러그인, PaperMC jar, 로더 감지, 플레이어 관리
import { ops, type ServerRow } from "./serverOps";
import { db, t, eq } from "@aude/db";

const MODRINTH = "https://api.modrinth.com/v2";
const UA = { "User-Agent": "aude-host/1.0 (https://audest.kr)" };

export type ModrinthHit = { project_id: string; slug: string; title: string; description: string; downloads: number; icon_url: string | null; categories: string[]; versions: string[]; project_type: string };
export type ModrinthVersion = { id: string; name: string; version_number: string; game_versions: string[]; loaders: string[]; date_published: string; version_type?: "release" | "beta" | "alpha"; files: { url: string; filename: string; primary: boolean; size: number }[] };

/** 정식 버전을 먼저, 없으면 가장 최신 */
export const stable = (vs: ModrinthVersion[]) => vs.find((v) => v.version_type === "release") ?? vs[0];

export const modrinth = {
  async search(query: string, opts: { loader?: string; gameVersion?: string; type?: "plugin" | "mod" | "datapack" | "modpack"; offset?: number } = {}) {
    const facets: string[][] = [];
    if (opts.type === "plugin") facets.push(["project_type:plugin"]);
    else if (opts.type === "datapack") facets.push(["project_type:datapack"]);
    else if (opts.type === "mod") facets.push(["project_type:mod"]);
    else if (opts.type === "modpack") facets.push(["project_type:modpack"]);
    if (opts.loader) facets.push([`categories:${opts.loader.toLowerCase()}`]);
    if (opts.gameVersion) facets.push([`versions:${opts.gameVersion}`]);
    const url = `${MODRINTH}/search?query=${encodeURIComponent(query)}&limit=20&offset=${opts.offset ?? 0}&facets=${encodeURIComponent(JSON.stringify(facets))}`;
    const res = await fetch(url, { headers: UA });
    if (!res.ok) throw new Error(`Modrinth 검색 실패 ${res.status}`);
    return (await res.json()) as { hits: ModrinthHit[]; total_hits: number };
  },
  async versions(projectId: string, loader?: string, gameVersion?: string): Promise<ModrinthVersion[]> {
    const p = new URLSearchParams();
    if (loader) p.set("loaders", JSON.stringify([loader.toLowerCase()]));
    if (gameVersion) p.set("game_versions", JSON.stringify([gameVersion]));
    const res = await fetch(`${MODRINTH}/project/${encodeURIComponent(projectId)}/version?${p}`, { headers: UA });
    if (!res.ok) throw new Error(`Modrinth 버전 조회 실패 ${res.status}`);
    return (await res.json()) as ModrinthVersion[];
  },
  /** 여러 프로젝트의 아이콘 한꺼번에 (slug → 그림 주소) */
  async icons(slugs: string[]): Promise<Record<string, string | null>> {
    const res = await fetch(`${MODRINTH}/projects?ids=${encodeURIComponent(JSON.stringify(slugs))}`, { headers: UA, signal: AbortSignal.timeout(6000) });
    if (!res.ok) return {};
    return Object.fromEntries(((await res.json()) as { slug: string; icon_url: string | null }[]).map((x) => [x.slug, x.icon_url]));
  },
  async version(versionId: string): Promise<ModrinthVersion> {
    const res = await fetch(`${MODRINTH}/version/${encodeURIComponent(versionId)}`, { headers: UA });
    if (!res.ok) throw new Error(`Modrinth 버전 조회 실패 ${res.status}`);
    return (await res.json()) as ModrinthVersion;
  },
};

/** 플러그인/모드 설치: 서버가 Modrinth CDN 에서 직접 받도록 pull */
export async function installModrinthVersion(server: ServerRow, versionId: string) {
  const v = await modrinth.version(versionId);
  const file = v.files.find((f) => f.primary) ?? v.files[0];
  if (!file) throw new Error("다운로드할 파일이 없어요.");
  if (!/^https:\/\/cdn\.modrinth\.com\//.test(file.url)) throw new Error("허용되지 않은 다운로드 주소예요.");
  const loader = server.mcLoader ?? (await detectLoader(server));
  const dir = ["fabric", "forge", "neoforge", "quilt"].includes(loader) ? "/mods" : "/plugins";
  await ops.files.pull(server, file.url, dir, file.filename);
  return { filename: file.filename, dir };
}

// ── PaperMC (fill API v3) ──
const PAPER = "https://fill.papermc.io/v3";

export const paper = {
  async versions(project: "paper" | "folia" | "velocity" = "paper"): Promise<string[]> {
    const res = await fetch(`${PAPER}/projects/${project}`, { headers: UA });
    if (!res.ok) throw new Error(`PaperMC 조회 실패 ${res.status}`);
    const data = (await res.json()) as { versions: Record<string, string[]> };
    return Object.values(data.versions).flat();
  },
  async latestBuild(version: string, project: "paper" | "folia" | "velocity" = "paper") {
    const res = await fetch(`${PAPER}/projects/${project}/versions/${encodeURIComponent(version)}/builds/latest`, { headers: UA });
    if (!res.ok) throw new Error(`PaperMC 빌드 조회 실패 ${res.status}`);
    const b = (await res.json()) as { id: number; channel: string; downloads: Record<string, { name: string; url: string; checksums: { sha256: string } }> };
    const dl = b.downloads["server:default"];
    if (!dl) throw new Error("다운로드 정보 없음");
    return { build: b.id, channel: b.channel, url: dl.url, name: dl.name, sha256: dl.checksums.sha256 };
  },
};

/** 서버 jar 교체: Paper 최신 빌드를 server.jar 로 내려받음 */
export async function installPaperJar(server: ServerRow, version: string, jarName = "server.jar") {
  const b = await paper.latestBuild(version);
  await ops.files.pull(server, b.url, "/", jarName);
  return b;
}

/** 파일 구조로 로더 추정 */
export async function detectLoader(server: ServerRow): Promise<string> {
  const files = await ops.files.list(server, "/").catch(() => []);
  const names = new Set(files.map((f) => f.name.toLowerCase()));
  const jars = files.filter((f) => f.is_file && f.name.endsWith(".jar")).map((f) => f.name.toLowerCase());
  let loader = "vanilla";
  if (names.has(".fabric") || jars.some((j) => j.includes("fabric"))) loader = "fabric";
  else if (names.has("libraries") && (await hasPath(server, "/libraries/net/neoforged"))) loader = "neoforge";
  else if (names.has("libraries") && (await hasPath(server, "/libraries/net/minecraftforge"))) loader = "forge";
  else if (jars.some((j) => j.includes("purpur")) || names.has("purpur.yml")) loader = "purpur";
  else if (jars.some((j) => j.includes("folia"))) loader = "folia";
  else if (names.has("paper.yml") || names.has("config") && (await hasPath(server, "/config/paper-global.yml")) || jars.some((j) => j.includes("paper"))) loader = "paper";
  else if (names.has("spigot.yml")) loader = "spigot";
  else if (names.has("bukkit.yml")) loader = "bukkit";
  else if (names.has("velocity.toml")) loader = "velocity";
  else if (names.has("config.yml") && jars.some((j) => j.includes("bungee") || j.includes("waterfall"))) loader = "bungeecord";
  // 파일을 못 읽었거나(처음 켜기 전 · 패널 연결 안 됨) 아무 표시가 없으면: 만들 때 고른 서버 종류를 믿는다
  if (loader === "vanilla" && server.eggId) {
    const egg = await db.query.eggs.findFirst({ where: eq(t.eggs.id, server.eggId) }).catch(() => null);
    const v = egg?.variant?.toLowerCase() ?? "";
    if (["paper", "purpur", "spigot", "folia", "fabric", "forge", "neoforge", "quilt"].includes(v)) loader = v;
  }
  return loader;
}

async function hasPath(server: ServerRow, path: string) {
  const parent = path.substring(0, path.lastIndexOf("/")) || "/";
  const name = path.substring(path.lastIndexOf("/") + 1);
  const list = await ops.files.list(server, parent).catch(() => []);
  return list.some((f) => f.name === name);
}

// ── 플레이어 ──
export async function onlinePlayers(server: ServerRow): Promise<{ count: number; max: number; players: string[] }> {
  const lines = await ops.commandWithOutput(server, "list", 1500);
  const text = lines.join("\n");
  const m = text.match(/There are (\d+) of a max(?: of)? (\d+) players online:?\s*(.*)/i);
  if (!m) return { count: 0, max: 0, players: [] };
  const players = (m[3] ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  return { count: Number(m[1]), max: Number(m[2]), players };
}

async function readJsonFile<T>(server: ServerRow, file: string): Promise<T[]> {
  try {
    return JSON.parse(await ops.files.read(server, file)) as T[];
  } catch {
    return [];
  }
}

export async function playerLists(server: ServerRow) {
  const [whitelist, banned, ops_, bannedIps] = await Promise.all([
    readJsonFile<{ uuid: string; name: string }>(server, "/whitelist.json"),
    readJsonFile<{ uuid: string; name: string; reason: string; created: string }>(server, "/banned-players.json"),
    readJsonFile<{ uuid: string; name: string; level: number }>(server, "/ops.json"),
    readJsonFile<{ ip: string; reason: string; created: string }>(server, "/banned-ips.json"),
  ]);
  return { whitelist, banned, ops: ops_, bannedIps };
}

const SAFE_NAME = /^[A-Za-z0-9_]{1,16}$/;
export function assertPlayerName(name: string) {
  if (!SAFE_NAME.test(name)) throw new Error("올바르지 않은 플레이어 이름이에요.");
}
/** IPv4 · IPv6 주소만 (마인크래프트 ban-ip 는 대역(/24)을 받지 않는다) */
const SAFE_IP = /^(\d{1,3}(\.\d{1,3}){3}|[0-9a-fA-F:]{2,39})$/;
export function assertIp(ip: string) {
  if (!SAFE_IP.test(ip)) throw new Error("올바른 IP 주소를 넣어 주세요. 예: 1.2.3.4");
}
function cleanReason(r?: string) {
  return (r ?? "").replace(/[\r\n]/g, " ").slice(0, 100);
}

export const playerActions = {
  kick: (s: ServerRow, name: string, reason?: string) => (assertPlayerName(name), ops.command(s, `kick ${name} ${cleanReason(reason)}`.trim())),
  ban: (s: ServerRow, name: string, reason?: string) => (assertPlayerName(name), ops.command(s, `ban ${name} ${cleanReason(reason)}`.trim())),
  pardon: (s: ServerRow, name: string) => (assertPlayerName(name), ops.command(s, `pardon ${name}`)),
  // IP 밴: 마인크래프트 기본 기능 (banned-ips.json)
  banIp: (s: ServerRow, ip: string, reason?: string) => (assertIp(ip), ops.command(s, `ban-ip ${ip} ${cleanReason(reason)}`.trim())),
  pardonIp: (s: ServerRow, ip: string) => (assertIp(ip), ops.command(s, `pardon-ip ${ip}`)),
  whitelistAdd: (s: ServerRow, name: string) => (assertPlayerName(name), ops.command(s, `whitelist add ${name}`)),
  whitelistRemove: (s: ServerRow, name: string) => (assertPlayerName(name), ops.command(s, `whitelist remove ${name}`)),
  whitelistToggle: (s: ServerRow, on: boolean) => ops.command(s, `whitelist ${on ? "on" : "off"}`),
  op: (s: ServerRow, name: string) => (assertPlayerName(name), ops.command(s, `op ${name}`)),
  deop: (s: ServerRow, name: string) => (assertPlayerName(name), ops.command(s, `deop ${name}`)),
};

// ── 데이터팩 생성 도우미 ──
// pack_format 은 MC 버전별로 다르므로 사용자가 고른 값을 사용한다.
export async function createDatapack(server: ServerRow, input: { world: string; name: string; description: string; packFormat: number; functions: Record<string, string>; loadFunction?: string; tickFunction?: string }) {
  const ns = input.name.toLowerCase().replace(/[^a-z0-9_]/g, "_");
  if (!/^[A-Za-z0-9_\-]+$/.test(input.world)) throw new Error("월드 이름이 올바르지 않아요.");
  const root = `/${input.world}/datapacks/${ns}`;
  await ops.files.mkdir(server, `/${input.world}`, "datapacks").catch(() => undefined);
  await ops.files.mkdir(server, `/${input.world}/datapacks`, ns).catch(() => undefined);
  await ops.files.write(server, `${root}/pack.mcmeta`, JSON.stringify({ pack: { pack_format: input.packFormat, description: input.description } }, null, 2));
  // 1.21 부터 폴더명이 function(단수), 이전은 functions
  const fnDir = input.packFormat >= 45 ? "function" : "functions";
  for (const [fname, body] of Object.entries(input.functions)) {
    const safe = fname.toLowerCase().replace(/[^a-z0-9_/]/g, "_");
    await ops.files.write(server, `${root}/data/${ns}/${fnDir}/${safe}.mcfunction`, body);
  }
  const tagsDir = input.packFormat >= 45 ? "function" : "functions";
  if (input.loadFunction) await ops.files.write(server, `${root}/data/minecraft/tags/${tagsDir}/load.json`, JSON.stringify({ values: [`${ns}:${input.loadFunction}`] }));
  if (input.tickFunction) await ops.files.write(server, `${root}/data/minecraft/tags/${tagsDir}/tick.json`, JSON.stringify({ values: [`${ns}:${input.tickFunction}`] }));
  return { path: root };
}

// ── Modrinth 모드팩(.mrpack) 자동 설치 ──
import { unzipSync, strFromU8 } from "fflate";
import { pteroClient } from "./pterodactyl";

type MrIndex = {
  formatVersion: number; game: string; versionId: string; name: string;
  files: { path: string; hashes: Record<string, string>; env?: { client: string; server: string }; downloads: string[]; fileSize: number }[];
  dependencies: Record<string, string>;
};

const ALLOWED_HOSTS = ["cdn.modrinth.com", "github.com", "raw.githubusercontent.com", "gitlab.com"];

export async function installModpack(server: ServerRow, versionId: string, log: (m: string) => void = () => undefined) {
  const v = await modrinth.version(versionId);
  const file = v.files.find((f) => f.primary && f.filename.endsWith(".mrpack")) ?? v.files.find((f) => f.filename.endsWith(".mrpack"));
  if (!file) throw new Error("모드팩(.mrpack) 파일이 아니에요.");
  log("모드팩 인덱스 읽기");
  const buf = new Uint8Array(await (await fetch(file.url, { headers: UA })).arrayBuffer());
  const zip = unzipSync(buf, { filter: (f) => f.name === "modrinth.index.json" });
  const idxRaw = zip["modrinth.index.json"];
  if (!idxRaw) throw new Error("modrinth.index.json 이 없어요.");
  const idx = JSON.parse(strFromU8(idxRaw)) as MrIndex;
  const mc = idx.dependencies.minecraft;
  const loader = idx.dependencies["fabric-loader"] ? "fabric" : idx.dependencies["quilt-loader"] ? "quilt" : idx.dependencies.neoforge ? "neoforge" : idx.dependencies.forge ? "forge" : "vanilla";
  const loaderVersion = idx.dependencies["fabric-loader"] ?? idx.dependencies["quilt-loader"] ?? idx.dependencies.neoforge ?? idx.dependencies.forge;

  log(`서버 정지 (${idx.name} / MC ${mc} / ${loader} ${loaderVersion ?? ""})`);
  await ops.power(server, "kill").catch(() => undefined);

  const serverFiles = idx.files.filter((f) => f.env?.server !== "unsupported");
  log(`${serverFiles.length}개 파일 다운로드`);
  for (const f of serverFiles) {
    if (f.path.includes("..") || f.path.startsWith("/")) continue;
    const url = f.downloads.find((u) => { try { return ALLOWED_HOSTS.includes(new URL(u).hostname); } catch { return false; } });
    if (!url) continue;
    const dir = "/" + f.path.split("/").slice(0, -1).join("/");
    const name = f.path.split("/").pop()!;
    if (dir !== "/") await ensureDir(server, dir);
    await ops.files.pull(server, url, dir, name);
  }

  log("overrides 적용");
  await ops.files.pull(server, file.url, "/", "aude-modpack.zip");
  await waitFor(server, "/", "aude-modpack.zip");
  await ops.files.decompress(server, "/", "aude-modpack.zip");
  for (const ov of ["overrides", "server-overrides"]) {
    const items = await ops.files.list(server, `/${ov}`).catch(() => []);
    for (const it of items) {
      await ops.files.remove(server, "/", [it.name]).catch(() => undefined);
      await ops.files.rename(server, "/", `${ov}/${it.name}`, it.name);
    }
  }
  await ops.files.remove(server, "/", ["aude-modpack.zip", "overrides", "server-overrides", "client-overrides", "modrinth.index.json"]).catch(() => undefined);

  if (loader === "fabric" && loaderVersion) {
    log("Fabric 서버 런처 설치");
    const inst = (await (await fetch("https://meta.fabricmc.net/v2/versions/installer", { headers: UA })).json()) as { version: string; stable: boolean }[];
    const iv = inst.find((i) => i.stable)?.version;
    if (!iv) throw new Error("Fabric 설치기 버전을 찾지 못했어요.");
    await ops.files.pull(server, `https://meta.fabricmc.net/v2/versions/loader/${mc}/${loaderVersion}/${iv}/server/jar`, "/", "server.jar");
  } else if ((loader === "forge" || loader === "neoforge") && server.backend === "PTERODACTYL") {
    // Forge/NeoForge 는 설치기를 실행해야 하므로 해당 에그의 버전 변수를 설정하고 재설치로 처리한다.
    const vars = (await pteroClient.startup(server.pteroIdentifier!)).variables.map((x) => x.env_variable);
    const set = async (k: string, val: string) => { if (vars.includes(k)) await pteroClient.setVariable(server.pteroIdentifier!, k, val); };
    await set("MC_VERSION", mc!);
    await set("MINECRAFT_VERSION", mc!);
    if (loader === "forge") await set("FORGE_VERSION", `${mc}-${loaderVersion}`);
    else await set("NEOFORGE_VERSION", loaderVersion!);
    log(`${loader} 에그 변수 설정 완료. 서버 템플릿이 ${loader} 에그여야 합니다.`);
  }
  log("설치 완료");
  return { name: idx.name, minecraft: mc, loader, loaderVersion };
}

async function ensureDir(server: ServerRow, dir: string) {
  const parts = dir.split("/").filter(Boolean);
  let cur = "/";
  for (const p of parts) {
    const list = await ops.files.list(server, cur).catch(() => []);
    if (!list.some((f) => f.name === p && !f.is_file)) await ops.files.mkdir(server, cur, p);
    cur = cur === "/" ? `/${p}` : `${cur}/${p}`;
  }
}

async function waitFor(server: ServerRow, dir: string, name: string) {
  for (let i = 0; i < 90; i++) {
    const list = await ops.files.list(server, dir).catch(() => []);
    if (list.some((f) => f.name === name && f.size > 0)) return;
    await new Promise((r) => setTimeout(r, 2000));
  }
  throw new Error("다운로드 시간 초과");
}

// ───────── Bedrock 접속 (Geyser + Floodgate) ─────────
const GEYSER_DL = (p: "geyser" | "floodgate") => `https://download.geysermc.org/v2/projects/${p}/versions/latest/builds/latest/downloads/spigot`;
const GEYSER_CONFIG = "/plugins/Geyser-Spigot/config.yml";
/** 플러그인을 쓰는 자바 서버 종류: 여기에만 Bedrock 을 기본으로 붙인다 */
export const BEDROCK_VARIANTS = ["paper", "purpur", "spigot", "folia"];

/**
 * Geyser 설정을 Bedrock 이 자바와 같은 포트로 들어오고 Floodgate 로 로그인하게 바꾼다.
 * Geyser 가 처음 켜질 때 만든 파일을 고치므로 버전이 바뀌어도 키 이름만 맞으면 된다.
 */
export function patchGeyserConfig(text: string): string {
  return text
    .replace(/^(\s*clone-remote-port:\s*)false\b/m, "$1true")
    .replace(/^(\s*auth-type:\s*)\S+/m, "$1floodgate");
}

/**
 * 한 단계씩 진행한다 (worker 가 1분마다 부름). 돌려주는 값이 새 상태.
 * PENDING: 설치가 끝나면 Geyser · Floodgate 를 plugins 에 받는다 → INSTALLED
 * INSTALLED: 서버를 한 번 켜서 Geyser 설정 파일이 생기면 고치고, 켜져 있으면 다시 켠다 → ON
 */
export async function bedrockStep(server: ServerRow): Promise<string> {
  if (server.backend !== "PTERODACTYL" || !server.pteroIdentifier) return "FAILED";
  const { pteroClient } = await import("./pterodactyl");
  if (server.bedrock === "PENDING") {
    const d = (await pteroClient.details(server.pteroIdentifier)) as { is_installing?: boolean; status?: string | null };
    if (d.is_installing || d.status === "installing") return "PENDING";
    await ops.files.pull(server, GEYSER_DL("geyser"), "/plugins", "Geyser-Spigot.jar");
    await ops.files.pull(server, GEYSER_DL("floodgate"), "/plugins", "floodgate-spigot.jar");
    return "INSTALLED";
  }
  if (server.bedrock === "INSTALLED") {
    const text = await ops.files.read(server, GEYSER_CONFIG).catch(() => null);
    if (text === null) return "INSTALLED"; // 아직 한 번도 안 켰음
    const next = patchGeyserConfig(text);
    if (next !== text) await ops.files.write(server, GEYSER_CONFIG, next);
    const state = await ops.resources(server).then((r) => r.state).catch(() => "offline");
    if (state === "running") await ops.power(server, "restart").catch(() => undefined);
    return "ON";
  }
  return server.bedrock ?? "FAILED";
}
