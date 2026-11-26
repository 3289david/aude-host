import { z } from "zod";
import { pteroClient } from "@aude/core/pterodactyl";
import { route, requireServer, body } from "@/lib/http";

export const POST = route<{ id: string; sid: string }>(async (req, { id, sid }) => {
  const a = await requireServer(id, "schedules");
  const b = await body(req, z.object({ action: z.enum(["command", "power", "backup"]), payload: z.string().max(1000), time_offset: z.number().int().min(0).max(900), continue_on_failure: z.boolean().default(false) }));
  return pteroClient.createTask(a.server.pteroIdentifier!, Number(sid), b);
});
