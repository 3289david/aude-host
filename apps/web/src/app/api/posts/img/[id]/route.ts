import { db, t, eq } from "@aude/db";

/** 공지 · 블로그 글의 사진. 바뀌지 않으므로 오래 저장해도 된다 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const p = await db.query.postImages.findFirst({ where: eq(t.postImages.id, id) });
  if (!p) return new Response("사진을 찾을 수 없어요.", { status: 404 });
  return new Response(new Uint8Array(Buffer.from(p.data, "base64")), { headers: { "Content-Type": p.mime, "Cache-Control": "public, max-age=31536000, immutable" } });
}
