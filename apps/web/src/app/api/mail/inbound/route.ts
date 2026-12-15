import { receiveMail, inboundKeyOk } from "@aude/core/mailbox";

/** 우리 메일 Worker 만 부른다. 404 는 "없는 주소", 507 은 "가득 참" 으로 보낸 사람에게 돌아간다 */
export async function POST(req: Request) {
  if (!inboundKeyOk(req.headers.get("x-mail-key") ?? "")) return new Response("forbidden", { status: 403 });
  let from = ""; try { from = decodeURIComponent(req.headers.get("x-mail-from") ?? ""); } catch { /* 이상한 주소 */ }
  try {
    const r = await receiveMail(Buffer.from(await req.arrayBuffer()), req.headers.get("x-mail-to") ?? "", from);
    return new Response(r, { status: r === "ok" ? 200 : r === "full" ? 507 : 404 });
  } catch (e) { console.error("[mail-inbound]", e); return new Response("retry", { status: 500 }); }
}
