import { z } from "zod";
import { pteroClient } from "@aude/core/pterodactyl";
import { myDatabases } from "@aude/core/dbLink";
import { logActivity } from "@aude/core/activity";
import { route, requireServer, body, bad } from "@/lib/http";

const view = (d: Awaited<ReturnType<typeof pteroClient.listDatabases>>[number]) => ({
  id: d.id, name: d.name, username: d.username, host: d.host.address, port: d.host.port, from: d.connections_from,
  password: d.relationships?.password?.attributes.password ?? null,
});

/** 연결할 수 있는 내 데이터베이스와, 예전에 서버 안에 만들어 둔 것 */
export const GET = route<{ id: string }>(async (_req, { id }) => {
  const a = await requireServer(id, "settings");
  if (a.server.backend !== "PTERODACTYL") return { databases: [], mine: [], supported: false };
  if (!a.server.pteroIdentifier) return { databases: [], mine: [], supported: true, preparing: true };
  const [list, mine] = await Promise.all([pteroClient.listDatabases(a.server.pteroIdentifier), myDatabases(a.server, a.user.id)]);
  return { databases: list.map(view), mine, supported: true };
});

/** 예전에 만든 것의 비밀번호 바꾸기 · 지우기. 새로 만들기는 데이터베이스 요금제로만 한다 */
export const POST = route<{ id: string }>(async (req, { id }) => {
  const a = await requireServer(id, "settings");
  const ident = a.server.pteroIdentifier;
  if (a.server.backend !== "PTERODACTYL" || !ident) throw bad("이 서버에서는 쓸 수 없어요.");
  const b = await body(req, z.object({ action: z.enum(["create", "rotate", "delete"]), dbId: z.string().regex(/^[\w-]{1,64}$/).optional() }));
  if (b.action === "create") throw bad("데이터베이스 요금제로 만든 뒤 연결해 주세요.");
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
