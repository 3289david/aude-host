import { z } from "zod";
import { adminApproveCrypto, adminRejectCrypto } from "@aude/core/cryptoPay";
import { logActivity } from "@aude/core/activity";
import { route, requireAdminArea, body } from "@/lib/http";

export const POST = route<{ pid: string }>(async (req, { pid }) => {
  const u = await requireAdminArea("billing");
  const { approve } = await body(req, z.object({ approve: z.boolean() }));
  if (approve) await adminApproveCrypto(pid); else await adminRejectCrypto(pid);
  await logActivity({ userId: u.id, action: approve ? "admin.crypto.approve" : "admin.crypto.reject", meta: { pid } });
  return { ok: true };
});
