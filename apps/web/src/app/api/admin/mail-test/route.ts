import { z } from "zod";
import { sendMail, verifyMail } from "@aude/core/mail";
import { route, requireAdminArea, body, bad } from "@/lib/http";

/** 메일 서버 연결 확인 + 테스트 메일 */
export const POST = route(async (req) => {
  const u = await requireAdminArea("settings");
  const b = await body(req, z.object({ to: z.string().max(120).optional() }));
  const to = b.to?.trim() || u.email;
  try { await verifyMail(); } catch (e) { throw bad(`메일 서버에 연결하지 못했어요: ${e instanceof Error ? e.message : String(e)}`); }
  await sendMail(to, "테스트 메일", `메일 서버가 잘 동작해요.<br>받은 메일의 원본 보기에서 SPF · DKIM · DMARC 가 PASS 인지 확인하세요.<br><br>${new Date().toLocaleString("ko-KR", { timeZone: "Asia/Seoul" })}`, { art: "mail" });
  return { ok: true, to, host: process.env.SMTP_HOST ?? "" };
});
