import { queueDeployment, runDeployment } from "@aude/core/github";
import { route, apiTokenUser, requireServer, forbidden } from "@/lib/http";

export const POST = route<{ sid: string }>(async (req, { sid }) => {
  const { user, token } = await apiTokenUser(req, "servers:deploy");
  if (token.serverId && token.serverId !== sid) throw forbidden();
  await requireServer(sid, "deploy", user);
  const raw = await req.text();
  const ref = raw ? (JSON.parse(raw) as { sha?: string }).sha : undefined;
  const d = await queueDeployment(sid, "api", ref);
  void runDeployment(d.id);
  return { data: { deploymentId: d.id, commit: d.commitSha } };
});
