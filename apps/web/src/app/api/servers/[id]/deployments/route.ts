import { queueDeployment, recentDeployments, runDeployment } from "@aude/core/github";
import { logActivity } from "@aude/core/activity";
import { route, requireServer } from "@/lib/http";

export const GET = route<{ id: string }>(async (_req, { id }) => {
  await requireServer(id, "deploy");
  return (await recentDeployments(id)).map(({ log, ...d }) => ({ ...d, logTail: log.slice(-300) }));
});

export const POST = route<{ id: string }>(async (_req, { id }) => {
  const a = await requireServer(id, "deploy");
  const d = await queueDeployment(id, "manual");
  await logActivity({ serverId: id, userId: a.user.id, action: "deploy.queued", meta: { sha: d.commitSha } });
  void runDeployment(d.id).catch((e) => console.error("[deploy]", d.id, e));
  return { id: d.id };
});
