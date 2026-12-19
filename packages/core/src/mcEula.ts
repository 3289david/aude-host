// 마인크래프트 EULA: 서버 주인이 패널에서 한 번 동의하면 eula.txt 를 대신 써 준다.
// 동의하기 전에는 서버를 켤 수 없다 (켜도 EULA 때문에 바로 꺼진다). Bedrock 전용 서버는 해당 없음.
import { db, t, eq } from "@aude/db";
import { ops } from "./serverOps";
import { logActivity } from "./activity";

type ServerRow = typeof t.servers.$inferSelect;
export const EULA_URL = "https://aka.ms/MinecraftEULA";

export async function needsEula(s: ServerRow): Promise<boolean> {
  if (s.category !== "MINECRAFT" || s.mcEulaAt || s.backend !== "PTERODACTYL") return false;
  const egg = s.eggId ? await db.query.eggs.findFirst({ where: eq(t.eggs.id, s.eggId), columns: { variant: true } }) : null;
  return egg?.variant !== "bedrock";
}

const FILE = (who: string) => `# Minecraft EULA (${EULA_URL})\n# Audest 에서 서버 주인이 동의했어요: ${who}\neula=true\n`;

/** 동의: 기록하고 eula.txt 를 쓴다 */
export async function acceptEula(s: ServerRow, userId: string) {
  const at = new Date();
  await db.update(t.servers).set({ mcEulaAt: at }).where(eq(t.servers.id, s.id));
  await ops.files.write(s, "/eula.txt", FILE(at.toISOString())).catch(() => undefined);
  await logActivity({ serverId: s.id, userId, action: "mc.eula_accepted" });
}

/** 켜기 전에: 동의했는데 eula.txt 가 false 면(재설치 · 파일 삭제) 다시 써 준다 */
export async function ensureEulaFile(s: ServerRow) {
  if (s.category !== "MINECRAFT" || !s.mcEulaAt || s.backend !== "PTERODACTYL") return;
  const cur = await ops.files.read(s, "/eula.txt").catch(() => "");
  if (!/^\s*eula\s*=\s*true\s*$/im.test(cur)) await ops.files.write(s, "/eula.txt", FILE(s.mcEulaAt.toISOString())).catch(() => undefined);
}
