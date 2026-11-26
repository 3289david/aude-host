import { db, t, eq, desc } from "@aude/db";
import { route, requireAdminArea } from "@/lib/http";

export const GET = route(async () => {
  await requireAdminArea("users");
  return db.select({ g: t.pendingGrants, email: t.users.email }).from(t.pendingGrants).innerJoin(t.users, eq(t.users.id, t.pendingGrants.userId)).orderBy(desc(t.pendingGrants.createdAt)).limit(200);
});
