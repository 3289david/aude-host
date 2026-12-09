import { listShowcase } from "@aude/core/showcase";
import { route } from "@/lib/http";

/** 공개: 서버 둘러보기 목록 (접속자 수는 1분마다 새로) */
export const GET = route(async () => {
  const list = await listShowcase();
  return list.map(({ id: _id, ...x }) => x);
});
