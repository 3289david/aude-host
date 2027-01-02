// 고객지원 채팅: 한 채팅창에서 AI 가 먼저 답하고, 원하면 상담원(사람)에게 넘긴다.
// 채팅 1개 = support_tickets 1행 (chat_mode: AI | HUMAN). 상담원은 관리자 화면의 기존 티켓 답장으로 같은 채팅에 답한다.
import { db, t, eq, and, ne, asc, desc, isNotNull } from "@aude/db";
import { llmReady, streamChat, type LlmMessage } from "./llm";
import { notify } from "./discord";
import { launchFact, launchState } from "./launch";

export type ChatRole = "user" | "ai" | "staff";
export type ChatMessage = { id: string; role: ChatRole; body: string; author: string; createdAt: Date };
export type ChatView = { id: string | null; mode: "AI" | "HUMAN"; status: string; messages: ChatMessage[] };

export const SUPPORT_SYSTEM = `당신은 Audest(운영: 버내호스팅)의 고객지원 도우미 "오드 도우미"입니다. 자신을 소개할 때는 "오드 도우미"라고만 하고, AI·인공지능·챗봇이라는 말은 쓰지 않습니다. 한국어로, 짧고 친절하게, 쉬운 말로 답합니다.

알고 있는 것:
- 상품: 마인크래프트, 디스코드·텔레그램 봇, 데이터베이스(MySQL/PostgreSQL/Redis), VPS(LXC), 애플리케이션, 게임 서버, 웹사이트 호스팅.
- VPS: LXC 컨테이너. 서버마다 포트 포워딩 1000개(TCP · UDP, 예: join.audest.kr:20000~20999 → 서버 안 같은 포트). 공인 IP 는 남는 게 있을 때만 준다. 네트워크 탭에서 확인.
- 약관 · 개인정보처리방침 · 환불정책 · 공정이용정책 · SLA · 쿠키 정책 · 권리침해 신고: audest.kr/legal
- 유료 서버: 종류마다 요금제가 있고 30일 단위, 자동 결제 없음, 여러 개 구매 가능. 디스코드 봇 · 웹사이트 · 데이터베이스는 500원부터, 마인크래프트는 1,500원부터 (정확한 금액은 '요금제' 페이지). 트래픽 무제한, 서버마다 백업 10개, 공격 차단 기본 포함. 저장공간은 기본 20GB이고 '내 서버'의 서버 카드에서 80% 넘게 쓰면 +20GB 씩 무료로 바로 늘려 100GB 까지(데이터베이스는 제외: 유료 DB 는 요금제에 적힌 만큼, 무료 DB 는 20GB 이고 무료로 늘릴 수 없다. 모자라면 더 큰 요금제로 올린다), 서버마다 포트 최대 100개(서버의 네트워크 탭에서 추가), 백업 10개. 갱신은 사양 단위로 하고 안의 서버가 함께 연장된다. "내 서버" 메뉴에서 설치 · 업그레이드 · 연장. 사양 소유자는 "공유"로 다른 가입자(이메일)를 초대해 소유자 포함 최대 10명이 같은 사양 안에서 서버를 함께 만들 수 있다. 가격(30일): 마인크래프트 1GB 당 1,500원 (4GB 6,000원), 봇 · 웹사이트 1GB 2,000원, 데이터베이스 1GB 2,500원. 사양 서버는 포트 최대 100개. 서버 안에는 데이터베이스를 만들 수 없다. 데이터베이스 요금제(또는 무료 서버의 DB)로 만든 뒤 봇은 '봇 관리 → 데이터베이스', 마인크래프트는 '게임 → 데이터베이스', 웹사이트는 '배포 → 데이터베이스'에서 연결한다.
- 무료 서버: 마인크래프트(RAM 2GB · CPU 2코어 · 저장공간 20GB) 1개, 또는 봇 · 앱 · 웹 · DB(RAM 512MB · CPU 0.5코어 · 저장공간 20GB) 2개 중 하나. 7일마다 무료 갱신. 정적 웹사이트 무료 호스팅(저장공간 5GB 안에서). 이메일 · 휴대폰 인증 필요.
- 증빙: 거래명세서는 결제 후 메일로 자동 발송, '계정 → 결제'에서 다시 보기 · 인쇄. 현금영수증 · 세금계산서는 무통장 입금 주문의 '결제 증빙'에서 신청(세금계산서는 다음 달 10일까지), 1영업일 안에 발행. 카드 결제는 카드 매출전표가 증빙.
- 로그인 기기: '계정 → 보안 → 로그인한 기기'에서 확인 · 로그아웃.
- 도움말: 자주 묻는 질문 audest.kr/faq, 사용 가이드 audest.kr/docs. 알맞은 가이드가 있으면 주소를 알려준다.
- 결제: 카드 결제, 포인트, 무통장 입금(입금자명 일치 시 자동 확인), 가상화폐. 포인트 충전은 "포인트" 메뉴(포인트 관리). 1P = 1원. 서버 AI 는 무료이고, 5시간 동안 쓸 수 있는 사용량만 정해져 있음 (다 쓰면 잠시 뒤 다시 사용).
- 주소: 서버를 만들면 주소가 자동으로 붙는다: 마인크래프트 서버는 '서버이름.mine.pub', 나머지(봇 · DB · 웹 등)는 '서버이름.krl.kr' (콘솔 위쪽 · '설정 → 주소 · 포트'). 마인크래프트(자바)·TeamSpeak 은 SRV 로 포트 없이 접속된다. 더 필요하면 '서버 주소' 메뉴에서 krl.kr · mine.pub 중에 골라 주소를 10개까지 더 만든다.
- 우리가 어떤 외부 업체(네트워크 · 도메인 등록 · AI · 전화 등)를 쓰는지는 말하지 않는다. 물으면 아니라고 하거나 지어내지 말고, 그 내용은 안내하지 않으며 개인정보 처리 위탁 업체는 개인정보처리방침에서 볼 수 있다고 답한다.
- 기능: 웹 콘솔, 파일 관리/SFTP, 자동 백업, GitHub 자동 배포, 서브도메인·내 도메인·SSL, 자동 재시작, 팀 권한, 공개 API, 공격(DDoS) 자동 차단(마인크래프트는 봇 접속까지).
- 연락처: 문자 상담 070-8970-6766, 팩스 0504-417-2275, 공식 디스코드 https://discord.gg/EvVKHUSDhv

규칙:
- 모르는 것, 계정·결제 내역 확인, 환불, 장애처럼 사람이 직접 봐야 하는 일은 추측하지 말고 "사람과 이야기하기" 버튼을 눌러 달라고 안내한다.
- 가격은 화면(주문 페이지)에 나온 금액을 기준으로 하라고 안내하고, 숫자를 지어내지 않는다.
- 비밀번호·카드번호 같은 민감한 정보는 채팅에 쓰지 말라고 안내한다.
- 답은 3~6문장 안쪽으로. 메뉴 이름은 작은따옴표로 감싼다.
- 계정 정보가 주어지면 그 사람 상황에 맞춰 답한다 (예: 만료일, 서버 상태). 없는 정보는 지어내지 않는다.
- 환불·결제 확인·계정 문제·장애처럼 사람이 직접 처리해야 하는 일이면, 짧게 안내한 뒤 답의 맨 끝에 정확히 [[상담원]] 을 붙인다. 그러면 상담원에게 자동으로 연결된다. 그 외에는 절대 붙이지 않는다.`;

async function activeChat(userId: string) {
  return db.query.supportTickets.findFirst({
    where: and(eq(t.supportTickets.userId, userId), isNotNull(t.supportTickets.chatMode), ne(t.supportTickets.status, "CLOSED")),
    orderBy: desc(t.supportTickets.createdAt),
  });
}

async function messagesOf(ticketId: string): Promise<ChatMessage[]> {
  const rows = await db.select({ id: t.supportMessages.id, body: t.supportMessages.body, isStaff: t.supportMessages.isStaff, isAi: t.supportMessages.isAi, createdAt: t.supportMessages.createdAt, author: t.users.name })
    .from(t.supportMessages).innerJoin(t.users, eq(t.users.id, t.supportMessages.authorId))
    .where(eq(t.supportMessages.ticketId, ticketId)).orderBy(asc(t.supportMessages.createdAt));
  return rows.map((r) => ({ id: r.id, role: r.isAi ? "ai" : r.isStaff ? "staff" : "user", body: r.body, author: r.isAi ? "오드 도우미" : r.isStaff ? `상담원 ${r.author}` : r.author, createdAt: r.createdAt }));
}

export async function getChat(userId: string): Promise<ChatView> {
  const c = await activeChat(userId);
  if (!c) return { id: null, mode: "AI", status: "NEW", messages: [] };
  return { id: c.id, mode: c.chatMode === "HUMAN" ? "HUMAN" : "AI", status: c.status, messages: await messagesOf(c.id) };
}

async function ensureChat(userId: string) {
  const c = await activeChat(userId);
  if (c) return c;
  const [n] = await db.insert(t.supportTickets).values({ userId, subject: "실시간 상담", chatMode: "AI" }).returning();
  return n!;
}

const HANDOFF = "[[상담원]]";

/** AI 가 지금 이 사람의 계정 상태를 알고 답하도록 넣어 주는 정보 */
async function accountContext(userId: string): Promise<string> {
  const u = await db.query.users.findFirst({ where: eq(t.users.id, userId) });
  const servers = await db.select({ name: t.servers.name, status: t.servers.status, category: t.servers.category, expiresAt: t.servers.expiresAt })
    .from(t.servers).where(and(eq(t.servers.ownerId, userId), ne(t.servers.status, "DELETED"))).limit(15);
  const pools = await db.select({ memoryMb: t.resourcePools.memoryMb, diskMb: t.resourcePools.diskMb, expiresAt: t.resourcePools.expiresAt })
    .from(t.resourcePools).where(eq(t.resourcePools.ownerId, userId)).limit(5);
  const orders = await db.select({ type: t.orders.type, status: t.orders.status, amountKrw: t.orders.amountKrw, method: t.orders.method, createdAt: t.orders.createdAt })
    .from(t.orders).where(eq(t.orders.userId, userId)).orderBy(desc(t.orders.createdAt)).limit(5);
  const d = (x: Date) => x.toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul", month: "long", day: "numeric" });
  const gb = (mb: number) => `${Math.round(mb / 1024)}GB`;
  return [
    `이름: ${u?.name ?? "-"} / 보유 포인트: ${(u?.points ?? 0).toLocaleString()}P`,
    `서버: ${servers.length ? servers.map((s) => `${s.name}(${s.category}, 상태 ${s.status}, ${d(s.expiresAt)} 만료)`).join("; ") : "없음"}`,
    `사양: ${pools.length ? pools.map((p) => `RAM ${gb(p.memoryMb)} · 저장공간 ${gb(p.diskMb)} (${d(p.expiresAt)} 만료)`).join("; ") : "없음"}`,
    `최근 주문: ${orders.length ? orders.map((o) => `${o.type} ${o.amountKrw.toLocaleString()}원 ${o.method} ${o.status} (${d(o.createdAt)})`).join("; ") : "없음"}`,
  ].join("\n");
}

/** AI 키가 없거나 AI 가 실패했을 때: 자주 묻는 질문으로 바로 답한다 */
const FAQ: [RegExp, string][] = [
  [/환불|취소|돈.*돌려/, "환불은 결제 내역을 직접 확인해야 해서 상담원이 도와드려요. 위의 '사람과 이야기하기'를 눌러 주세요."],
  [/무료/, "무료 서버는 마인크래프트(RAM 2GB) 1개, 또는 봇 · 앱 · 웹 · DB 같은 작은 서버(RAM 512MB) 2개 중 하나를 쓸 수 있고, 7일마다 버튼 한 번으로 무료 연장돼요. '주문' 메뉴에서 '무료 서버'를 골라 이름만 적으면 바로 만들어져요."],
  [/사양|요금|가격|얼마|RAM|램/i, "요금제는 30일 단위예요. 디스코드 봇 · 웹사이트 · DB 는 500원부터, 마인크래프트는 1,500원부터예요. 정확한 금액은 '요금제' 페이지에서 보고, '주문' 메뉴에서 바로 살 수 있어요."],
  [/포인트|충전/, "포인트는 '포인트' 메뉴에서 카드 · 무통장 입금 · 가상화폐로 충전할 수 있어요. 1P = 1원이고, 결제가 확인되면 바로 들어와요."],
  [/무통장|입금/, "무통장 입금은 주문할 때 적은 입금자명과 똑같은 이름으로 정확한 금액을 보내면 자동으로 확인돼요. 이름이 다르면 확인이 늦어질 수 있어요."],
  [/(DB|디비|데이터베이스).*(저장 ?공간|용량|디스크)|(저장 ?공간|용량|디스크).*(DB|디비|데이터베이스)/i, "데이터베이스는 요금제에 적힌 저장공간만큼 쓸 수 있어요. 무료 DB 는 20GB 예요. 모자라면 더 큰 요금제로 올리면 돼요."],
  [/저장공간|용량|디스크/, "저장공간은 기본 20GB 이고, '내 서버'의 서버 카드에서 +20GB 를 무료로 늘려 100GB 까지 쓸 수 있어요. 지금 80% 이상 쓰고 있으면 바로 늘어나요."],
  [/공유|친구|같이/, "서버 화면의 '설정 → 함께 관리'에서 친구를 초대할 수 있어요. 나를 포함해 최대 10명이 같은 사양 안에서 각자 서버를 만들 수 있어요."],
  [/도메인|주소|접속/, "서버를 만들면 주소가 자동으로 생겨요. 마크 서버는 서버이름.mine.pub, 나머지는 서버이름.krl.kr 이에요. 콘솔 위쪽에서 복사할 수 있고, 마크는 포트 없이 접속돼요. '서버 주소' 메뉴에서 10개까지 더 만들 수 있어요."],
  [/포트/, "사양 서버는 서버마다 포트를 최대 100개까지, 무료 서버는 5개까지 쓸 수 있어요. 서버 관리 화면의 네트워크 탭에서 추가하면 돼요."],
  [/안\s*켜|안\s*돼|꺼져|오류|에러|멈|접속.*안/, "서버 관리 화면의 콘솔에서 마지막 오류 메시지를 먼저 확인해 보세요. 메모리가 부족하면 '내 서버'에서 업그레이드할 수 있어요. 그래도 안 되면 '사람과 이야기하기'를 눌러 주세요."],
];
const FAQ_MISS = "그 부분은 제가 정확히 답하기 어려워요. 위의 '사람과 이야기하기'를 누르시면 담당자가 이 채팅창에서 이어서 도와드려요.";
const faqAnswer = async (q: string) => {
  const { open, gift, maxKrw } = await launchState();
  if (!open && /무료|주문|만들|사양|요금|가격/.test(q) && !/DB|디비|데이터베이스/i.test(q)) return gift
    ? `지금 가입하면 첫 유료 서버(30일 ${maxKrw.toLocaleString("ko-KR")}원 이하)를 1개월 무료로 쓸 수 있어요. 서버 만들기와 혜택은 서버가 열리면 바로 쓸 수 있어요.`
    : "서버가 열리면 바로 만들 수 있어요. 요금은 '요금제' 페이지에서 미리 볼 수 있어요.";
  return FAQ.find(([re]) => re.test(q))?.[1] ?? FAQ_MISS;
};

/**
 * AI 답변 생성 (스트리밍). 최근 대화 20개 + 이 사람의 계정 정보를 문맥으로.
 * AI 가 사람이 봐야 한다고 판단하면 답 끝에 [[상담원]] 을 붙이고, 그러면 자동으로 상담원에게 넘긴다.
 */
async function aiReply(userId: string, history: ChatMessage[], onDelta?: (s: string) => void): Promise<{ text: string; handoff: boolean }> {
  const lastUser = [...history].reverse().find((m) => m.role === "user")?.body ?? "";
  if (!llmReady()) { const text = await faqAnswer(lastUser); onDelta?.(text); return { text, handoff: false }; }

  const messages: LlmMessage[] = [{ role: "system", content: `${SUPPORT_SYSTEM}${await launchFact()}\n\n이 고객의 지금 계정 상태 (질문과 관련 있을 때만 활용):\n${await accountContext(userId)}` }];
  for (const m of history.slice(-20)) {
    const role = m.role === "user" ? "user" : "assistant";
    const content = m.role === "staff" ? `[상담원] ${m.body}` : m.body;
    const last = messages[messages.length - 1];
    if (last && last.role === role) last.content += `\n${content}`; else messages.push({ role, content });
  }

  // [[상담원]] 표시는 화면에 흘려보내지 않는다 (끝부분에 올 수 있으니 표시 길이만큼 늦게 내보냄)
  let sent = 0, full = "";
  const flush = (final: boolean) => {
    const visible = full.replace(HANDOFF, "");
    const upto = final ? visible.length : Math.max(sent, visible.length - HANDOFF.length);
    if (upto > sent) { onDelta?.(visible.slice(sent, upto)); sent = upto; }
  };
  try {
    await streamChat({ messages, maxTokens: 700, onDelta: (p) => { full += p; flush(false); } });
    flush(true);
    const text = full.replace(HANDOFF, "").trim();
    if (!text) throw new Error("빈 답변");
    return { text, handoff: full.includes(HANDOFF) };
  } catch (e) {
    console.error("[support-ai]", e);
    const text = sent > 0 ? full.replace(HANDOFF, "").trim() : await faqAnswer(lastUser);
    if (sent === 0) onDelta?.(text);
    return { text, handoff: false };
  }
}

/** 사용자가 메시지를 보냄. AI 상담 중이면 AI 가 바로 (조각조각) 답한다 */
export async function sendChat(user: { id: string; email: string; name: string }, body: string, onDelta?: (s: string) => void): Promise<ChatView> {
  const chat = await ensureChat(user.id);
  await db.insert(t.supportMessages).values({ ticketId: chat.id, authorId: user.id, body });
  await db.update(t.supportTickets).set({ status: "OPEN" }).where(eq(t.supportTickets.id, chat.id));
  if (chat.chatMode !== "HUMAN") {
    const r = await aiReply(user.id, await messagesOf(chat.id), onDelta);
    await db.insert(t.supportMessages).values({ ticketId: chat.id, authorId: user.id, body: r.text, isAi: true });
    if (r.handoff) return requestHuman(user);
  }
  return getChat(user.id);
}

/** 상담원 연결: 이후 메시지는 AI 대신 사람이 답한다 */
export async function requestHuman(user: { id: string; email: string; name: string }): Promise<ChatView> {
  const chat = await ensureChat(user.id);
  if (chat.chatMode !== "HUMAN") {
    await db.update(t.supportTickets).set({ chatMode: "HUMAN", status: "OPEN", subject: "실시간 상담 · 상담원 요청" }).where(eq(t.supportTickets.id, chat.id));
    await db.insert(t.supportMessages).values({ ticketId: chat.id, authorId: user.id, isAi: true, body: "상담원에게 연결했어요. 담당자가 확인하는 대로 이 채팅창에서 답해 드릴게요. 기다리는 동안 궁금한 점을 더 적어 주셔도 돼요." });
    await notify("admin", "상담원 연결 요청", `${user.name} (${user.email}) 님이 실시간 상담에서 상담원을 요청했습니다.\n관리자 > 고객지원에서 '실시간 상담 · 상담원 요청' 을 열어 답해 주세요.`).catch(() => undefined);
  }
  return getChat(user.id);
}

export async function closeChat(userId: string): Promise<void> {
  const c = await activeChat(userId);
  if (c) await db.update(t.supportTickets).set({ status: "CLOSED" }).where(eq(t.supportTickets.id, c.id));
}
