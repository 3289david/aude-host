import { z } from "zod";
import { pteroClient, ptero } from "@aude/core/pterodactyl";
import { logActivity } from "@aude/core/activity";
import { db, t, eq } from "@aude/db";
import { can } from "@aude/core/permissions";
import { route, requireServer, body, bad, forbidden } from "@/lib/http";

/** 데이터베이스는 시작 변수에 비밀번호가 있어서 접속 정보를 볼 수 있는 사람만 */
const dbOnly = (a: Awaited<ReturnType<typeof requireServer>>) => { if (a.server.category === "DATABASE" && !can(a.role, "settings")) throw forbidden(); };

/** 마인크래프트 서버에서 고를 수 있는 기본 Java 이미지 (템플릿에 없어도 허용) */
const JAVA_IMAGES: Record<string, string> = {
  "Java 8": "ghcr.io/pterodactyl/yolks:java_8",
  "Java 11": "ghcr.io/pterodactyl/yolks:java_11",
  "Java 17": "ghcr.io/pterodactyl/yolks:java_17",
  "Java 21": "ghcr.io/pterodactyl/yolks:java_21",
  "Java 25": "ghcr.io/pterodactyl/yolks:java_25",
};

/** Rust 서버는 다른 언어 템플릿 위에서 돌 수 있어, 이미지와 변수를 Rust 것만 보여 준다 */
async function rustImages(eggId: string | null): Promise<Record<string, string> | null> {
  const egg = eggId ? await db.query.eggs.findFirst({ where: eq(t.eggs.id, eggId), columns: { variant: true, dockerImage: true } }) : null;
  return egg?.variant?.toLowerCase() === "rust" && egg.dockerImage ? { Rust: egg.dockerImage } : null;
}
const NOT_RUST = /^(MAIN_FILE|NODE_|UNNODE_|PY_|REQUIREMENTS|JARFILE|USER_UPLOAD)/;

export const GET = route<{ id: string }>(async (_req, { id }) => {
  const a = await requireServer(id, "startup");
  dbOnly(a);
  if (a.server.backend !== "PTERODACTYL") throw bad("VPS 는 시작 설정이 없어요.");
  const [st, rust] = await Promise.all([pteroClient.startup(a.server.pteroIdentifier!), rustImages(a.server.eggId)]);
  const image = await ptero.getServer(a.server.pteroServerId!).then((s) => s.container.image).catch(() => null);
  const images = a.server.category === "MINECRAFT" ? { ...JAVA_IMAGES, ...st.meta.docker_images } : rust ?? st.meta.docker_images;
  return { ...st, ...(rust ? { variables: st.variables.filter((v) => !NOT_RUST.test(v.env_variable)) } : {}), meta: { ...st.meta, docker_images: images }, image };
});

export const PUT = route<{ id: string }>(async (req, { id }) => {
  const a = await requireServer(id, "startup");
  dbOnly(a);
  if (a.server.backend !== "PTERODACTYL") throw bad("지원하지 않는 서버예요.");
  const b = await body(req, z.object({ variables: z.record(z.string().max(2000)).optional(), dockerImage: z.string().optional() }));
  const ident = a.server.pteroIdentifier!;
  if (b.dockerImage) {
    const st = await pteroClient.startup(ident);
    if (Object.values((await rustImages(a.server.eggId)) ?? st.meta.docker_images).includes(b.dockerImage)) await pteroClient.setDockerImage(ident, b.dockerImage);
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
