import { db, t, desc, ilike, or, eq, and, isNull } from "@aude/db";
import { route, requireAdminArea } from "@/lib/http";

export const GET = route(async (req) => {
  await requireAdminArea("users");
  const q = req.nextUrl.searchParams.get("q");
  const f = req.nextUrl.searchParams.get("filter");
  const only = f === "banned" ? eq(t.users.banned, true) : f === "admin" ? eq(t.users.role, "ADMIN") : f === "unverified" ? isNull(t.users.emailVerifiedAt) : undefined;
  return db.select({ id: t.users.id, email: t.users.email, name: t.users.name, role: t.users.role, points: t.users.points, banned: t.users.banned, discordUsername: t.users.discordUsername, phoneVerifiedAt: t.users.phoneVerifiedAt, createdAt: t.users.createdAt })
    .from(t.users).where(and(only, q ? or(ilike(t.users.email, `%${q}%`), ilike(t.users.name, `%${q}%`), eq(t.users.discordId, q), eq(t.users.id, q)) : undefined)).orderBy(desc(t.users.createdAt)).limit(200);
});
