import { z } from "zod";
import { setShortLinkDisabled } from "@aude/core/freeTools";
import { route, requireAdminArea, body } from "@/lib/http";

/** 관리자: 짧은 링크 막기 · 풀기 (피싱 신고 등) */
export const PATCH = route<{ lid: string }>(async (req, { lid }) => {
  await requireAdminArea("content");
  await setShortLinkDisabled(lid, (await body(req, z.object({ disabled: z.boolean() }))).disabled);
  return { ok: true };
});
