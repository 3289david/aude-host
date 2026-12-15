import { z } from "zod";
import { writeLogs } from "@aude/core/cloud";
import { route, body } from "@/lib/http";
import { keyUser, run } from "@/lib/cloudHttp";

const Line = z.object({ level: z.string().max(10).optional(), message: z.string().max(8000) });
/** 한 줄이나 여러 줄 */
export const POST = route<{ stream: string }>(async (req, { stream }) => { const u = await keyUser(req, "logs"); const b = await body(req, z.union([Line, z.object({ lines: z.array(Line).min(1).max(500) })])); return run(() => writeLogs(u, stream, "lines" in b ? b.lines : [b])); });
