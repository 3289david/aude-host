import { z } from "zod";
import { pteroClient } from "@aude/core/pterodactyl";
import { logActivity } from "@aude/core/activity";
import { route, requireServer, body, bad } from "@/lib/http";

export const GET = route<{ id: string }>(async (_req, { id }) => {
  const a = await requireServer(id, "startup");
  if (a.server.backend !== "PTERODACTYL") throw bad("VPS 는 시작 설정이 없습니다.");
  return pteroClient.startup(a.server.pteroIdentifier!);
});

export const PUT = route<{ id: string }>(async (req, { id }) => {
  const a = await requireServer(id, "startup");
  if (a.server.backend !== "PTERODACTYL") throw bad("지원하지 않는 서버입니다.");
  const b = await body(req, z.object({ variables: z.record(z.string().max(2000)).optional(), dockerImage: z.string().optional() }));
  const ident = a.server.pteroIdentifier!;
  if (b.dockerImage) {
    const st = await pteroClient.startup(ident);
    if (!Object.values(st.meta.docker_images).includes(b.dockerImage)) throw bad("이 템플릿에서 선택할 수 없는 이미지입니다. 사용자 지정 이미지는 별도 메뉴를 쓰세요.");
    await pteroClient.setDockerImage(ident, b.dockerImage);
  }
  for (const [k, v] of Object.entries(b.variables ?? {})) await pteroClient.setVariable(ident, k, v);
  await logActivity({ serverId: id, userId: a.user.id, action: "startup.update", meta: { variables: Object.keys(b.variables ?? {}), dockerImage: b.dockerImage } });
  return { ok: true };
});
