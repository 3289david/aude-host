import { adminShortLinks } from "@aude/core/freeTools";
import { route, requireAdminArea } from "@/lib/http";

export const GET = route(async () => {
  await requireAdminArea("content");
  return adminShortLinks();
});
