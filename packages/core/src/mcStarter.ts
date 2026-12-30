// 초보자용 추천 플러그인: 고르면 맞는 버전을 받아 설치하고, 서버가 켜지면 한국어 · 권한까지 맞춘다 (Modrinth 에서 받는다)
import { db, t, eq } from "@aude/db";
import { ops, type ServerRow } from "./serverOps";
import { modrinth, installModrinthVersion, stable } from "./minecraft";
import { features, gameVersionOf } from "./mcExtras";
import { STARTERS, type Starter } from "./mcItems";

export { STARTERS, STARTER_SETS, type Starter } from "./mcItems";

/** 같이 필요한 것까지 순서대로 (필요한 것이 먼저) */
export function withNeeds(slugs: string[]): Starter[] {
  const out: Starter[] = [];
  const add = (slug: string) => {
    const p = STARTERS.find((x) => x.slug === slug);
    if (!p || out.includes(p)) return;
    p.needs?.forEach(add);
    out.push(p);
  };
  slugs.forEach(add);
  return out;
}

export async function installedStarters(s: ServerRow): Promise<string[]> {
  const jars = (await ops.files.list(s, "/plugins").catch(() => [])).filter((f) => f.is_file && /\.jar$/i.test(f.name)).map((f) => f.name);
  return STARTERS.filter((p) => jars.some((j) => p.jar.test(j))).map((p) => p.slug);
}

/** 설치: 서버 마크 버전에 맞는 것 중 최신. 이미 있으면 건너뛴다. 맞는 버전이 없으면 이유를 돌려준다 */
export async function installStarters(s: ServerRow, slugs: string[], version?: string) {
  const list = withNeeds(slugs);
  if (!list.length) throw new Error("설치할 것을 골라 주세요.");
  const have = new Set(await installedStarters(s)), game = version ?? (await gameVersionOf(s));
  const results: { slug: string; name: string; ok: boolean; reason?: string }[] = [];
  for (const p of list) {
    if (have.has(p.slug)) { results.push({ slug: p.slug, name: p.name, ok: true, reason: "이미 있어요" }); continue; }
    const missing = p.needs?.find((n) => results.some((r) => r.slug === n && !r.ok));
    if (missing) { results.push({ slug: p.slug, name: p.name, ok: false, reason: "같이 필요한 플러그인을 받지 못했어요." }); continue; }
    try {
      const v = stable(await modrinth.versions(p.slug, "paper", game ?? undefined));
      if (!v) throw new Error(`마크 ${game} 에 맞는 버전이 아직 없어요.`);
      await installModrinthVersion(s, v.id);
      results.push({ slug: p.slug, name: p.name, ok: true });
    } catch (e) { results.push({ slug: p.slug, name: p.name, ok: false, reason: e instanceof Error ? e.message : "받지 못했어요." }); }
  }
  const done = results.filter((r) => r.ok).map((r) => r.slug);
  if (done.length) {
    const cur = await features(s.id);
    await db.update(t.servers).set({ features: { ...cur, tune: { slugs: [...new Set([...(cur.tune?.slugs ?? []), ...done])], at: new Date().toISOString() } } }).where(eq(t.servers.id, s.id));
  }
  return results;
}

/** 끄기: 플러그인 파일만 지운다 (설정 폴더는 남겨서 다시 켜면 그대로). 이것이 있어야 도는 것도 같이 지운다 */
export async function removeStarter(s: ServerRow, slug: string): Promise<string[]> {
  if (!STARTERS.some((p) => p.slug === slug)) throw new Error("추천 목록에 없는 플러그인이에요.");
  const have = await installedStarters(s);
  const gone = STARTERS.filter((p) => have.includes(p.slug) && (p.slug === slug || p.needs?.includes(slug)));
  if (!gone.length) return [];
  const jars = (await ops.files.list(s, "/plugins")).filter((f) => f.is_file && /\.jar$/i.test(f.name) && gone.some((p) => p.jar.test(f.name))).map((f) => f.name);
  if (jars.length) await ops.files.remove(s, "/plugins", jars);
  const cur = await features(s.id);
  if (cur.tune) {
    const slugs = cur.tune.slugs.filter((x) => !gone.some((p) => p.slug === x));
    await db.update(t.servers).set({ features: { ...cur, tune: slugs.length ? { ...cur.tune, slugs } : undefined } }).where(eq(t.servers.id, s.id));
  }
  return gone.map((p) => p.name);
}

/** 권한 플러그인이 있으면 일반 플레이어는 편의 명령어를 못 쓴다. 자주 쓰는 것만 열어 준다 */
const PLAYER_PERMS = ["home", "sethome", "delhome", "tpa", "tpaccept", "tpdeny", "msg", "balance", "pay"].map((x) => `essentials.${x}`);

/** worker 가 1분마다: 플러그인이 한 번 켜져서 설정 파일이 생기면 한국어 · 권한을 맞춘다 */
export async function tuneStep(s: ServerRow) {
  const tune = (await features(s.id)).tune;
  if (!tune?.slugs.length) return;
  if ((await ops.resources(s).catch(() => null))?.state !== "running") return;
  const left: string[] = [];
  const read = (p: string) => ops.files.read(s, p).catch(() => null);
  const line = (text: string, key: string, v: string) => (new RegExp(`^${key}:.*$`, "m").test(text) ? text.replace(new RegExp(`^${key}:.*$`, "m"), `${key}: ${v}`) : `${text}\n${key}: ${v}\n`);
  const tuneFile = async (slug: string, path: string, key: string, v: string, reload: string) => {
    const c = await read(path);
    if (c === null) { left.push(slug); return; }
    const x = line(c, key, v);
    if (x !== c) { await ops.files.write(s, path, x); await ops.command(s, reload); }
  };
  if (tune.slugs.includes("essentialsx")) await tuneFile("essentialsx", "/plugins/Essentials/config.yml", "locale", "ko", "essentials reload");
  if (tune.slugs.includes("coreprotect")) await tuneFile("coreprotect", "/plugins/CoreProtect/config.yml", "language", "ko", "co reload");
  if (tune.slugs.includes("luckperms")) {
    if ((await read("/plugins/LuckPerms/config.yml")) === null) left.push("luckperms");
    else if ((await installedStarters(s)).includes("essentialsx")) for (const x of PLAYER_PERMS) await ops.command(s, `lp group default permission set ${x} true`);
  }
  // 플러그인이 켜지지 않아 설정이 끝내 안 생기면 3일 뒤 그만둔다
  const old = Date.now() - Date.parse(tune.at) > 3 * 86_400_000;
  const cur = await features(s.id);
  await db.update(t.servers).set({ features: { ...cur, tune: left.length && !old ? { ...tune, slugs: left } : undefined } }).where(eq(t.servers.id, s.id));
}
