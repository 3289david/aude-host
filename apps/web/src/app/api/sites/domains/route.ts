import { z } from "zod";
import { addSubdomain, addCustomDomain, verifyDomain, removeDomain } from "@aude/core/sites";
import { route, requireVerifiedUser, body, bad } from "@/lib/http";

const Add = z.object({ siteId: z.string(), type: z.enum(["SUBDOMAIN", "CUSTOM"]), name: z.string().min(1).max(253), base: z.string().max(60).optional() });
const One = z.object({ id: z.string() });
const wrap = async <T,>(fn: () => Promise<T>) => { try { return await fn(); } catch (e) { throw bad(e instanceof Error ? e.message : "실패"); } };

export const POST = route(async (req) => {
  const u = await requireVerifiedUser();
  const b = await body(req, Add);
  const admin = u.role === "ADMIN";
  return wrap(() => (b.type === "SUBDOMAIN" ? addSubdomain(b.siteId, u.id, admin, b.name, b.base) : addCustomDomain(b.siteId, u.id, admin, b.name)));
});

export const PUT = route(async (req) => {
  const u = await requireVerifiedUser();
  const { id } = await body(req, One);
  return wrap(() => verifyDomain(id, u.id, u.role === "ADMIN"));
});

export const DELETE = route(async (req) => {
  const u = await requireVerifiedUser();
  const { id } = await body(req, One);
  await removeDomain(id, u.id, u.role === "ADMIN");
  return { ok: true };
});
