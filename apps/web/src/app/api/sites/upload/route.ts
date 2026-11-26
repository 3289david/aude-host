import { deploySite } from "@aude/core/sites";
import { route, requireVerifiedUser, rateLimit, bad } from "@/lib/http";

// POST /api/sites/upload?id=<siteId>  본문: zip 원본 바이트
export const POST = route(async (req) => {
  const u = await requireVerifiedUser();
  const id = req.nextUrl.searchParams.get("id");
  if (!id) throw bad("id 가 필요합니다.");
  await rateLimit(`site-upload:${u.id}`, 20, 3600);
  const zip = new Uint8Array(await req.arrayBuffer());
  if (zip.byteLength === 0) throw bad("파일이 비었습니다.");
  try { return await deploySite(id, u.id, u.role === "ADMIN", zip); }
  catch (e) { throw bad(e instanceof Error ? e.message : "배포 실패"); }
});
