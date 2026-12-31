import { db, t, eq } from "@aude/db";
import { hmacSha256Hex, safeEqual } from "@aude/core/security";
import { queueDeployment, runDeployment } from "@aude/core/github";
import { route, HttpError } from "@/lib/http";

export const POST = route<{ serverId: string }>(async (req, { serverId }) => {
  const raw = await req.text();
  const cfg = await db.query.gitConfigs.findFirst({ where: eq(t.gitConfigs.serverId, serverId) });
  if (!cfg) throw new HttpError(404, "not configured");
  const sig = req.headers.get("x-hub-signature-256") ?? "";
  if (!safeEqual(sig, `sha256=${hmacSha256Hex(cfg.webhookSecret, raw)}`)) throw new HttpError(401, "bad signature");
  const event = req.headers.get("x-github-event");
  if (event === "ping") return { ok: true };
  if (event !== "push") return { ignored: event };
  const p = JSON.parse(raw) as { ref: string; after: string; head_commit?: { message: string }; deleted?: boolean };
  if (p.deleted || p.ref !== `refs/heads/${cfg.branch}` || !cfg.autoDeploy) return { ignored: "branch" };
  const d = await queueDeployment(serverId, "webhook", p.after, p.head_commit?.message);
  void runDeployment(d.id).catch((e) => console.error("[deploy]", d.id, e));
  return { queued: d.id };
});
