// 알려진 로봇 목록. 화면에서도 쓰므로 다른 것을 불러오지 않는다.
export type BotGroup = "search" | "train" | "answer" | "tool";
/** ua: User-Agent 에 들어 있는 글자. 자기 이름을 밝히는 로봇만 넣는다 */
export type Bot = { id: string; name: string; ua: string; group: BotGroup };
export const BOT_GROUPS: [BotGroup, string, string][] = [
  ["search", "검색", "막으면 그 검색에 나오지 않아요."], ["train", "AI 학습", "글과 그림을 모아 AI를 가르쳐요."],
  ["answer", "AI 검색과 비서", "사람이 AI에게 물을 때 찾아와요."], ["tool", "분석 도구", "링크와 검색어를 조사해요."],
];
export const BOTS: Bot[] = [
  { id: "google", name: "구글", ua: "Googlebot", group: "search" }, { id: "naver", name: "네이버", ua: "Yeti/", group: "search" }, { id: "daum", name: "다음", ua: "Daum/", group: "search" }, { id: "bing", name: "빙", ua: "bingbot", group: "search" }, { id: "yandex", name: "얀덱스", ua: "YandexBot", group: "search" }, { id: "baidu", name: "바이두", ua: "Baiduspider", group: "search" },
  { id: "gptbot", name: "OpenAI", ua: "GPTBot", group: "train" }, { id: "claudebot", name: "Anthropic", ua: "ClaudeBot", group: "train" }, { id: "meta", name: "Meta", ua: "meta-externalagent", group: "train" }, { id: "bytespider", name: "ByteDance", ua: "Bytespider", group: "train" }, { id: "ccbot", name: "Common Crawl", ua: "CCBot", group: "train" }, { id: "amazon", name: "Amazon", ua: "Amazonbot", group: "train" },
  { id: "oaisearch", name: "ChatGPT 검색", ua: "OAI-SearchBot", group: "answer" }, { id: "chatgpt", name: "ChatGPT 사용자", ua: "ChatGPT-User", group: "answer" }, { id: "claudesearch", name: "Claude 검색", ua: "Claude-SearchBot", group: "answer" }, { id: "claudeuser", name: "Claude 사용자", ua: "Claude-User", group: "answer" }, { id: "perplexity", name: "Perplexity", ua: "PerplexityBot", group: "answer" },
  { id: "ahrefs", name: "Ahrefs", ua: "AhrefsBot", group: "tool" }, { id: "semrush", name: "Semrush", ua: "SemrushBot", group: "tool" }, { id: "majestic", name: "Majestic", ua: "MJ12bot", group: "tool" }, { id: "moz", name: "Moz", ua: "DotBot", group: "tool" },
];
/** 이 User-Agent 가 어떤 로봇인지 */
export const isBot = (ua: string): string | null => { const u = ua.toLowerCase(); return BOTS.find((b) => u.includes(b.ua.toLowerCase()))?.id ?? null; };
/** 방화벽 식. 대소문자를 가리지 않는다 */
export const botExpr = (ids: string[]) => BOTS.filter((b) => ids.includes(b.id)).map((b) => `lower(http.user_agent) contains "${b.ua.toLowerCase()}"`).join(" or ");
