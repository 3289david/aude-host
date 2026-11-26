// 사용법: DATABASE_URL=... npx tsx scripts/make-admin.mts you@example.com
import { db, t, eq, sql } from "@aude/db";

const email = process.argv[2]?.toLowerCase();
if (!email) { console.error("이메일을 인자로 주세요."); process.exit(1); }
const r = await db.update(t.users).set({ role: "ADMIN", emailVerifiedAt: sql`coalesce(${t.users.emailVerifiedAt}, now())` }).where(eq(t.users.email, email)).returning({ id: t.users.id });
console.log(r.length ? `${email} 을(를) 관리자로 지정했습니다.` : "해당 이메일의 사용자가 없습니다. 먼저 웹에서 가입하세요.");
process.exit(0);
