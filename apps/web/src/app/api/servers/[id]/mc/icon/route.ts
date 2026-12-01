import { z } from "zod";
import { makeServerIcon, uploadServerIcon } from "@aude/core/mcExtras";
import { assertAiQuota, recordAiUse } from "@aude/core/ai";
import { logActivity } from "@aude/core/activity";
import { route, requireServer, body, rateLimit, bad } from "@/lib/http";

/** 서버 아이콘: 설명으로 AI 가 그리기, 또는 직접 올린 그림 → 64×64 server-icon.png */
export const POST = route<{ id: string }>(async (req, { id }) => {
  const a = await requireServer(id, "files.write");
  await rateLimit(`icon:${a.user.id}`, 20, 3600);
  const b = await body(req, z.object({ description: z.string().min(2).max(300).optional(), image: z.string().max(8_000_000).optional() }));
  try {
    let png: Buffer;
    if (b.image) {
      const m = /^data:image\/(png|jpeg|webp|gif);base64,(.+)$/.exec(b.image);
      if (!m) throw new Error("PNG · JPG · WEBP 그림만 올릴 수 있어요.");
      png = await uploadServerIcon(a.server, Buffer.from(m[2]!, "base64"));
    } else if (b.description) {
      await assertAiQuota(a.user.id);
      png = await makeServerIcon(a.server, b.description);
      await recordAiUse(a.user.id, id, 20);
    } else throw new Error("설명이나 그림을 넣어 주세요.");
    await logActivity({ serverId: id, userId: a.user.id, action: "mc.icon", meta: { by: b.image ? "upload" : "ai" } });
    return { image: `data:image/png;base64,${png.toString("base64")}` };
  } catch (e) { throw bad(e instanceof Error ? e.message : String(e)); }
});
