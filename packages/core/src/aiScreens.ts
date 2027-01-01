// AI 가 단추로 열어 줄 수 있는 화면 (AI 와 화면이 같이 쓴다). 비밀번호 · 결제처럼 사람이 직접 해야 하는 일에 쓴다
export type AiKind = "mc" | "bot" | "sql" | "redis" | "app";
export type AiScreen = { label: string; main: string; sub?: string; on?: AiKind[] };

export const AI_SCREENS: Record<string, AiScreen> = {
  console: { label: "콘솔", main: "console" },
  files: { label: "파일", main: "files" },
  backups: { label: "백업", main: "backups" },
  team: { label: "함께 관리", main: "settings", sub: "team" },
  billing: { label: "기간 · 연장 · 삭제 · 재설치", main: "settings", sub: "billing" },
  automation: { label: "자동화", main: "settings", sub: "automation" },
  general: { label: "기본 설정", main: "settings", sub: "general" },
  address: { label: "주소", main: "settings", sub: "network", on: ["mc", "app", "sql", "redis"] },
  plugins: { label: "플러그인", main: "plugins", on: ["mc"] },
  players: { label: "플레이어", main: "players", on: ["mc"] },
  version: { label: "마인크래프트 버전", main: "game", sub: "version", on: ["mc"] },
  rules: { label: "게임 규칙", main: "game", sub: "rules", on: ["mc"] },
  intro: { label: "서버 소개 · 아이콘", main: "game", sub: "motd", on: ["mc"] },
  map: { label: "실시간 지도", main: "game", sub: "map", on: ["mc"] },
  discord: { label: "디스코드 연결", main: "game", sub: "discord", on: ["mc"] },
  eula: { label: "마인크래프트 약관 동의", main: "eula", on: ["mc"] },
  bot_token: { label: "봇 토큰 넣기", main: "bot", sub: "status", on: ["bot"] },
  bot_env: { label: "환경변수", main: "bot", sub: "env", on: ["bot"] },
  bot_invite: { label: "봇 초대하기", main: "bot", sub: "invite", on: ["bot"] },
  bot_db: { label: "데이터베이스 연결", main: "bot", sub: "databases", on: ["bot"] },
  mc_db: { label: "데이터베이스 연결", main: "game", sub: "databases", on: ["mc"] },
  app_db: { label: "데이터베이스 연결", main: "settings", sub: "databases", on: ["app"] },
  github: { label: "GitHub 연결", main: "deploy", sub: "deploy", on: ["bot", "app"] },
  env: { label: "환경변수", main: "settings", sub: "env", on: ["app"] },
  db_connect: { label: "데이터베이스 주소 · 비밀번호", main: "db", sub: "connect", on: ["sql", "redis"] },
  db_data: { label: "저장된 데이터", main: "db", sub: "data", on: ["sql", "redis"] },
};
export const screensFor = (kind: AiKind) => Object.entries(AI_SCREENS).filter(([, x]) => !x.on || x.on.includes(kind));
