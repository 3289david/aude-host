// 마크 부가 기능: 게임 규칙 스위치 · 한국어 패치 · MOTD · AI 서버 아이콘 · 실시간 지도 · 화이트리스트 신청 · OP 동기화
import sharp from "sharp";
import { db, t, eq } from "@aude/db";
import type { ServerFeatures } from "@aude/db/schema";
import { ops, type ServerRow } from "./serverOps";
import { pteroClient } from "./pterodactyl";
import { modrinth, installModrinthVersion, detectLoader } from "./minecraft";
import { uploadBinary } from "./pluginMaker";
import { generateImage } from "./llm";
import { randomToken } from "./security";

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
export const GAMERULES: { key: string; label: string; desc: string }[] = [
  { key: "keepInventory", label: "죽어도 아이템 유지", desc: "죽어도 인벤토리가 그대로" },
  { key: "doDaylightCycle", label: "낮밤 바뀜", desc: "끄면 시간이 멈춰요" },
  { key: "doWeatherCycle", label: "날씨 바뀜", desc: "끄면 날씨가 그대로" },
  { key: "mobGriefing", label: "몹이 블록 부수기", desc: "크리퍼 폭발 · 엔더맨 블록 줍기" },
  { key: "doFireTick", label: "불 번짐", desc: "끄면 불이 퍼지지 않아요" },
  { key: "doMobSpawning", label: "몹 생성", desc: "끄면 몹이 자연적으로 안 생겨요" },
  { key: "doInsomnia", label: "팬텀 등장", desc: "잠을 안 자면 팬텀이 나와요" },
  { key: "pvp", label: "PvP", desc: "플레이어끼리 공격 (server.properties)" },
  { key: "announceAdvancements", label: "발전 과제 알림", desc: "채팅에 발전 과제 달성 표시" },
  { key: "showDeathMessages", label: "죽음 메시지", desc: "채팅에 죽은 이유 표시" },
  { key: "naturalRegeneration", label: "자연 회복", desc: "배부르면 체력이 차요" },
  { key: "doImmediateRespawn", label: "바로 부활", desc: "죽으면 화면 없이 바로 부활" },
  { key: "drowningDamage", label: "익사 피해", desc: "물속에서 숨이 막혀요" },
  { key: "fallDamage", label: "낙하 피해", desc: "떨어지면 다쳐요" },
];

/** 지금 값 읽기: 켜져 있는 서버에 gamerule 명령을 한꺼번에 보내 답을 모은다 */
export async function readGamerules(s: ServerRow): Promise<Record<string, boolean | null>> {
  const out: Record<string, boolean | null> = Object.fromEntries(GAMERULES.map((g) => [g.key, null]));
  if (!(await isRunning(s))) return out;
  const rules = GAMERULES.filter((g) => g.key !== "pvp");
  const lines = await ops.commandsWithOutput(s, rules.map((g) => `gamerule ${g.key}`), 2500);
  for (const l of lines) {
    // "Gamerule keepInventory is currently set to: false"
    const m = /Gamerule (\w+) is currently set to: (true|false)/i.exec(l);
    if (m && m[1]! in out) out[m[1]!] = m[2]!.toLowerCase() === "true";
  }
  const props = await ops.files.read(s, "/server.properties").catch(() => "");
  const pvp = /^pvp=(true|false)/m.exec(props);
  out.pvp = pvp ? pvp[1] === "true" : null;
  return out;
}

export async function setGamerule(s: ServerRow, key: string, on: boolean) {
  if (!GAMERULES.some((g) => g.key === key)) throw new Error("없는 규칙이에요.");
  if (key === "pvp") {
    await setProperty(s, "pvp", String(on));
    return { restart: true };
  }
  if (!(await isRunning(s))) throw new Error("서버를 켠 뒤에 바꿀 수 있어요.");
  await ops.command(s, `gamerule ${key} ${on}`);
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
