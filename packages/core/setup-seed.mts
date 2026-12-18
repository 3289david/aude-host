// 처음 설치할 때 한 번 넣는 기본 데이터 (deploy/install.sh 가 web 컨테이너 안에서 부른다)
//  - 관리자 계정 (이메일 · 휴대폰 인증 끝난 상태)
//  - 이 서버의 LXC 노드 (서버 만들기)
//  - 아주 작은 서버 템플릿과 요금제 (무료 봇 · 무료 VPS · 유료 VPS)
// 다시 실행해도 겹치지 않는다 (이름 · slug · 이메일로 찾아서 고친다)
import { db, t, eq } from "@aude/db";
import { hashPassword } from "./src/security";

const E = process.env;
const need = (k: string) => { const v = E[k]?.trim(); if (!v) throw new Error(`${k} 가 필요해요.`); return v; };

const adminEmail = need("SEED_ADMIN_EMAIL").toLowerCase();
const adminPassword = need("SEED_ADMIN_PASSWORD");

// 관리자
const found = await db.query.users.findFirst({ where: eq(t.users.email, adminEmail) });
if (found) {
  await db.update(t.users).set({ role: "ADMIN", emailVerifiedAt: found.emailVerifiedAt ?? new Date(), phoneVerifiedAt: found.phoneVerifiedAt ?? new Date() }).where(eq(t.users.id, found.id));
} else {
  await db.insert(t.users).values({ email: adminEmail, name: "관리자", passwordHash: hashPassword(adminPassword), role: "ADMIN", emailVerifiedAt: new Date(), phoneVerifiedAt: new Date() } as typeof t.users.$inferInsert);
}

// 이 서버의 LXC 노드
const nodeName = E.SEED_NODE_NAME?.trim() || "seoul-1";
const nodeRow = {
  name: nodeName,
  location: E.SEED_NODE_LOCATION?.trim() || "서울",
  backend: "LXC" as const,
  agentUrl: need("SEED_AGENT_URL"),
  agentSecret: need("SEED_AGENT_SECRET"),
  publicIp: need("SEED_PUBLIC_IP"),
  publicHost: E.SEED_PUBLIC_HOST?.trim() || null,
  memoryMb: Number(need("SEED_NODE_MEMORY_MB")),
  diskMb: Number(need("SEED_NODE_DISK_MB")),
  cpuPercent: Number(need("SEED_NODE_CPU_PERCENT")),
};
const node = await db.query.nodes.findFirst({ where: eq(t.nodes.name, nodeName) });
if (node) await db.update(t.nodes).set(nodeRow).where(eq(t.nodes.id, node.id));
else await db.insert(t.nodes).values(nodeRow);

// 서버 템플릿 (LXC 이미지)
async function egg(name: string, category: typeof t.eggs.$inferInsert.category, variant: string, description: string) {
  const cur = await db.query.eggs.findFirst({ where: eq(t.eggs.name, name) });
  const row = { name, category, variant, description, lxcImage: "ubuntu:24.04", enabled: true };
  if (cur) { await db.update(t.eggs).set(row).where(eq(t.eggs.id, cur.id)); return cur.id; }
  const [r] = await db.insert(t.eggs).values(row).returning({ id: t.eggs.id });
  return r!.id;
}
const botEgg = await egg("디스코드 봇 (Ubuntu)", "DISCORD_BOT", "nodejs", "Ubuntu 24.04 에 봇 코드를 올려 24시간 켜 둬요.");
const vpsEgg = await egg("Ubuntu 24.04", "GENERAL", "ubuntu", "빈 Ubuntu 24.04 서버예요.");

// 아주 작은 요금제
async function plan(slug: string, p: Omit<typeof t.plans.$inferInsert, "slug" | "backend">) {
  const cur = await db.query.plans.findFirst({ where: eq(t.plans.slug, slug) });
  const row = { ...p, slug, backend: "LXC" as const, active: true };
  if (cur) await db.update(t.plans).set(row).where(eq(t.plans.id, cur.id));
  else await db.insert(t.plans).values(row);
}
await plan("tiny-bot-free", { name: "봇 (무료)", category: "DISCORD_BOT", memoryMb: 256, diskMb: 1024, cpuPercent: 25, priceKrw: 0, isFree: true, sortOrder: 1, eggId: botEgg, backups: 2 });
await plan("tiny-vps-free", { name: "VPS (무료)", category: "GENERAL", memoryMb: 256, diskMb: 1536, cpuPercent: 25, priceKrw: 0, isFree: true, sortOrder: 2, eggId: vpsEgg, backups: 2 });
await plan("tiny-vps-512", { name: "VPS 512MB", category: "GENERAL", memoryMb: 512, diskMb: 3072, cpuPercent: 50, priceKrw: 1500, isFree: false, sortOrder: 3, eggId: vpsEgg, backups: 3 });

console.log(`기본 데이터를 넣었어요: 관리자 ${adminEmail}, 노드 ${nodeName}`);
process.exit(0);
