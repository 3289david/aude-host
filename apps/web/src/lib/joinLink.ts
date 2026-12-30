import "server-only";
import { db, t, sql } from "@aude/db";
import { bad } from "./http";

/** 화이트리스트 링크의 서버 (꺼 두었거나 없는 링크는 막는다) */
export async function serverOfJoin(token: string) {
  const [s] = await db.select().from(t.servers).where(sql`${t.servers.features}->'join'->>'token' = ${token} and ${t.servers.status} = 'ACTIVE'`).limit(1);
  if (!s || !s.features.join?.on) throw bad("이 링크는 지금 쓸 수 없어요.");
  return s;
}
