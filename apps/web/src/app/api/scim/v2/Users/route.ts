import { listUsers, createUser } from "@aude/core/scim";
import { scim, scimJson, scimBody } from "@/lib/scim";

export const GET = scim(async (req, ctx) => {
  const q = req.nextUrl.searchParams;
  return scimJson(await listUsers(ctx, { filter: q.get("filter"), startIndex: Number(q.get("startIndex")) || 1, count: q.has("count") ? Number(q.get("count")) : undefined }));
});
export const POST = scim(async (req, ctx) => scimJson(await createUser(ctx, await scimBody(req)), 201));
