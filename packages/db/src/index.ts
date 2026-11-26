import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

type Db = PostgresJsDatabase<typeof schema>;
const g = globalThis as unknown as { __audeDb?: Db; __audeSql?: postgres.Sql };

function getDb(): Db {
  if (g.__audeDb) return g.__audeDb;
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL 환경변수가 설정되지 않았습니다.");
  g.__audeSql = postgres(url, { max: Number(process.env.DB_POOL_SIZE ?? 10) });
  g.__audeDb = drizzle(g.__audeSql, { schema });
  return g.__audeDb;
}

// 처음 사용할 때 연결 (빌드 시 DATABASE_URL 없어도 import 가능)
export const db: Db = new Proxy({} as Db, {
  get(_t, prop) {
    const real = getDb() as unknown as Record<string | symbol, unknown>;
    const v = real[prop];
    return typeof v === "function" ? (v as Function).bind(real) : v;
  },
});
export type DB = Db;

export * as t from "./schema";
export * from "drizzle-orm";
