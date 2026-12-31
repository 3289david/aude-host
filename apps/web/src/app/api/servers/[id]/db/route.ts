import { z } from "zod";
import { dbSource, prepareMysql, rotatePassword, finishDbSetup } from "@aude/core/dbAdmin";
import { listTables, readTable, runSql, listKeys, readKey, SqlError } from "@aude/core/dbClient";
import { logActivity } from "@aude/core/activity";
import { route, requireServer, body, rateLimit } from "@/lib/http";

export const maxDuration = 30;
const source = z.string().regex(/^[\w-]{1,64}$/).default("self");

/** 접속 정보 (서버 설정 권한이 있는 사람만) */
export const GET = route<{ id: string }>(async (req, { id }) => {
  const a = await requireServer(id, "settings");
  return (await dbSource(a.server, source.parse(req.nextUrl.searchParams.get("source") ?? undefined))).info;
});

const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("prepare") }),
  z.object({ action: z.literal("setup") }),
  z.object({ action: z.literal("rotate"), source }),
  z.object({ action: z.literal("tables"), source }),
  z.object({ action: z.literal("rows"), source, table: z.string().min(1).max(128), schema: z.string().max(128).nullable().default(null), page: z.number().int().min(0).default(0) }),
  z.object({ action: z.literal("run"), source, text: z.string().min(1).max(20_000) }),
  z.object({ action: z.literal("keys"), source, find: z.string().max(200).default("") }),
  z.object({ action: z.literal("key"), source, key: z.string().min(1).max(1000) }),
]);

export const POST = route<{ id: string }>(async (req, { id }) => {
  const a = await requireServer(id, "settings");
  const b = await body(req, Body);
  await rateLimit(`db:${a.user.id}`, 120, 60);
  if (b.action === "prepare") { await prepareMysql(a.server, a.user.id); return { ok: true }; }
  if (b.action === "setup") return { ok: await finishDbSetup(a.server, a.user.id) };
  if (b.action === "rotate") return rotatePassword(a.server, b.source, a.user.id);
  const { conn } = await dbSource(a.server, b.source);
  try {
    if (b.action === "tables") return { tables: await listTables(conn) };
    if (b.action === "rows") return await readTable(conn, b.table, b.schema, b.page);
    if (b.action === "keys") return await listKeys(conn, b.find);
    if (b.action === "key") return await readKey(conn, b.key);
    // 내용에는 비밀번호가 있을 수 있어서 무슨 명령인지만 남긴다
    await logActivity({ serverId: id, userId: a.user.id, action: "database.query", meta: { type: /^\s*(\w+)/.exec(b.text)?.[1]?.toUpperCase() ?? "" } });
    return await runSql(conn, b.text);
  } catch (e) {
    // SQL 오류는 데이터베이스가 알려 준 말을 그대로 (공통 오류 문구로 바뀌지 않게 200 으로)
    if (e instanceof SqlError) return { sqlError: e.message.slice(0, 600) };
    throw e;
  }
});
