// 상품 라인 정의 (가격은 DB plans 에서 관리자가 설정)
/** 디스코드 봇에서 고를 수 있는 언어는 이 네 가지뿐 */
export const BOT_VARIANTS = ["java", "nodejs", "python", "rust"];
export type Category = "MINECRAFT" | "DISCORD_BOT" | "TELEGRAM_BOT" | "GAME" | "APP" | "DATABASE" | "LAVALINK" | "VOICE" | "GENERAL";

export type ProductLine = {
  category: Category;
  slug: string;
  title: string;
  tagline: string;
  features: string[];
  variants: { id: string; label: string }[];
};

export const PRODUCT_LINES: ProductLine[] = [
  {
    category: "MINECRAFT", slug: "minecraft", title: "Minecraft Hosting", tagline: "Java / Bedrock",
    features: ["Java / Bedrock", "Paper / Purpur / Spigot", "Forge / Fabric / NeoForge", "모드팩 자동 설치", "플러그인 관리"],
    variants: [
      { id: "paper", label: "Paper" }, { id: "purpur", label: "Purpur" }, { id: "spigot", label: "Spigot" },
      { id: "vanilla", label: "Vanilla" }, { id: "forge", label: "Forge" }, { id: "fabric", label: "Fabric" },
      { id: "neoforge", label: "NeoForge" }, { id: "modpack", label: "모드팩 (Modrinth)" }, { id: "bedrock", label: "Bedrock" },
    ],
  },
  {
    category: "DISCORD_BOT", slug: "discord-bot", title: "Discord Bot Hosting", tagline: "24시간 실행",
    features: ["Java / Node.js / Python / Rust", "24시간 실행", "GitHub 연동", "자동 재시작", "콘솔 및 로그"],
    variants: [{ id: "java", label: "Java" }, { id: "nodejs", label: "Node.js" }, { id: "python", label: "Python" }, { id: "rust", label: "Rust" }],
  },
  {
    category: "TELEGRAM_BOT", slug: "telegram-bot", title: "Telegram Bot Hosting", tagline: "Webhook / Polling",
    features: ["Node.js / Python", "Webhook / Polling", "토큰 관리", "자동 배포", "로그 및 모니터링"],
    variants: [{ id: "nodejs", label: "Node.js" }, { id: "python", label: "Python" }],
  },
  {
    category: "GAME", slug: "games", title: "Other Game Hosting", tagline: "Terraria, Valheim 외",
    features: ["Terraria", "Valheim", "Project Zomboid", "Don't Starve Together", "Factorio"],
    variants: [
      { id: "terraria", label: "Terraria" }, { id: "valheim", label: "Valheim" }, { id: "project-zomboid", label: "Project Zomboid" },
      { id: "dst", label: "Don't Starve Together" }, { id: "factorio", label: "Factorio" },
    ],
  },
  {
    category: "APP", slug: "apps", title: "앱", tagline: "Node.js · Python · Java",
    features: ["Node.js", "Python", "Java", "24시간 실행", "자동 재시작"],
    variants: [{ id: "nodejs", label: "Node.js" }, { id: "python", label: "Python" }, { id: "java", label: "Java" }],
  },
  {
    category: "DATABASE", slug: "database", title: "Database Hosting", tagline: "MySQL, PostgreSQL, Redis",
    features: ["MySQL", "PostgreSQL", "Redis"],
    variants: [{ id: "mysql", label: "MySQL" }, { id: "postgresql", label: "PostgreSQL" }, { id: "redis", label: "Redis" }],
  },
  {
    category: "LAVALINK", slug: "lavalink", title: "Lavalink Hosting", tagline: "음악 봇용 노드",
    features: ["Lavalink v4", "플러그인 지원", "Discord 음악 봇"],
    variants: [{ id: "lavalink", label: "Lavalink" }],
  },
  {
    category: "VOICE", slug: "teamspeak", title: "TeamSpeak Hosting", tagline: "음성 서버",
    features: ["TeamSpeak 3", "권한 키 제공", "슬롯 설정"],
    variants: [{ id: "teamspeak", label: "TeamSpeak 3" }],
  },
  {
    category: "GENERAL", slug: "vps", title: "VPS (LXC)", tagline: "루트 권한 리눅스",
    features: ["OS 수준 가상화", "SSH 접속", "cgroup 리소스 보장", "rootfs 스냅샷 백업"],
    variants: [{ id: "ubuntu", label: "Ubuntu" }, { id: "debian", label: "Debian" }],
  },
];

export function lineFor(category: Category) {
  return PRODUCT_LINES.find((l) => l.category === category);
}

/** 사용자 지정 Docker 이미지 허용 형식: registry/namespace/name:tag */
export const DOCKER_IMAGE_RE = /^(?:[a-z0-9.-]+(?::\d+)?\/)?[a-z0-9]+(?:[._-][a-z0-9]+)*(?:\/[a-z0-9]+(?:[._-][a-z0-9]+)*)*(?::[\w][\w.-]{0,127})?(?:@sha256:[a-f0-9]{64})?$/;
