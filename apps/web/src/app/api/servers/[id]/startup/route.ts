import { z } from "zod";
import { pteroClient, ptero } from "@aude/core/pterodactyl";
import { logActivity } from "@aude/core/activity";
import { route, requireServer, body, bad } from "@/lib/http";

/** 마인크래프트 서버에서 고를 수 있는 기본 Java 이미지 (템플릿에 없어도 허용) */
const JAVA_IMAGES: Record<string, string> = {
  "Java 8": "ghcr.io/pterodactyl/yolks:java_8",
  "Java 11": "ghcr.io/pterodactyl/yolks:java_11",
  "Java 17": "ghcr.io/pterodactyl/yolks:java_17",
  "Java 21": "ghcr.io/pterodactyl/yolks:java_21",
  "Java 25": "ghcr.io/pterodactyl/yolks:java_25",
};

export const GET = route<{ id: string }>(async (_req, { id }) => {
  const a = await requireServer(id, "startup");
  if (a.server.backend !== "PTERODACTYL") throw bad("VPS 는 시작 설정이 없어요.");
  const st = await pteroClient.startup(a.server.pteroIdentifier!);
  const image = await ptero.getServer(a.server.pteroServerId!).then((s) => s.container.image).catch(() => null);
  const images = a.server.category === "MINECRAFT" ? { ...JAVA_IMAGES, ...st.meta.docker_images } : st.meta.docker_images;
  return { ...st, meta: { ...st.meta, docker_images: images }, image };
});

export const PUT = route<{ id: string }>(async (req, { id }) => {
  const a = await requireServer(id, "startup");
  if (a.server.backend !== "PTERODACTYL") throw bad("지원하지 않는 서버예요.");
  const b = await body(req, z.object({ variables: z.record(z.string().max(2000)).optional(), dockerImage: z.string().optional() }));
  const ident = a.server.pteroIdentifier!;
  if (b.dockerImage) {
    const st = await pteroClient.startup(ident);
    if (Object.values(st.meta.docker_images).includes(b.dockerImage)) await pteroClient.setDockerImage(ident, b.dockerImage);
    else if (a.server.category === "MINECRAFT" && Object.values(JAVA_IMAGES).includes(b.dockerImage)) {
      // 템플릿 목록에 없는 기본 Java 이미지는 관리자 API 로 바꾼다
      const cur = await ptero.getServer(a.server.pteroServerId!);
      await ptero.updateStartup(a.server.pteroServerId!, { startup: cur.container.startup_command, environment: cur.container.environment, egg: cur.egg, image: b.dockerImage, skip_scripts: true });
    } else throw bad("이 서버에서 고를 수 없는 버전이에요.");
  }
  for (const [k, v] of Object.entries(b.variables ?? {})) await pteroClient.setVariable(ident, k, v);
  await logActivity({ serverId: id, userId: a.user.id, action: "startup.update", meta: { variables: Object.keys(b.variables ?? {}), dockerImage: b.dockerImage } });
  return { ok: true };
});
