import { z } from "zod";
import { pteroClient } from "@aude/core/pterodactyl";
import { route, requireServer, body } from "@/lib/http";

type P = { id: string; aid: string };

export const POST = route<P>(async (req, { id, aid }) => {
  const a = await requireServer(id, "network");
  const b = await body(req, z.object({ primary: z.boolean().optional(), notes: z.string().max(200).optional() }));
  if (b.primary) await pteroClient.setPrimaryAllocation(a.server.pteroIdentifier!, Number(aid));
  if (b.notes !== undefined) await pteroClient.setAllocationNote(a.server.pteroIdentifier!, Number(aid), b.notes);
  return { ok: true };
});

export const DELETE = route<P>(async (_req, { id, aid }) => {
  const a = await requireServer(id, "network");
  await pteroClient.deleteAllocation(a.server.pteroIdentifier!, Number(aid));
  return { ok: true };
});
