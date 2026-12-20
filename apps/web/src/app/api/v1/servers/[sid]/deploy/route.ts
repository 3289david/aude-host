import { queueDeployment, runDeployment } from "@aude/core/github";
import { route, apiTokenUser, requireServer, forbidden, bad } from "@/lib/http";

export const POST = route<{ sid: string }>(async (req, { sid }) => {
  const { user, token } = await apiTokenUser(req, "servers:deploy");
  if (token.serverId && token.serverId !== sid) throw forbidden();
  await requireServer(sid, "deploy", user);
  const raw = await req.text();
  let ref: string | undefined;
  if (raw.trim()) {
    let j: unknown; try { j = JSON.parse(raw); } catch { throw bad("보낸 본문의 형식이 맞지 않아요."); }
    const sha = (j as { sha?: unknown })?.sha;
    if (sha !== undefined && (typeof sha !== "string" || !/^[0-9a-f]{4,40}$/i.test(sha))) throw bad("sha 는 커밋 해시여야 해요.");
    ref = sha as string | undefined;
  }
  const d = await queueDeployment(sid, "api", ref);
  void runDeployment(d.id);
  return { data: { deploymentId: d.id, commit: d.commitSha } };
});
