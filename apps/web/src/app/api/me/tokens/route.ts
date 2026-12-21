import { z } from "zod";
import { db, t, eq, and, desc, isNull } from "@aude/db";
import { randomToken, sha256 } from "@aude/core/security";
import { route, requireVerifiedUser, body, bad } from "@/lib/http";

const SCOPES = ["servers:read", "servers:power", "servers:console", "servers:backup", "servers:deploy", "domains:read", "domains:write", "usage:read", "mail:send"] as const;

export const GET = route(async () => {
  const u = await requireVerifiedUser();
  const rows = await db.select({ id: t.apiTokens.id, name: t.apiTokens.name, prefix: t.apiTokens.prefix, scopes: t.apiTokens.scopes, serverId: t.apiTokens.serverId, lastUsedAt: t.apiTokens.lastUsedAt, createdAt: t.apiTokens.createdAt })
    .from(t.apiTokens).where(and(eq(t.apiTokens.userId, u.id), isNull(t.apiTokens.workspaceId))).orderBy(desc(t.apiTokens.createdAt));
  return { tokens: rows, scopes: SCOPES };
});

export const POST = route(async (req) => {
  const u = await requireVerifiedUser();
  const b = await body(req, z.object({ name: z.string().min(1).max(50), scopes: z.array(z.enum(["*", ...SCOPES])).min(1), serverId: z.string().optional() }));
  if (b.serverId) {
    const s = await db.query.servers.findFirst({ where: eq(t.servers.id, b.serverId) });
    if (!s || s.ownerId !== u.id) throw bad("본인 서버만 지정할 수 있어요.");
  }
  const token = `aude_${randomToken(30)}`;
  await db.insert(t.apiTokens).values({ name: b.name, prefix: token.slice(0, 10), tokenHash: sha256(token), userId: u.id, scopes: b.scopes, serverId: b.serverId ?? null });
  return { token }; // 한 번만 보여준다
});
