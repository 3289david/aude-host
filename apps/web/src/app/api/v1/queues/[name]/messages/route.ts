import { z } from "zod";
import { sendMessage, receiveMessages, ackMessage } from "@aude/core/cloud";
import { route, body } from "@/lib/http";
import { keyUser, run } from "@/lib/cloudHttp";

type P = { name: string };
export const POST = route<P>(async (req, { name }) => { const u = await keyUser(req, "queue"); const b = await body(req, z.object({ body: z.unknown(), delay: z.number().min(0).max(86400).optional() })); return run(() => sendMessage(u, name, typeof b.body === "string" ? b.body : JSON.stringify(b.body ?? null), b.delay)); });
export const GET = route<P>(async (req, { name }) => { const u = await keyUser(req, "queue"); return run(async () => ({ messages: await receiveMessages(u, name, Number(req.nextUrl.searchParams.get("max")) || 1) })); });
export const DELETE = route<P>(async (req, { name }) => { const u = await keyUser(req, "queue"); await run(() => ackMessage(u, name, req.nextUrl.searchParams.get("receipt") ?? "")); return { ok: true }; });
