import { getUser, replaceUser, patchUser, deleteUser } from "@aude/core/scim";
import { scim, scimJson, scimBody } from "@/lib/scim";

type P = { uid: string };
export const GET = scim<P>(async (_req, ctx, { uid }) => scimJson(await getUser(ctx, uid)));
export const PUT = scim<P>(async (req, ctx, { uid }) => scimJson(await replaceUser(ctx, uid, await scimBody(req))));
export const PATCH = scim<P>(async (req, ctx, { uid }) => scimJson(await patchUser(ctx, uid, await scimBody(req))));
export const DELETE = scim<P>(async (_req, ctx, { uid }) => { await deleteUser(ctx, uid); return scimJson(null, 204); });
