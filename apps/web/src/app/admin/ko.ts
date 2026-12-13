/** 관리자 화면의 코드값 → 한국어 (없으면 그대로 보여 준다) */
export const KO: Record<string, string> = {
  // 서버 종류
  MINECRAFT: "마인크래프트", DISCORD_BOT: "디스코드 봇", TELEGRAM_BOT: "텔레그램 봇", GAME: "게임", APP: "앱", DATABASE: "DB", LAVALINK: "Lavalink", VOICE: "음성", GENERAL: "VPS",
  // 백엔드
  PTERODACTYL: "Pterodactyl", LXC: "LXC (VPS)",
  // 주문 종류
  DOMAIN: "도메인 구매", NEW_SERVER: "서버 주문", RENEWAL: "서버 연장", UPGRADE: "플랜 변경", AI_CREDIT: "AI 크레딧", POINT_CHARGE: "포인트 충전", POOL: "서버 구매", POOL_RENEWAL: "서버 연장", POOL_UPGRADE: "서버 업그레이드",
  // 결제 방법
  BANK_TRANSFER: "계좌이체", GROBLE: "카드", CRYPTO: "코인", POINTS: "포인트", FREE: "무료",
  // 지급 종류
  SERVER_DAYS: "서버 기간", EXTRA_RESOURCE: "추가 리소스",
  // 공지 단계
  info: "안내", warning: "주의", danger: "긴급",
  // 관리자 영역
  all: "전체", billing: "결제", servers: "서버", support: "고객지원", discord: "디스코드", content: "콘텐츠", users: "유저", nodes: "노드", promo: "프로모션", settings: "설정",
  // 전원
  start: "켜기", restart: "재시작", stop: "끄기", kill: "강제 종료",
};
export const ko = (v: string) => KO[v] ?? v;
