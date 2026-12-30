import { ops } from "@aude/core/serverOps";
import { can } from "@aude/core/permissions";
import { route, requireServer, rateLimit } from "@/lib/http";
import { findTroubles } from "@/lib/logHelp";

export const maxDuration = 30;

/** 마지막으로 켠 뒤에 난 오류 + 오류가 난 코드 몇 줄 */
export const GET = route<{ id: string }>(async (_req, { id }) => {
  const a = await requireServer(id, "console.read");
  await rateLimit(`bot-errors:${a.user.id}`, 60, 300);
  const list = findTroubles(await ops.recentLogs(a.server));
  const canRead = a.isStaff || can(a.role, "files.read"), cache = new Map<string, Promise<string | null>>();
  const read = (f: string) => { if (!cache.has(f)) cache.set(f, ops.files.read(a.server, `/${f}`).then(String).catch(() => null)); return cache.get(f)!; };
  return {
    errors: await Promise.all(list.map(async (x) => {
      if (!x.place || !canRead || x.place.file.includes("..")) return { ...x, code: null };
      const text = await read(x.place.file);
      if (!text || text.length > 500_000) return { ...x, code: null };
      const from = Math.max(1, x.place.line - 2);
      return { ...x, code: text.split(/\r?\n/).slice(from - 1, x.place.line + 2).map((t, i) => ({ n: from + i, text: t.slice(0, 300) })) };
    })),
  };
});
