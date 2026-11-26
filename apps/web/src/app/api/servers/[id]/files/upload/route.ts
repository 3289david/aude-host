import { ops } from "@aude/core/serverOps";
import { route, requireServer } from "@/lib/http";

/** 브라우저가 직접 업로드할 서명 URL. Pterodactyl: multipart 'files' 필드 / LXC: 동일 */
export const GET = route<{ id: string }>(async (req, { id }) => {
  const a = await requireServer(id, "files.write");
  return ops.files.uploadUrl(a.server, req.nextUrl.searchParams.get("dir") || "/");
});
