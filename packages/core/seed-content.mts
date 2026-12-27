// 기본 내용을 넣는다: 서버 종류(템플릿) · 무료 요금제 · 공식 링크 · 디스코드 규칙 · 사이트 설정.
// 웹이 켜질 때마다 불려서(docker-compose) 새 DB(데모 · 새 설치)에도 화면이 비지 않는다.
// 없는 것만 넣는다. 관리자가 바꾼 값은 그대로 둔다. 회원 · 주문 · 후기 같은 기록은 넣지 않는다.
//   npx tsx packages/core/seed-content.mts
import { db, t, eq, and } from "@aude/db";
import { COMPANY } from "./src/company";
import { appUrl, docsUrl, statusUrl } from "./src/env";

type Cat = typeof t.eggs.$inferInsert.category;
// 게임 패널(Pterodactyl)이 있으면 그쪽, 없으면 이 서버의 LXC 컨테이너로 만든다
const ptero = !!process.env.PTERO_URL;
const backend = ptero ? "PTERODACTYL" as const : "LXC" as const;
let added = 0;

// ── 서버 종류 (LXC 템플릿). 게임 패널 템플릿은 관리자 화면에서 가져온다 ──
async function egg(name: string, category: Cat, variant: string, description: string) {
  const cur = await db.query.eggs.findFirst({ where: and(eq(t.eggs.category, category), eq(t.eggs.variant, variant)) });
  if (cur) return cur.id;
  const [r] = await db.insert(t.eggs).values({ name, category, variant, description, lxcImage: "ubuntu:24.04", enabled: true }).returning({ id: t.eggs.id });
  added++;
  return r!.id;
}
const eggs: Partial<Record<Cat, string>> = {};
if (!ptero) {
  eggs.DISCORD_BOT = await egg("디스코드 봇 (Node.js)", "DISCORD_BOT", "nodejs", "Node.js 로 만든 봇을 24시간 켜 둬요.");
  await egg("디스코드 봇 (Python)", "DISCORD_BOT", "python", "Python 으로 만든 봇을 24시간 켜 둬요.");
  eggs.TELEGRAM_BOT = await egg("텔레그램 봇", "TELEGRAM_BOT", "nodejs", "텔레그램 봇을 24시간 켜 둬요.");
  eggs.APP = await egg("웹 · 앱 (Node.js)", "APP", "nodejs", "웹사이트나 앱 서버를 올려요.");
  eggs.DATABASE = await egg("데이터베이스 (Ubuntu)", "DATABASE", "ubuntu", "MySQL · PostgreSQL · Redis 를 직접 설치해 써요.");
  eggs.GENERAL = await egg("Ubuntu 24.04", "GENERAL", "ubuntu", "빈 Ubuntu 24.04 서버예요.");
} else {
  for (const c of ["MINECRAFT", "DISCORD_BOT", "APP", "DATABASE"] as Cat[]) {
    const e = await db.query.eggs.findFirst({ where: and(eq(t.eggs.category, c), eq(t.eggs.enabled, true)) });
    if (e) eggs[c] = e.id;
  }
}

// ── 무료 요금제: 마크 1개(2GB · 2코어 · 20GB) 또는 작은 서버 2개(512MB · 0.5코어 · 20GB) ──
async function freePlan(slug: string, category: Cat, memoryMb: number, cpuPercent: number) {
  const cur = await db.query.plans.findFirst({ where: eq(t.plans.slug, slug) });
  if (cur) {
    // 게임 패널이 없는 설치(데모 · LXC 만)에서는 게임 패널용 무료 요금제로 서버를 만들 수 없다: 이 서버(LXC)로 바꾸고, 템플릿이 없으면 숨긴다
    if (!ptero && cur.backend === "PTERODACTYL") {
      if (eggs[category]) { await db.update(t.plans).set({ backend: "LXC", eggId: eggs[category] }).where(eq(t.plans.id, cur.id)); added++; }
      else if (cur.active) { await db.update(t.plans).set({ active: false }).where(eq(t.plans.id, cur.id)); added++; }
    } else if (!cur.eggId && eggs[category]) {
      // 비어 있는 기본 템플릿만 채운다 (템플릿 없이 만들면 실패해서)
      await db.update(t.plans).set({ eggId: eggs[category] }).where(eq(t.plans.id, cur.id)); added++;
    }
    return;
  }
  // 템플릿이 없는 종류는 만들 수 없으니 넣지 않는다
  if (!eggs[category]) return;
  await db.insert(t.plans).values({ slug, name: "무료", category, backend, memoryMb, diskMb: 20480, cpuPercent, priceKrw: 0, isFree: true, active: true, sortOrder: 0, eggId: eggs[category], backups: 3, allocations: category === "MINECRAFT" ? 2 : 1 });
  added++;
}
await freePlan("free-minecraft", "MINECRAFT", 2048, 200);
await freePlan("free-discord_bot", "DISCORD_BOT", 512, 50);
await freePlan("free-app", "APP", 512, 50);
await freePlan("free-database", "DATABASE", 512, 50);
// 예전 설치 스크립트의 아주 작은 무료 요금제(256MB)는 지금 무료 정책과 달라서 숨긴다 (만든 서버는 그대로)
for (const slug of ["tiny-bot-free", "tiny-vps-free"]) {
  const p = await db.query.plans.findFirst({ where: eq(t.plans.slug, slug) });
  if (p?.active && (await db.query.plans.findFirst({ where: and(eq(t.plans.category, p.category), eq(t.plans.isFree, true), eq(t.plans.active, true), eq(t.plans.memoryMb, 512)) }))) {
    await db.update(t.plans).set({ active: false }).where(eq(t.plans.id, p.id));
  }
}

// ── 공식 링크 (디스코드 링크 패널 · /링크트리) ──
if (!(await db.select({ id: t.linktreeLinks.id }).from(t.linktreeLinks).limit(1)).length) {
  await db.insert(t.linktreeLinks).values([
    { label: "웹사이트", url: appUrl("/").replace(/\/$/, ""), sortOrder: 0 },
    { label: "공식 디스코드", url: COMPANY.discord, sortOrder: 1 },
    { label: "사용 가이드", url: docsUrl("/"), sortOrder: 2 },
    { label: "서비스 상태", url: statusUrl("/"), sortOrder: 3 },
    { label: "블로그", url: appUrl("/blog"), sortOrder: 4 },
  ]);
  added++;
}

// ── 디스코드 규칙 (안내 패널에 보인다) ──
if (!(await db.query.discordConfig.findFirst({ where: eq(t.discordConfig.key, "rulesText") }))) {
  await db.insert(t.discordConfig).values({ key: "rulesText", value: [
    "1. 서로 존중해요. 욕설 · 비하 · 괴롭힘은 안 돼요.",
    "2. 광고 · 도배 · 다른 호스팅 홍보는 안 돼요.",
    "3. 개인정보(전화번호 · 주소 · 비밀번호)는 올리지 마세요.",
    "4. 불법 프로그램 · 해킹 · 공격 이야기는 안 돼요.",
    "5. 결제 · 계정 문제는 문의 열기로 알려 주세요.",
  ].join("\n") });
  added++;
}

// ── 사이트 설정 기본값 ──
await db.insert(t.siteSettings).values({ key: "promo.liveStats", value: { on: false } }).onConflictDoNothing();

console.log(`[seed] 기본 내용 ${added}개를 넣었어요 (${backend})`);
process.exit(0);
