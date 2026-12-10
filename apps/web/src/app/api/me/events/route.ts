import { myEvents } from "@aude/core/events";
import { route, requireUser } from "@/lib/http";

export const GET = route(async () => {
  const u = await requireUser();
  return myEvents(u.id);
});
