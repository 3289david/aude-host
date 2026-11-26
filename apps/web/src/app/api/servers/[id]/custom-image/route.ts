import { z } from "zod";
import { db, t, eq } from "@aude/db";
import { ptero } from "@aude/core/pterodactyl";
import { DOCKER_IMAGE_RE } from "@aude/core/catalog";
import { logActivity } from "@aude/core/activity";
import { route, requireServer, body, bad, forbidden } from "@/lib/http";

/** 사용자 지정 Docker 이미지 (허용된 템플릿에서만). Application API 로 startup 갱신 */
export const PUT = route<{ id: string }>(async (req, { id }) => {
  const a = await requireServer(id, "startup");
  const egg = a.server.eggId ? await db.query.eggs.findFirst({ where: eq(t.eggs.id, a.server.eggId) }) : null;
  if (!egg?.allowCustomImage) throw forbidden("이 템플릿은 사용자 지정 이미지를 허용하지 않습니다.");
  const { image } = await body(req, z.object({ image: z.string().max(255) }));
  if (!DOCKER_IMAGE_RE.test(image)) throw bad("Docker 이미지 형식이 올바르지 않습니다.");
  const cur = await ptero.getServer(a.server.pteroServerId!);
  await ptero.updateStartup(a.server.pteroServerId!, { startup: cur.container.startup_command, environment: cur.container.environment, egg: cur.egg, image, skip_scripts: true });
  await logActivity({ serverId: id, userId: a.user.id, action: "startup.custom_image", meta: { image } });
  return { ok: true };
});
