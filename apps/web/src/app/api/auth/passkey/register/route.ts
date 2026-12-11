import { z } from "zod";
import { route, requireUser, body, rateLimit } from "@/lib/http";
import { registrationOptions, registerPasskey } from "@/lib/passkey";
import { logActivity } from "@aude/core/activity";

/** 패스키 등록: GET 으로 문제를 받고, POST 로 기기가 만든 응답을 보낸다 */
export const GET = route(async () => {
  const u = await requireUser();
  await rateLimit(`pk-reg:${u.id}`, 20, 600);
  return registrationOptions(u);
});

export const POST = route(async (req) => {
  const u = await requireUser();
  const b = await body(req, z.object({ response: z.any(), name: z.string().max(40).default("패스키") }));
  const r = await registerPasskey(u.id, b.response, b.name);
  await logActivity({ userId: u.id, action: "passkey.added", meta: { name: b.name } });
  return r;
});
