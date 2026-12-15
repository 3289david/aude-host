import { z } from "zod";
import { exportDns, importDns, scanDns, connectServer } from "@aude/core/domainCare";
import { route, requireUser, body, bad, rateLimit } from "@/lib/http";

const wrap = async <T,>(fn: () => Promise<T>) => { try { return await fn(); } catch (e) { throw bad(e instanceof Error ? e.message : "실패했어요."); } };
/** DNS 파일로 받기 (BIND) */
export const GET = route<{ id: string }>(async (_req, { id }) => {
  const u = await requireUser(); const f = await wrap(() => exportDns(id, u));
  return new Response(f.text, { headers: { "content-type": "text/plain; charset=utf-8", "content-disposition": `attachment; filename="${f.name}.zone.txt"`, "cache-control": "no-store" } });
});
/** 파일 넣기 · 지금 레코드 가져오기 · 서버 연결 */
export const POST = route<{ id: string }>(async (req, { id }) => {
  const u = await requireUser(); await rateLimit(`dns-bulk:${u.id}`, 20, 600);
  const b = await body(req, z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("import"), text: z.string().min(1).max(200_000) }), z.object({ kind: z.literal("scan") }),
    z.object({ kind: z.literal("connect"), serverId: z.string().max(60), sub: z.string().max(200) }),
  ]));
  return wrap(async () => (b.kind === "import" ? importDns(id, u, b.text) : b.kind === "scan" ? scanDns(id, u) : connectServer(id, u, b.serverId, b.sub)));
});
