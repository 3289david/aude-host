import { exportAccount } from "@aude/core/account";
import { route, requireUser, rateLimit } from "@/lib/http";

/** 내 정보 받기 (JSON 파일로) */
export const GET = route(async () => {
  const u = await requireUser();
  await rateLimit(`export:${u.id}`, 5, 3600);
  const data = await exportAccount(u.id);
  return new Response(JSON.stringify(data, null, 2), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="audest-my-data-${new Date().toISOString().slice(0, 10)}.json"`,
      "cache-control": "no-store",
    },
  });
});
