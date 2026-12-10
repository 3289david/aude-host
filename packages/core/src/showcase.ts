// 서버 둘러보기 (/showcase): 손님이 직접 켜면 자기 마크 서버가 공개 목록에 올라간다.
// 접속자 수 · 버전 · MOTD 는 마인크래프트 서버 목록 핑(Server List Ping)으로 직접 읽는다.
import { Socket } from "node:net";
import { db, t, eq, and, sql, inArray } from "@aude/db";
import { serverEndpoint, defaultAddress } from "./domains";
import type { ServerRow } from "./serverOps";

export type McStatus = { online: number; max: number; version: string | null; motd: string; favicon: string | null };

function varint(n: number) {
  const out: number[] = [];
  do { let b = n & 0x7f; n >>>= 7; if (n) b |= 0x80; out.push(b); } while (n);
  return Buffer.from(out);
}
function readVarint(buf: Buffer, at: number): [number, number] | null {
  let n = 0, shift = 0, i = at;
  while (i < buf.length) {
    const b = buf[i++]!;
    n |= (b & 0x7f) << shift;
    if (!(b & 0x80)) return [n, i];
    shift += 7;
    if (shift > 35) return null;
  }
  return null;
}
function packet(id: number, body: Buffer) {
  const inner = Buffer.concat([varint(id), body]);
  return Buffer.concat([varint(inner.length), inner]);
}

/** MOTD (문자열 또는 채팅 컴포넌트) → 글자만 */
function plain(desc: unknown): string {
  if (typeof desc === "string") return desc.replace(/§./g, "");
  if (!desc || typeof desc !== "object") return "";
  const d = desc as { text?: string; extra?: unknown[] };
  return ((d.text ?? "") + (d.extra ?? []).map(plain).join("")).replace(/§./g, "");
}

/** 마인크래프트 자바 서버 목록 핑 */
/** host 로 연결하고, 핸드셰이크에는 serverName(원래 주소)을 적는다. 큰 서버는 IP 로 오면 끊는다 */
export function mcPing(host: string, port: number, timeoutMs = 2500, serverName = host): Promise<McStatus> {
  return new Promise((resolve, reject) => {
    const sock = new Socket();
    let buf = Buffer.alloc(0);
    let finished = false;
    // 데이터가 조금씩 오면서 오래 끄는 경우도 있어서, 전체 시간으로도 끊는다
    const hard = setTimeout(() => done(new Error("timeout")), timeoutMs + 1500);
    const done = (e?: Error, v?: McStatus) => { if (finished) return; finished = true; clearTimeout(hard); sock.destroy(); if (e) reject(e); else resolve(v!); };
    sock.setTimeout(timeoutMs, () => done(new Error("timeout")));
    sock.once("close", () => done(new Error("closed")));
    sock.once("error", (e) => done(e));
    sock.connect(port, host, () => {
      const hostBuf = Buffer.from(serverName, "utf8");
      const portBuf = Buffer.alloc(2); portBuf.writeUInt16BE(port);
      sock.write(packet(0x00, Buffer.concat([varint(767), varint(hostBuf.length), hostBuf, portBuf, varint(1)])));
      sock.write(packet(0x00, Buffer.alloc(0)));
    });
    sock.on("data", (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      if (buf.length > 256 * 1024) return done(new Error("too big"));
      const len = readVarint(buf, 0); if (!len || buf.length < len[1] + len[0]) return;
      const id = readVarint(buf, len[1]); if (!id || id[0] !== 0) return done(new Error("bad packet"));
      const sl = readVarint(buf, id[1]); if (!sl) return done(new Error("bad string"));
      try {
        const j = JSON.parse(buf.subarray(sl[1], sl[1] + sl[0]).toString("utf8")) as { players?: { online?: number; max?: number }; version?: { name?: string }; description?: unknown; favicon?: string };
        const fav = typeof j.favicon === "string" && j.favicon.startsWith("data:image/png;base64,") && j.favicon.length < 40_000 ? j.favicon : null;
        done(undefined, { online: j.players?.online ?? 0, max: j.players?.max ?? 0, version: j.version?.name?.slice(0, 40) ?? null, motd: plain(j.description).trim().slice(0, 160), favicon: fav });
      } catch (e) { done(e as Error); }
    });
  });
}

export type ShowcaseInput = { on: boolean; description: string; tags: string[] };
export const SHOWCASE_TAGS = ["야생", "생존", "건축", "RPG", "미니게임", "모드팩", "크리에이티브", "PvP", "농사 · 경제", "친구끼리", "베드락 가능", "화이트리스트"];

export function cleanShowcase(input: ShowcaseInput) {
  const description = input.description.trim().replace(/\s+\n/g, "\n").slice(0, 200);
  const tags = [...new Set(input.tags.filter((x) => SHOWCASE_TAGS.includes(x)))].slice(0, 5);
  if (input.on && description.length < 5) throw new Error("서버 소개를 다섯 글자 이상 써 주세요.");
  return { on: input.on, description, tags };
}

export type ShowcaseEntry = {
  id: string; name: string; description: string; tags: string[]; address: string | null;
  bedrock: boolean; mapSlug: string | null; discordInvite: string | null; statusSlug: string | null;
  status: McStatus | null;
};

// 핑 결과는 1분 동안 기억 (페이지를 여러 명이 봐도 서버를 계속 두드리지 않게)
const g = globalThis as unknown as { __showcaseCache?: Map<string, { at: number; v: McStatus | null }> };
const cache = (g.__showcaseCache ??= new Map());

async function statusOf(server: ServerRow): Promise<McStatus | null> {
  const hit = cache.get(server.id);
  if (hit && Date.now() - hit.at < 60_000) return hit.v;
  const ep = await serverEndpoint(server).catch(() => null);
  const v = ep?.port ? await mcPing(ep.ip, ep.port).catch(() => null) : null;
  cache.set(server.id, { at: Date.now(), v });
  return v;
}

/** 공개 목록: 켜진 서버가 먼저, 접속자가 많은 순 */
export async function listShowcase(): Promise<ShowcaseEntry[]> {
  const rows = await db.query.servers.findMany({
    where: and(eq(t.servers.category, "MINECRAFT"), eq(t.servers.status, "ACTIVE"), sql`${t.servers.features}->'showcase'->>'on' = 'true'`),
    limit: 120,
  });
  if (!rows.length) return [];
  const subs = await db.select({ serverId: t.domains.serverId, hostname: t.domains.hostname }).from(t.domains)
    .where(and(inArray(t.domains.serverId, rows.map((r) => r.id)), eq(t.domains.verified, true)));
  const out = await Promise.all(rows.map(async (s): Promise<ShowcaseEntry> => {
    const f = s.features;
    const sub = subs.find((d) => d.serverId === s.id)?.hostname ?? null;
    return {
      id: s.id, name: s.name, description: f.showcase?.description ?? "", tags: f.showcase?.tags ?? [],
      address: sub ?? (await defaultAddress(s as ServerRow).catch(() => null)),
      bedrock: s.bedrock === "ON", mapSlug: f.map?.public && f.map.state === "ON" ? f.map.slug : null,
      discordInvite: s.discordInvite, statusSlug: s.statusPublic ? s.statusSlug : null,
      status: await statusOf(s as ServerRow),
    };
  }));
  return out.sort((a, b) => (b.status ? 1 : 0) - (a.status ? 1 : 0) || (b.status?.online ?? 0) - (a.status?.online ?? 0));
}

export async function setShowcase(server: ServerRow, input: ShowcaseInput) {
  if (server.category !== "MINECRAFT") throw new Error("지금은 마인크래프트 서버만 올릴 수 있어요.");
  const c = cleanShowcase(input);
  const prev = server.features.showcase;
  const showcase = { ...c, at: c.on && !prev?.on ? new Date().toISOString() : prev?.at ?? new Date().toISOString() };
  await db.update(t.servers).set({ features: sql`coalesce(${t.servers.features}, '{}'::jsonb) || ${JSON.stringify({ showcase })}::jsonb` }).where(eq(t.servers.id, server.id));
  cache.delete(server.id);
  // 서버 자랑하기 이벤트: 처음 올리면 서버 주인에게 쿠폰 (한 번만)
  if (c.on) await import("./events").then((m) => m.grantReward(server.ownerId, "showcase")).catch(() => undefined);
  return showcase;
}
