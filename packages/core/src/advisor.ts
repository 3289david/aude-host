// AI 서버 상담: "친구 15명이랑 모드팩 하고 싶어요" 같은 말을 들으면 알맞은 서버 종류 · 크기 · 가격을 골라 준다.
// AI 는 종류와 크기만 고르고, 가격과 링크는 우리 요금표에서 다시 계산한다 (AI 가 가격을 지어내지 못하게). OpenRouter 만 쓴다.
import { chat, llmReady } from "./llm";
import { tiersFor } from "./tiers";
import { xmasUntil, XMAS_PERCENT, FIRST_SERVER_PERCENT, openUntil, OPEN_MAX_KRW } from "./events";

const KINDS = [
  { category: "MINECRAFT", name: "마인크래프트 서버" },
  { category: "DISCORD_BOT", name: "디스코드 봇" },
  { category: "APP", name: "웹사이트 · 앱 (Node.js · Python · Java)" },
  { category: "DATABASE", name: "데이터베이스 (MySQL · PostgreSQL · Redis)" },
] as const;
type Category = (typeof KINDS)[number]["category"];

function priceTable() {
  return KINDS.map((k) => `## ${k.name} (category: ${k.category})\n` + tiersFor(k.category).map((x) => `- memoryMb ${x.memoryMb}: ${x.name}, 한 달 ${x.priceKrw}원, 저장공간 ${x.diskMb / 1024}GB, ${x.fit}`).join("\n")).join("\n\n");
}

function system() {
  const sale = xmasUntil() ? `지금은 크리스마스 특가라 12월 25일까지 유료 서버가 ${XMAS_PERCENT}% 할인돼요.` : "";
  return `너는 서버 호스팅 Audest의 서버 상담 직원이야. 손님은 대부분 개발자가 아니야.
손님이 하고 싶은 일을 들으면, 아래 요금표에서 알맞은 서버를 골라 줘. 요금표에 없는 종류나 크기는 고르지 마.
- 무료는 마인크래프트 서버 1개(램 2GB, 친구 5명 정도) 또는 봇 · 웹 같은 작은 서버 2개(램 512MB) 중 하나야. 7일마다 연장 버튼. 바닐라로 5명 이하면 무료를 먼저 권해.
- 모드팩은 무거워: 모드 수와 인원에 따라 6~12GB. 플러그인 서버는 인원 5명당 약 1GB 에 기본 2GB.
- 디스코드 봇은 대부분 256MB~1GB 로 충분해. 음악 봇은 1.5GB 이상.
- 데이터베이스가 필요하면 따로 하나 더 골라 (봇 + DB 처럼 두 개).
- 처음 사는 유료 서버는 휴대폰 인증하면 ${FIRST_SERVER_PERCENT}% 할인돼요. ${sale}${openUntil() ? ` 지금은 체험 기간이라 2027년 1월 31일까지 가입하고 30일 ${OPEN_MAX_KRW.toLocaleString()}원 이하 서버를 첫 유료 서버로 사면 첫 30일이 무료예요 (휴대폰 인증 필요, 한 번만).` : ""}
- 가격 숫자는 적지 마. 가격은 화면이 요금표로 계산해서 보여 줘.
한국어 해요체로, 쉬운 말로. 도치법이나 명사로 끊는 문장 말고 평범한 완전한 문장으로 써.
JSON 하나로만 답해:
{"answer": "2~4문장 설명", "picks": [{"category": "MINECRAFT|DISCORD_BOT|APP|DATABASE", "memoryMb": 숫자, "free": true|false, "why": "한 문장"}], "tips": ["설치 · 설정 팁 0~3개"]}
picks 는 1~3개. 무료 마인크래프트를 권하면 category MINECRAFT, memoryMb 2048, free true.

요금표 (30일 가격):
${priceTable()}`;
}

export type AdvicePick = { category: Category; kind: string; memoryMb: number; plan: string; priceKrw: number; free: boolean; why: string; href: string };
export type Advice = { answer: string; picks: AdvicePick[]; tips: string[] };

export async function advise(question: string, history: { role: "user" | "assistant"; content: string }[] = []): Promise<Advice> {
  if (!llmReady()) throw new Error("AI 상담을 지금은 쓸 수 없어요. 잠시 뒤 다시 해 주세요.");
  const r = await chat({
    messages: [{ role: "system", content: system() }, ...history.slice(-6), { role: "user", content: question }],
    json: true, maxTokens: 900, temperature: 0.3,
  });
  let j: { answer?: unknown; picks?: unknown; tips?: unknown };
  try { j = JSON.parse(r.text.replace(/^```(json)?|```$/g, "").trim()); } catch { throw new Error("AI 가 답을 제대로 주지 않았어요. 다시 물어봐 주세요."); }
  const picks: AdvicePick[] = [];
  for (const p of Array.isArray(j.picks) ? j.picks.slice(0, 3) : []) {
    const kind = KINDS.find((k) => k.category === (p as { category?: string }).category);
    if (!kind) continue;
    const free = !!(p as { free?: boolean }).free && kind.category === "MINECRAFT";
    const want = Number((p as { memoryMb?: number }).memoryMb);
    const list = tiersFor(kind.category);
    // 요금표에 딱 맞는 크기, 없으면 그보다 큰 것 중 가장 작은 것
    const tier = list.find((x) => x.memoryMb === want) ?? list.find((x) => x.memoryMb >= want) ?? list[list.length - 1]!;
    picks.push({
      category: kind.category, kind: kind.name, free,
      memoryMb: free ? 2048 : tier.memoryMb, plan: free ? "무료" : tier.name, priceKrw: free ? 0 : tier.priceKrw,
      why: String((p as { why?: string }).why ?? "").slice(0, 200),
      href: free ? "/order?mode=free&line=MINECRAFT" : `/order?mode=pool&line=${kind.category}&ram=${tier.memoryMb / 1024}`,
    });
  }
  return {
    answer: String(j.answer ?? "").slice(0, 1200) || "알맞은 서버를 골라 봤어요.",
    picks,
    tips: (Array.isArray(j.tips) ? j.tips : []).slice(0, 3).map((x) => String(x).slice(0, 200)),
  };
}

