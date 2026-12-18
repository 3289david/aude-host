import { z } from "zod";
import { db, t, eq, and } from "@aude/db";
import { myIp6, createTunnel, deleteTunnel, setTunnelRules, tunnelConfig, listBackups, saveBackup, restoreBackup, exportBackup } from "@aude/core/ipv6";
import { route, requireUser, body, notFound, rateLimit } from "@/lib/http";

const Rule = z.object({ action: z.enum(["allow", "deny"]), proto: z.enum(["tcp", "udp", "any"]), ports: z.string().max(200), from: z.string().max(60), note: z.string().max(40).optional() });

/** 내 IPv6: 서버 주소, 어디서나 연결, 백업 */
export const GET = route(async (req) => {
  const u = await requireUser();
  const q = new URL(req.url).searchParams;
  if (q.get("export") === "1") {
    return new Response(JSON.stringify(await exportBackup(u.id), null, 2), { headers: { "content-type": "application/json", "content-disposition": `attachment; filename="ipv6-backup.json"` } });
  }
  const conf = q.get("config");
  if (conf) {
    const tun = await db.query.ip6Tunnels.findFirst({ where: and(eq(t.ip6Tunnels.id, conf), eq(t.ip6Tunnels.ownerId, u.id)) });
    if (!tun) throw notFound();
    return new Response(await tunnelConfig(tun), { headers: { "content-type": "text/plain; charset=utf-8", "content-disposition": `attachment; filename="audest-${tun.cidr.split(":").slice(2, 4).join("-") || "ipv6"}.conf"`, "cache-control": "no-store" } });
  }
  return { ...(await myIp6(u.id)), backups: await listBackups(u.id) };
});

export const POST = route(async (req) => {
  const u = await requireUser();
  await rateLimit(`ip6u:${u.id}`, 20, 60);
  const b = await body(req, z.discriminatedUnion("do", [
    z.object({ do: z.literal("tunnel"), name: z.string().max(30) }),
    z.object({ do: z.literal("deleteTunnel"), id: z.string() }),
    z.object({ do: z.literal("tunnelRules"), id: z.string(), rules: z.array(Rule).max(50) }),
    z.object({ do: z.literal("backup") }),
    z.object({ do: z.literal("restore"), id: z.string() }),
  ]));
  if (b.do === "tunnel") { const { privateKeyEnc: _p, ...x } = await createTunnel(u.id, b.name); return x; }
  if (b.do === "backup") return saveBackup(u.id);
  if (b.do === "restore") return { changed: await restoreBackup(u.id, b.id, u.id) };
  const tun = await db.query.ip6Tunnels.findFirst({ where: and(eq(t.ip6Tunnels.id, b.id), eq(t.ip6Tunnels.ownerId, u.id)) });
  if (!tun) throw notFound("연결을 찾을 수 없어요.");
  if (b.do === "deleteTunnel") await deleteTunnel(tun, u.id);
  if (b.do === "tunnelRules") await setTunnelRules(tun, b.rules);
  return { ok: true };
});
