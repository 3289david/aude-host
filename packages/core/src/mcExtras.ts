// 마크 부가 기능: 게임 규칙 스위치 · 한국어 패치 · MOTD · AI 서버 아이콘 · 실시간 지도 · 화이트리스트 신청 · OP 동기화
import sharp from "sharp";
import { db, t, eq } from "@aude/db";
import type { ServerFeatures } from "@aude/db/schema";
import { ops, type ServerRow } from "./serverOps";
import { pteroClient } from "./pterodactyl";
import { modrinth, installModrinthVersion, detectLoader, stable } from "./minecraft";
import { uploadBinary } from "./pluginMaker";
import { generateImage } from "./llm";
import { randomToken } from "./security";
import { AUTO_ITEMS } from "./mcItems";
export { AUTO_ITEMS };

// ───────── 공통 ─────────
export async function features(serverId: string): Promise<ServerFeatures> {
  const s = await db.query.servers.findFirst({ where: eq(t.servers.id, serverId), columns: { features: true } });
  return s?.features ?? {};
}
export async function setFeatures(serverId: string, patch: Partial<ServerFeatures>) {
  const cur = await features(serverId);
  const next = { ...cur, ...patch };
  await db.update(t.servers).set({ features: next }).where(eq(t.servers.id, serverId));
  return next;
}
const isRunning = async (s: ServerRow) => (await ops.resources(s).catch(() => null))?.state === "running";

// ───────── 게임 규칙 스위치 ─────────
export type GameRule = { key: string; label: string; desc: string; group: string; type?: "int"; min?: number; max?: number };
export const GAMERULES: GameRule[] = [
  // 플레이어
  { group: "플레이어", key: "keepInventory", label: "죽어도 아이템 유지", desc: "죽어도 인벤토리가 그대로" },
  { group: "플레이어", key: "pvp", label: "PvP", desc: "플레이어끼리 공격 (server.properties)" },
  { group: "플레이어", key: "naturalRegeneration", label: "자연 회복", desc: "배부르면 체력이 차요" },
  { group: "플레이어", key: "doImmediateRespawn", label: "바로 부활", desc: "죽으면 화면 없이 바로 부활" },
  { group: "플레이어", key: "fallDamage", label: "낙하 피해", desc: "떨어지면 다쳐요" },
  { group: "플레이어", key: "playersSleepingPercentage", label: "잠자기 인원 %", desc: "이만큼 자면 아침이 와요 (0~100)", type: "int", min: 0, max: 100 },
  { group: "플레이어", key: "drowningDamage", label: "물속 피해", desc: "숨이 다하면 다쳐요" },
  { group: "플레이어", key: "fireDamage", label: "불 피해", desc: "불 · 용암에 다쳐요" },
  { group: "플레이어", key: "freezeDamage", label: "얼음 피해", desc: "가루눈에 빠지면 다쳐요" },
  { group: "플레이어", key: "spawnRadius", label: "처음 나오는 범위", desc: "스폰 주변 몇 칸 안에서 시작할지", type: "int", min: 0, max: 100 },
  { group: "플레이어", key: "disableElytraMovementCheck", label: "겉날개 속도 검사 끄기", desc: "빨리 날다 튕기는 걸 막아요" },
  { group: "플레이어", key: "spectatorsGenerateChunks", label: "관전자가 땅 만들기", desc: "끄면 관전 모드로 새 땅을 만들지 않아요" },
  // 월드
  { group: "월드", key: "doDaylightCycle", label: "낮밤 바뀜", desc: "끄면 시간이 멈춰요" },
  { group: "월드", key: "doWeatherCycle", label: "날씨 바뀜", desc: "끄면 날씨가 그대로" },
  { group: "월드", key: "doFireTick", label: "불 번짐", desc: "끄면 불이 퍼지지 않아요" },
  { group: "월드", key: "randomTickSpeed", label: "작물 자라는 속도", desc: "기본 3. 높을수록 빨리 자라요", type: "int", min: 0, max: 100 },
  { group: "월드", key: "doTileDrops", label: "블록 부수면 아이템", desc: "끄면 부순 블록이 떨어지지 않아요" },
  { group: "월드", key: "doEntityDrops", label: "수레 · 액자 아이템", desc: "부수면 아이템으로 떨어져요" },
  { group: "월드", key: "tntExplodes", label: "TNT 터짐", desc: "끄면 TNT 가 터지지 않아요" },
  { group: "월드", key: "doInsomnia", label: "팬텀", desc: "오래 안 자면 팬텀이 나와요" },
  { group: "월드", key: "waterSourceConversion", label: "무한 물", desc: "물 두 칸 사이에 새 물이 생겨요" },
  { group: "월드", key: "lavaSourceConversion", label: "무한 용암", desc: "용암 두 칸 사이에 새 용암이 생겨요" },
  { group: "월드", key: "snowAccumulationHeight", label: "눈 쌓이는 높이", desc: "눈이 몇 겹까지 쌓일지 (기본 1)", type: "int", min: 0, max: 8 },
  // 몹
  { group: "몹", key: "doMobSpawning", label: "몹 생성", desc: "끄면 몹이 자연적으로 안 생겨요" },
  { group: "몹", key: "mobGriefing", label: "몹이 블록 부수기", desc: "크리퍼 폭발 · 엔더맨 블록 줍기" },
  { group: "몹", key: "doMobLoot", label: "몹 아이템", desc: "몹을 잡으면 아이템이 떨어져요" },
  { group: "몹", key: "doPatrolSpawning", label: "약탈자 순찰대", desc: "약탈자 무리가 돌아다녀요" },
  { group: "몹", key: "doTraderSpawning", label: "떠돌이 상인", desc: "떠돌이 상인이 찾아와요" },
  { group: "몹", key: "doWardenSpawning", label: "워든", desc: "고대 도시에서 워든이 나와요" },
  { group: "몹", key: "forgiveDeadPlayers", label: "사망 시 적대 해제", desc: "대상이 죽으면 중립 몹이 공격을 멈춰요" },
  { group: "몹", key: "universalAnger", label: "적대 대상 확대", desc: "공격받은 중립 몹이 근처 플레이어를 모두 공격해요" },
  { group: "몹", key: "maxEntityCramming", label: "몹 밀집 한도", desc: "한 칸에 이 수를 넘으면 피해를 받아요 (기본 24)", type: "int", min: 1, max: 100 },
  // 채팅
  { group: "채팅", key: "announceAdvancements", label: "발전 과제 알림", desc: "채팅에 발전 과제 달성 표시" },
  { group: "채팅", key: "showDeathMessages", label: "죽음 메시지", desc: "채팅에 죽은 이유 표시" },
  { group: "채팅", key: "reducedDebugInfo", label: "좌표 숨기기", desc: "F3 화면에서 좌표를 가려요" },
  { group: "채팅", key: "sendCommandFeedback", label: "명령 결과 보이기", desc: "명령어를 쓰면 채팅에 결과가 나와요" },
  { group: "채팅", key: "commandBlockOutput", label: "명령 블록 알림", desc: "명령 블록이 쓴 명령을 관리자에게 알려요" },
  { group: "채팅", key: "logAdminCommands", label: "관리자 명령 기록", desc: "OP 가 쓴 명령을 기록해요" },
];

/**
 * 1.21.11 부터 규칙 이름이 바뀌었다 (keepInventory → keep_inventory). 대부분은 소문자와 _ 로만 바뀌고, 아래는 이름까지 다르다.
 * invert: 뜻이 반대로 바뀐 것 / radius: 켜고 끄기가 거리로 바뀐 것 (0 = 끔)
 */
const NEW_RULES: Record<string, { name: string; invert?: boolean; radius?: boolean }> = {
  naturalRegeneration: { name: "natural_health_regeneration" }, doImmediateRespawn: { name: "immediate_respawn" },
  spawnRadius: { name: "respawn_radius" }, disableElytraMovementCheck: { name: "elytra_movement_check", invert: true },
  doDaylightCycle: { name: "advance_time" }, doWeatherCycle: { name: "advance_weather" }, doFireTick: { name: "fire_spread_radius_around_player", radius: true },
  doTileDrops: { name: "block_drops" }, doEntityDrops: { name: "entity_drops" }, doInsomnia: { name: "spawn_phantoms" }, snowAccumulationHeight: { name: "max_snow_accumulation_height" },
  doMobSpawning: { name: "spawn_mobs" }, doMobLoot: { name: "mob_drops" }, doPatrolSpawning: { name: "spawn_patrols" }, doTraderSpawning: { name: "spawn_wandering_traders" }, doWardenSpawning: { name: "spawn_wardens" },
  announceAdvancements: { name: "show_advancement_messages" },
};
export const newRule = (key: string): { name: string; invert?: boolean; radius?: boolean } => NEW_RULES[key] ?? { name: key.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`) };

/** "Gamerule keepInventory is currently set to: false" → ["keepInventory", false]. 새 버전은 이름 앞에 minecraft: 가 붙을 수 있다 */
export function parseRule(line: string): [string, boolean | number] | null {
  const m = /Gamerule (?:minecraft:)?(\w+) is currently set to: (true|false|-?\d+)/i.exec(line);
  return m ? [m[1]!, /^-?\d+$/.test(m[2]!) ? Number(m[2]) : m[2]!.toLowerCase() === "true"] : null;
}
/** 이 서버가 새 이름을 쓰는지: 새 이름으로 물어봐서 답이 오면 새 버전 */
const usesNewRules = async (s: ServerRow) => (await ops.commandsWithOutput(s, ["gamerule keep_inventory"], 1200)).some((l) => parseRule(l)?.[0] === "keep_inventory");

/** 지금 값 읽기: 켜져 있는 서버에 gamerule 명령을 한꺼번에 보내 답을 모은다. 이 버전에 없는 규칙은 null */
export async function readGamerules(s: ServerRow): Promise<Record<string, boolean | number | null>> {
  const out: Record<string, boolean | number | null> = Object.fromEntries(GAMERULES.map((g) => [g.key, null]));
  if (!(await isRunning(s))) return out;
  const fresh = await usesNewRules(s);
  const byName = new Map(GAMERULES.map((g) => [fresh ? newRule(g.key).name : g.key, g.key]));
  const lines = await ops.commandsWithOutput(s, [...byName.keys()].map((n) => `gamerule ${n}`), 2500);
  for (const l of lines) {
    const r = parseRule(l), key = r && byName.get(r[0]);
    if (!r || !key) continue;
    const n = newRule(key);
    out[key] = fresh && n.radius ? r[1] !== 0 : fresh && n.invert ? !r[1] : r[1];
  }
  // PvP 는 예전 버전에선 규칙이 아니라 server.properties 에 있다
  if (out.pvp === null) {
    const props = await ops.files.read(s, "/server.properties").catch(() => "");
    const pvp = /^pvp=(true|false)/m.exec(props);
    out.pvp = pvp ? pvp[1] === "true" : null;
  }
  return out;
}

export async function setGamerule(s: ServerRow, key: string, on: boolean | number) {
  const g = GAMERULES.find((x) => x.key === key);
  if (!g) throw new Error("없는 규칙이에요.");
  if (g.type === "int" ? typeof on !== "number" || !Number.isInteger(on) || on < (g.min ?? 0) || on > (g.max ?? 1000) : typeof on !== "boolean") throw new Error(g.type === "int" ? `${g.min ?? 0}~${g.max ?? 1000} 사이 숫자로 넣어 주세요.` : "켜기나 끄기로 골라 주세요.");
  const running = await isRunning(s);
  if (key === "pvp" && (!running || !(await ops.commandsWithOutput(s, ["gamerule pvp"], 1200)).some((l) => parseRule(l)?.[0] === "pvp"))) {
    await setProperty(s, "pvp", String(on));
    return { restart: true };
  }
  if (!running) throw new Error("서버를 켠 뒤에 바꿀 수 있어요.");
  if (await usesNewRules(s)) {
    const n = newRule(key);
    await ops.command(s, `gamerule ${n.name} ${n.radius ? (on ? 128 : 0) : n.invert ? !on : on}`);
  } else await ops.command(s, `gamerule ${key} ${on}`);
  return { restart: false };
}

// ───────── server.properties ─────────
/** server.properties 는 Latin-1 이라 한글 · § 는 \uXXXX 로 적는다 */
const escapeProp = (v: string) => v.replace(/[^\x20-\x7e]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`).replace(/\\(?!u[0-9a-f]{4})/gi, "\\\\");
const unescapeProp = (v: string) => v.replace(/\\u([0-9a-fA-F]{4})/g, (_, h: string) => String.fromCharCode(parseInt(h, 16))).replace(/\\\\/g, "\\");

export async function getProperty(s: ServerRow, key: string): Promise<string | null> {
  const text = await ops.files.read(s, "/server.properties").catch(() => "");
  const m = new RegExp(`^${key}=(.*)$`, "m").exec(text);
  return m ? unescapeProp(m[1]!) : null;
}
export async function setProperty(s: ServerRow, key: string, value: string) {
  const text = await ops.files.read(s, "/server.properties").catch(() => "");
  const line = `${key}=${escapeProp(value)}`;
  const re = new RegExp(`^${key}=.*$`, "m");
  await ops.files.write(s, "/server.properties", re.test(text) ? text.replace(re, line) : `${text.replace(/\n?$/, "\n")}${line}\n`);
}

// ───────── MOTD ─────────
/** 두 줄까지. 색은 &a 처럼 쓰면 § 로 바꾼다 */
export async function getMotd(s: ServerRow) {
  return ((await getProperty(s, "motd")) ?? "A Minecraft Server").replace(/§/g, "&");
}
export async function setMotd(s: ServerRow, motd: string) {
  const lines = motd.replace(/\r/g, "").split("\n").slice(0, 2);
  if (lines.join("").length > 120) throw new Error("MOTD 가 너무 길어요.");
  const v = lines.join("\n").replace(/&([0-9a-fk-or])/gi, "§$1");
  await setProperty(s, "motd", v);
}

// ───────── 전면 한국어 패치 ─────────
/** 서버가 보내는 안내 문구를 한국어로 (플레이어 게임 화면 언어는 각자 설정) */
const KO_SPIGOT: Record<string, string> = {
  whitelist: "화이트리스트에 없어요. 서버 관리자에게 등록을 부탁하세요.",
  "unknown-command": "없는 명령어예요. /help 로 확인해 보세요.",
  "server-full": "서버가 꽉 찼어요. 잠시 뒤 다시 들어와 주세요.",
  "outdated-client": "게임 버전이 낮아요. {0} 버전으로 접속해 주세요.",
  "outdated-server": "서버 버전이 낮아요. {0} 버전으로 접속해 주세요.",
  restart: "서버를 다시 켜고 있어요. 잠시 뒤 들어와 주세요.",
};
const KO_PAPER: Record<string, string> = {
  "no-permission": "<red>이 명령어를 쓸 권한이 없어요.",
  "authentication-servers-down": "<red>마인크래프트 인증 서버가 잠시 멈췄어요. 잠시 뒤 다시 접속해 주세요.",
  "connection-throttle": "너무 빨리 다시 접속했어요. 잠시 기다려 주세요.",
  "flying-player": "비행이 허용되지 않은 서버예요.",
  "flying-vehicle": "탈것 비행이 허용되지 않은 서버예요.",
};
/** yaml 의 `  key: 값` 한 줄 바꾸기 (들여쓰기 유지, 없으면 그대로) */
function setYamlLine(text: string, key: string, value: string) {
  const re = new RegExp(`^(\\s*)${key.replace(/[-]/g, "\\-")}:.*$`, "m");
  return re.test(text) ? text.replace(re, `$1${key}: ${JSON.stringify(value)}`) : text;
}

export async function koreanPatch(s: ServerRow): Promise<string[]> {
  const done: string[] = [];
  const spigot = await ops.files.read(s, "/spigot.yml").catch(() => null);
  if (spigot) {
    let x = spigot;
    for (const [k, v] of Object.entries(KO_SPIGOT)) x = setYamlLine(x, k, v);
    if (x !== spigot) { await ops.files.write(s, "/spigot.yml", x); done.push("기본 안내 문구 (spigot.yml)"); }
  }
  for (const f of ["/config/paper-global.yml", "/paper.yml"]) {
    const paper = await ops.files.read(s, f).catch(() => null);
    if (!paper) continue;
    let x = paper;
    for (const [k, v] of Object.entries(KO_PAPER)) x = setYamlLine(x, k, v);
    if (x !== paper) { await ops.files.write(s, f, x); done.push(`Paper 안내 문구 (${f.slice(1)})`); }
  }
  // EssentialsX 를 쓰면 언어를 한국어로
  const ess = await ops.files.read(s, "/plugins/Essentials/config.yml").catch(() => null);
  if (ess) {
    const x = /^locale:.*$/m.test(ess) ? ess.replace(/^locale:.*$/m, "locale: ko") : `${ess}\nlocale: ko\n`;
    if (x !== ess) { await ops.files.write(s, "/plugins/Essentials/config.yml", x); done.push("EssentialsX 언어"); }
  }
  // Geyser(Bedrock) 기본 언어
  const geyser = await ops.files.read(s, "/plugins/Geyser-Spigot/config.yml").catch(() => null);
  if (geyser && /^\s*default-locale:/m.test(geyser)) {
    await ops.files.write(s, "/plugins/Geyser-Spigot/config.yml", geyser.replace(/^(\s*default-locale:\s*).*$/m, "$1ko_kr"));
    done.push("Bedrock 기본 언어");
  }
  if (!done.length) throw new Error("바꿀 설정 파일이 아직 없어요. 서버를 한 번 켠 뒤 다시 해 주세요.");
  await setFeatures(s.id, { korean: new Date().toISOString() });
  return done;
}

// ───────── AI 서버 아이콘 ─────────
/** 설명으로 복셀 스타일 아이콘을 만들어 64×64 server-icon.png 로 넣는다. 미리보기용 PNG 도 돌려준다 */
/** 직접 고른 그림을 64×64 아이콘으로 */
export async function uploadServerIcon(s: ServerRow, image: Buffer): Promise<Buffer> {
  const png = await sharp(image).resize(64, 64, { fit: "cover" }).png().toBuffer();
  await uploadBinary(s, "/", "server-icon.png", png);
  return png;
}

export async function makeServerIcon(s: ServerRow, description: string): Promise<Buffer> {
  const prompt = `Minecraft server list icon, ${description.slice(0, 300)}. Isometric 3D voxel art, single centered subject, bold readable silhouette at tiny size, soft studio lighting, purple and warm accents, dark plain background, no text, no letters, square.`;
  const raw = await generateImage(prompt);
  const png = await sharp(raw).resize(64, 64, { fit: "cover" }).png().toBuffer();
  await uploadBinary(s, "/", "server-icon.png", png);
  return png;
}

// ───────── 실시간 지도 (BlueMap) ─────────
/** 켜기: 지도용 포트를 하나 더 받고 BlueMap 을 설치한다. 실제 설정은 서버를 켠 뒤 worker 가 마무리 */
export async function enableMap(s: ServerRow) {
  if (s.backend !== "PTERODACTYL" || !s.pteroIdentifier) throw new Error("이 서버는 지도를 지원하지 않아요.");
  const cur = (await features(s.id)).map;
  if (cur?.state === "ON" || cur?.state === "INSTALLED") return cur;
  const alloc = cur?.allocationId ? { id: cur.allocationId, port: cur.port! } : await pteroClient.assignAllocation(s.pteroIdentifier).catch(() => { throw new Error("지도용 포트를 받지 못했어요. 포트 수를 확인해 주세요."); });
  const loader = s.mcLoader ?? (await detectLoader(s));
  const vs = await modrinth.versions("bluemap", ["paper", "purpur", "spigot", "folia", "bukkit"].includes(loader) ? "paper" : loader);
  if (!vs[0]) throw new Error("이 서버 종류에 맞는 지도 플러그인이 없어요.");
  await installModrinthVersion(s, vs[0].id);
  return (await setFeatures(s.id, { map: { state: "INSTALLED", port: alloc.port, allocationId: alloc.id, slug: cur?.slug ?? randomToken(10).toLowerCase(), public: cur?.public ?? true } })).map!;
}

export async function disableMap(s: ServerRow) {
  const cur = (await features(s.id)).map;
  if (!cur) return;
  await ops.files.remove(s, "/plugins", ["BlueMap", ...(await ops.files.list(s, "/plugins")).filter((f) => /^bluemap.*\.jar$/i.test(f.name)).map((f) => f.name)]).catch(() => undefined);
  if (cur.allocationId && s.pteroIdentifier) await pteroClient.deleteAllocation(s.pteroIdentifier, cur.allocationId).catch(() => undefined);
  await setFeatures(s.id, { map: undefined });
}

/** worker 가 1분마다: BlueMap 설정 파일이 생기면 다운로드 동의 · 포트를 넣고 다시 켠다 */
export async function mapStep(s: ServerRow) {
  const m = (await features(s.id)).map;
  if (!m || m.state !== "INSTALLED" || !m.port) return;
  const core = await ops.files.read(s, "/plugins/BlueMap/core.conf").catch(() => null);
  const web = await ops.files.read(s, "/plugins/BlueMap/webserver.conf").catch(() => null);
  if (core === null || web === null) return; // 아직 한 번도 안 켰음
  await ops.files.write(s, "/plugins/BlueMap/core.conf", core.replace(/^(\s*accept-download:\s*)false/m, "$1true"));
  await ops.files.write(s, "/plugins/BlueMap/webserver.conf", /^\s*port:/m.test(web) ? web.replace(/^(\s*port:\s*)\d+/m, `$1${m.port}`) : `${web}\nport: ${m.port}\n`);
  if (await isRunning(s)) await ops.power(s, "restart").catch(() => undefined);
  await setFeatures(s.id, { map: { ...m, state: "ON" } });
}

// ───────── 새 마크 서버 자동 세팅 ─────────
export const ESSENTIALS: { slug: string; name: string; why: string }[] = AUTO_ITEMS.filter((x) => !["geyser", "korean"].includes(x.id)).map((x) => ({ slug: x.id, name: x.name, why: x.why }));
const PLUGIN_LOADERS = ["paper", "purpur", "spigot", "folia", "bukkit"];

/** 지금 서버의 마크 버전: 켠 적이 있으면 Paper 가 남긴 기록, 없으면 시작 설정. 모르면 null */
export async function gameVersionOf(s: ServerRow): Promise<string | null> {
  const h = await ops.files.read(s, "/version_history.json").catch(() => "");
  const m = /"currentVersion"\s*:\s*"[^"]*\(MC: ([\d.]+)\)/.exec(h) ?? /"currentVersion"\s*:\s*"([\d]+\.[\d.]+\d)-/.exec(h);
  if (m) return m[1]!;
  if (s.backend !== "PTERODACTYL" || !s.pteroIdentifier) return null;
  const st = await pteroClient.startup(s.pteroIdentifier).catch(() => null);
  const v = st?.variables.find((x) => /^(MINECRAFT|MC|VANILLA)_VERSION$/.test(x.env_variable))?.server_value;
  return v && /^\d+\.\d+(\.\d+)?$/.test(v) ? v : null;
}

async function installLatest(s: ServerRow, slug: string) {
  const loader = s.mcLoader ?? (await detectLoader(s)), l = PLUGIN_LOADERS.includes(loader) ? "paper" : loader;
  const game = await gameVersionOf(s);
  // 서버의 마크 버전에 맞는 것을 먼저 찾고, 없으면 가장 최신
  const v = (game ? stable(await modrinth.versions(slug, l, game)) : undefined) ?? stable(await modrinth.versions(slug, l));
  if (!v) throw new Error(`${slug} 에 맞는 버전이 없어요.`);
  await installModrinthVersion(s, v.id);
}

/** spark: Paper 1.21 부터는 서버에 들어 있어 받을 게 없다. 그 전 버전은 만든 사람의 빌드 서버에서 (Modrinth 에는 모드용만 있다) */
async function installSpark(s: ServerRow) {
  const loader = s.mcLoader ?? (await detectLoader(s)), [major = 0, minor = 0] = ((await gameVersionOf(s)) ?? "").split(".").map(Number);
  if (["paper", "purpur", "folia"].includes(loader) && (!major || major > 1 || minor >= 21)) return;
  if (!PLUGIN_LOADERS.includes(loader)) return installLatest(s, "spark");
  const CI = "https://ci.lucko.me/job/spark/lastSuccessfulBuild";
  const r = await fetch(`${CI}/api/json?tree=artifacts%5BfileName,relativePath%5D`, { signal: AbortSignal.timeout(15_000) });
  const a = r.ok ? ((await r.json()) as { artifacts: { fileName: string; relativePath: string }[] }).artifacts.find((x) => /^spark-[\d.]+-bukkit\.jar$/.test(x.fileName)) : undefined;
  if (!a) throw new Error("spark 를 받지 못했어요.");
  await ops.files.pull(s, `${CI}/artifact/${a.relativePath}`, "/plugins", a.fileName);
}

/** 서버를 만들 때 부른다: 자동 세팅을 시작으로 표시 (실제 일은 worker) */
export function autoSetupFeatures(): Pick<ServerFeatures, "auto" | "map"> {
  // 설치 화면에서 무엇을 깔지 고를 시간을 준다. 고르지 않고 두면 20분 뒤 전부 설치
  return { auto: { state: "PENDING", until: new Date(Date.now() + 20 * 60_000).toISOString() }, map: { state: "PENDING", slug: randomToken(10).toLowerCase(), public: true } };
}

/** 고른 것을 설치한다. 아직 서버를 설치하는 중이면 false. 다시 할 때 꺼 둔 것은 플러그인 파일을 뺀다 (설정 폴더는 둔다) */
export async function autoInstall(s: ServerRow): Promise<{ installed: string[]; failed: string[] } | false> {
  if (s.backend !== "PTERODACTYL" || !s.pteroIdentifier) throw new Error("이 서버에서는 할 수 없어요.");
  const d = (await pteroClient.details(s.pteroIdentifier)) as { is_installing?: boolean; status?: string | null };
  if (d.is_installing || d.status === "installing") return false;
  const f = await features(s.id), a = f.auto ?? { state: "PENDING" as const };
  const want = (id: string) => !a.items || a.items.includes(id);
  const off = AUTO_ITEMS.filter((x) => x.jar && !want(x.id));
  if (off.length) {
    const jars = (await ops.files.list(s, "/plugins").catch(() => [])).filter((x) => x.is_file && off.some((o) => o.jar!.test(x.name))).map((x) => x.name);
    if (jars.length) await ops.files.remove(s, "/plugins", jars);
  }
  const installed: string[] = [], failed: string[] = [];
  // 지도 · 음성 채팅은 포트를 하나씩 쓴다. 끈 것의 포트는 돌려줘서 다른 쪽이 쓸 수 있게 한다
  let map = f.map, voice = a.voiceAllocId ? { id: a.voiceAllocId, port: a.voicePort! } : null;
  const release = (id: number) => pteroClient.deleteAllocation(s.pteroIdentifier!, id).catch(() => undefined);
  if (!want("bluemap") && map?.allocationId) await release(map.allocationId);
  if (!want("bluemap")) map = undefined;
  if (!want("simple-voice-chat") && voice) { await release(voice.id); voice = null; }
  if (want("bluemap")) {
    map ??= autoSetupFeatures().map!;
    if (!map.allocationId) { const al = await pteroClient.assignAllocation(s.pteroIdentifier).catch(() => null); if (al) map = { ...map, port: al.port, allocationId: al.id }; }
  }
  if (want("simple-voice-chat") && !voice) voice = await pteroClient.assignAllocation(s.pteroIdentifier).then((x) => ({ id: x.id, port: x.port })).catch(() => null);
  for (const p of AUTO_ITEMS) {
    if (!want(p.id) || p.id === "korean") continue;
    try {
      if (p.id === "geyser") {
        // Bedrock (Geyser + Floodgate)
        await ops.files.pull(s, "https://download.geysermc.org/v2/projects/geyser/versions/latest/builds/latest/downloads/spigot", "/plugins", "Geyser-Spigot.jar");
        await ops.files.pull(s, "https://download.geysermc.org/v2/projects/floodgate/versions/latest/builds/latest/downloads/spigot", "/plugins", "floodgate-spigot.jar");
        installed.push("Geyser");
        continue;
      }
      if ((p.id === "bluemap" && !map?.port) || (p.id === "simple-voice-chat" && !voice)) throw new Error("포트가 모자라요");
      if (p.id === "spark") await installSpark(s); else await installLatest(s, p.id);
      installed.push(p.name);
    } catch { failed.push(p.name); /* 하나 실패해도 계속 */ }
  }
  await setFeatures(s.id, {
    auto: { state: "INSTALLED", items: a.items, voicePort: voice?.port, voiceAllocId: voice?.id, installed, at: new Date().toISOString() },
    map: map ? { ...map, state: installed.includes("BlueMap") ? "INSTALLED" : "FAILED" } : undefined,
  });
  await db.update(t.servers).set({ bedrock: installed.includes("Geyser") ? "INSTALLED" : null }).where(eq(t.servers.id, s.id));
  return { installed, failed };
}

/**
 * worker 가 1분마다 한 단계씩:
 * PENDING  → 설치가 끝나면 포트 2개(지도 · 음성) 받고 Geyser · BlueMap · Voice Chat · spark 설치 → INSTALLED
 * INSTALLED → 서버를 한 번 켜서 설정 파일이 생기면 Bedrock · 지도 · 음성 · 한국어 설정 → 한 번 다시 켜기 → DONE
 */
export async function mcAutoStep(s: ServerRow) {
  const f = await features(s.id);
  const a = f.auto;
  if (!a || a.state === "DONE" || s.backend !== "PTERODACTYL" || !s.pteroIdentifier) return;

  if (a.state === "PENDING") {
    if (a.until && Date.parse(a.until) > Date.now()) return; // 아직 고르는 중
    await autoInstall(s);
    return;
  }

  // INSTALLED: 서버를 한 번 켜야 설정 파일이 생긴다
  const spigot = await ops.files.read(s, "/spigot.yml").catch(() => null);
  if (spigot === null) return;
  const read = (p: string) => ops.files.read(s, p).catch(() => null);
  const write = (p: string, c: string) => ops.files.write(s, p, c).catch(() => undefined);

  const geyser = await read("/plugins/Geyser-Spigot/config.yml");
  // 플러그인을 넣은 뒤 아직 다시 켜지 않았으면 설정 파일이 없다: 하루까지 기다린다
  if (a.installed?.includes("Geyser") && geyser === null && a.at && Date.now() - Date.parse(a.at) < 86_400_000) return;
  if (geyser) await write("/plugins/Geyser-Spigot/config.yml", patchGeyserLocal(geyser));
  const m = f.map;
  if (m?.port) {
    const core = await read("/plugins/BlueMap/core.conf");
    const web = await read("/plugins/BlueMap/webserver.conf");
    if (core) await write("/plugins/BlueMap/core.conf", core.replace(/^(\s*accept-download:\s*)false/m, "$1true"));
    if (web) await write("/plugins/BlueMap/webserver.conf", /^\s*port:/m.test(web) ? web.replace(/^(\s*port:\s*)\d+/m, `$1${m.port}`) : `${web}\nport: ${m.port}\n`);
  }
  if (a.voicePort) {
    const v = await read("/plugins/voicechat/voicechat-server.properties");
    if (v !== null) await write("/plugins/voicechat/voicechat-server.properties", /^port=/m.test(v) ? v.replace(/^port=.*$/m, `port=${a.voicePort}`) : `${v}\nport=${a.voicePort}\n`);
  }
  if (!a.items || a.items.includes("korean")) await koreanPatch(s).catch(() => undefined);
  if (await isRunning(s)) await ops.power(s, "restart").catch(() => undefined);
  await setFeatures(s.id, { auto: { ...a, state: "DONE", at: new Date().toISOString() }, ...(m ? { map: { ...m, state: m.state === "INSTALLED" ? "ON" : m.state } } : {}) });
  await db.update(t.servers).set({ bedrock: geyser ? "ON" : s.bedrock === "INSTALLED" ? null : s.bedrock }).where(eq(t.servers.id, s.id));
}

/** Geyser: 자바와 같은 포트 · Floodgate 로그인 · 한국어 */
function patchGeyserLocal(text: string) {
  return text
    .replace(/^(\s*clone-remote-port:\s*)false\b/m, "$1true")
    .replace(/^(\s*auth-type:\s*)\S+/m, "$1floodgate")
    .replace(/^(\s*default-locale:\s*).*$/m, "$1ko_kr");
}

/** 고른 것으로 자동 세팅 시작 (처음 · 다시 모두). 바로 설치하고, 서버를 아직 설치하는 중이면 worker 가 이어서 한다 */
export async function restartAutoSetup(s: ServerRow, items?: string[]) {
  const f = await features(s.id);
  // 여기서 설치하는 동안 worker 가 같은 일을 하지 않게 잠깐 막아 둔다
  const auto = { state: "PENDING" as const, items: items ?? f.auto?.items, voicePort: f.auto?.voicePort, voiceAllocId: f.auto?.voiceAllocId };
  await setFeatures(s.id, { auto: { ...auto, until: new Date(Date.now() + 5 * 60_000).toISOString() } });
  try {
    const r = await autoInstall(s);
    if (r) return r;
  } catch { /* 아래에서 worker 에게 넘긴다 */ }
  await setFeatures(s.id, { auto });
  return null;
}

// ───────── 화이트리스트 신청 링크 ─────────
export async function joinLink(s: ServerRow, on: boolean) {
  const cur = (await features(s.id)).join;
  return (await setFeatures(s.id, { join: { token: cur?.token ?? randomToken(16), on, bedrock: cur?.bedrock ?? !!s.bedrock } })).join!;
}
export async function resetJoinLink(s: ServerRow) {
  const cur = (await features(s.id)).join;
  return (await setFeatures(s.id, { join: { token: randomToken(16), on: cur?.on ?? true, bedrock: cur?.bedrock } })).join!;
}

const NAME = /^[A-Za-z0-9_]{3,16}$/;
/** 자바 닉네임은 Mojang 에서 확인, Bedrock 은 Floodgate 접두사(.)를 붙인다 */
export async function whitelistJoin(s: ServerRow, rawName: string, edition: "java" | "bedrock") {
  const name = rawName.trim();
  if (edition === "java") {
    if (!NAME.test(name)) throw new Error("닉네임은 영문 · 숫자 · _ 로 3~16자예요.");
    const r = await fetch(`https://api.mojang.com/users/profiles/minecraft/${encodeURIComponent(name)}`, { signal: AbortSignal.timeout(8000) });
    if (r.status === 404 || r.status === 204) throw new Error("없는 마인크래프트 닉네임이에요. 철자를 확인해 주세요.");
    if (!r.ok) throw new Error("닉네임을 확인하지 못했어요. 잠시 뒤 다시 해 주세요.");
    const p = (await r.json()) as { id: string; name: string };
    const uuid = p.id.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");
    if (await isRunning(s)) await ops.command(s, `whitelist add ${p.name}`);
    else await addToWhitelistFile(s, p.name, uuid);
    return p.name;
  }
  if (!/^[A-Za-z0-9_ ]{3,16}$/.test(name)) throw new Error("Bedrock 닉네임은 영문 · 숫자 · _ · 공백으로 3~16자예요.");
  const full = `.${name.replace(/ /g, "_")}`;
  if (!(await isRunning(s))) throw new Error("Bedrock 은 서버가 켜져 있을 때 등록할 수 있어요.");
  await ops.command(s, `fwhitelist add ${full}`).catch(() => ops.command(s, `whitelist add ${full}`));
  return full;
}

async function addToWhitelistFile(s: ServerRow, name: string, uuid: string) {
  const text = await ops.files.read(s, "/whitelist.json").catch(() => "[]");
  let list: { uuid: string; name: string }[] = [];
  try { list = JSON.parse(text || "[]"); } catch { list = []; }
  if (!list.some((x) => x.uuid === uuid)) list.push({ uuid, name });
  await ops.files.write(s, "/whitelist.json", JSON.stringify(list, null, 2));
}

// ───────── OP 동기화 (디스코드 관리자만 OP) ─────────
/** want 에 있는 사람만 OP. 나머지는 OP 해제. 서버가 꺼져 있으면 ops.json 을 직접 고친다 */
export async function syncOps(s: ServerRow, want: string[]): Promise<{ added: string[]; removed: string[] }> {
  const wantSet = new Map(want.filter((n) => NAME.test(n)).map((n) => [n.toLowerCase(), n]));
  const text = await ops.files.read(s, "/ops.json").catch(() => "[]");
  let cur: { uuid: string; name: string; level: number; bypassesPlayerLimit: boolean }[] = [];
  try { cur = JSON.parse(text || "[]"); } catch { cur = []; }
  const have = new Set(cur.map((x) => x.name.toLowerCase()));
  const added = [...wantSet.entries()].filter(([k]) => !have.has(k)).map(([, v]) => v);
  const removed = cur.filter((x) => !wantSet.has(x.name.toLowerCase())).map((x) => x.name);
  if (!added.length && !removed.length) return { added, removed };
  if (await isRunning(s)) {
    await ops.commandsWithOutput(s, [...added.map((n) => `op ${n}`), ...removed.map((n) => `deop ${n}`)], 800);
  } else {
    const next = cur.filter((x) => wantSet.has(x.name.toLowerCase()));
    for (const n of added) {
      const r = await fetch(`https://api.mojang.com/users/profiles/minecraft/${encodeURIComponent(n)}`, { signal: AbortSignal.timeout(8000) }).catch(() => null);
      if (!r?.ok) continue;
      const p = (await r.json()) as { id: string; name: string };
      next.push({ uuid: p.id.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5"), name: p.name, level: 4, bypassesPlayerLimit: false });
    }
    await ops.files.write(s, "/ops.json", JSON.stringify(next, null, 2));
  }
  return { added, removed };
}
