import { z } from "zod";
import { paper, installPaperJar } from "@aude/core/minecraft";
import { pteroClient } from "@aude/core/pterodactyl";
import { logActivity } from "@aude/core/activity";
import { route, requireServer, body } from "@/lib/http";

export const GET = route<{ id: string }>(async (_req, { id }) => {
  await requireServer(id, "startup");
  // 시험판(rc · pre)은 뺀다
  return { versions: (await paper.versions("paper")).filter((v) => /^\d+(\.\d+)+$/.test(v)).slice(0, 60) };
});

export const POST = route<{ id: string }>(async (req, { id }) => {
  const a = await requireServer(id, "startup");
  const b = await body(req, z.object({ version: z.string().regex(/^[\w.\-]+$/), jarName: z.string().regex(/^[\w.\-]+\.jar$/).default("server.jar") }));
  const r = await installPaperJar(a.server, b.version, b.jarName);
  // 재설치하거나 플러그인을 고를 때도 이 버전을 쓰게 시작 설정에 적어 둔다 (템플릿에 그 칸이 없으면 넘어간다)
  if (a.server.backend === "PTERODACTYL" && a.server.pteroIdentifier) await pteroClient.setVariable(a.server.pteroIdentifier, "MINECRAFT_VERSION", b.version).catch(() => undefined);
  await logActivity({ serverId: id, userId: a.user.id, action: "paper.install", meta: { version: b.version, build: r.build } });
  return r;
});
