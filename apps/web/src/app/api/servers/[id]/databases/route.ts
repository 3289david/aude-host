import { z } from "zod";
import { pteroClient } from "@aude/core/pterodactyl";
import { logActivity } from "@aude/core/activity";
import { route, requireServer, body, bad } from "@/lib/http";

const view = (d: Awaited<ReturnType<typeof pteroClient.listDatabases>>[number]) => ({
  id: d.id, name: d.name, username: d.username, host: d.host.address, port: d.host.port, from: d.connections_from,
  password: d.relationships?.password?.attributes.password ?? null,
});

/** 서버 안 데이터베이스 목록 */
export const GET = route<{ id: string }>(async (_req, { id }) => {
  const a = await requireServer(id, "settings");
  if (a.server.backend !== "PTERODACTYL") return { databases: [], supported: false };
  if (!a.server.pteroIdentifier) return { databases: [], supported: true, preparing: true };
  return { databases: (await pteroClient.listDatabases(a.server.pteroIdentifier)).map(view), supported: true };
});

/** 만들기 · 비밀번호 바꾸기 · 지우기 */
export const POST = route<{ id: string }>(async (req, { id }) => {
  const a = await requireServer(id, "settings");
  const ident = a.server.pteroIdentifier;
  if (a.server.backend !== "PTERODACTYL" || !ident) throw bad("이 서버에서는 데이터베이스를 만들 수 없어요.");
  const b = await body(req, z.object({ action: z.enum(["create", "rotate", "delete"]), name: z.string().regex(/^[a-zA-Z0-9_]{1,32}$/).optional(), dbId: z.string().regex(/^[\w-]{1,64}$/).optional() }));
  if (b.action === "create") {
    if (!b.name) throw bad("이름을 넣어 주세요. (영문 · 숫자 · _)");
    const d = await pteroClient.createDatabase(ident, b.name);
    await logActivity({ serverId: id, userId: a.user.id, action: "database.create", meta: { name: d.name } });
    return view(d);
  }
  if (!b.dbId) throw bad("데이터베이스를 골라 주세요.");
  if (b.action === "rotate") {
    const d = await pteroClient.rotateDatabase(ident, b.dbId);
    await logActivity({ serverId: id, userId: a.user.id, action: "database.rotate" });
    return view(d);
  }
  await pteroClient.deleteDatabase(ident, b.dbId);
  await logActivity({ serverId: id, userId: a.user.id, action: "database.delete" });
  return { ok: true };
});
