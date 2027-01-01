import { z } from "zod";
import { getSwitches, setSwitch } from "@aude/core/switches";
import { logActivity } from "@aude/core/activity";
import { route, requireAdminArea, body } from "@/lib/http";

export const GET = route(async () => { await requireAdminArea("settings"); return getSwitches(); });
export const POST = route(async (req) => {
  const u = await requireAdminArea("settings");
  const b = await body(req, z.object({ id: z.enum(["signup", "order", "free", "ai", "launch", "gift"]), on: z.boolean(), message: z.string().max(200).default("") }));
  await setSwitch(b.id, { on: b.on, message: b.message.trim() });
  await logActivity({ userId: u.id, action: "admin.switch", meta: b });
  return getSwitches();
});
