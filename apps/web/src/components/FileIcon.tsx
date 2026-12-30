// 파일 · 폴더 아이콘 (SVG). 이름과 확장자를 보고 맞는 모양 · 색을 고른다
type Kind = { color: string; mark: React.ReactNode };

/** 이름이 알려진 폴더: 색과 안쪽 그림 */
const FOLDERS: Record<string, Kind> = {
  plugins: { color: "#8b6bff", mark: <path d="M10 13h2v-1.5a1.5 1.5 0 1 1 3 0V13h2v3h-1.5a1.5 1.5 0 1 0 0 3H17v2h-7z" /> },
  mods: { color: "#f59e0b", mark: <path d="M13.5 11.5 17 13.5v4l-3.5 2-3.5-2v-4z" /> },
  world: { color: "#22c55e", mark: <><circle cx="13.5" cy="16" r="4" fill="none" strokeWidth="1.4" stroke="currentColor" /><path d="M9.5 16h8M13.5 12c1.6 2.4 1.6 5.6 0 8M13.5 12c-1.6 2.4-1.6 5.6 0 8" fill="none" strokeWidth="1.1" stroke="currentColor" /></> },
  world_nether: { color: "#ef4444", mark: <path d="M13.5 11c2 2 3 3.4 3 5a3 3 0 0 1-6 0c0-1 .5-1.8 1.2-2.4.2 1 .8 1.6 1.4 1.6 0-1.6-.3-2.8.4-4.2z" /> },
  world_the_end: { color: "#a855f7", mark: <ellipse cx="13.5" cy="16" rx="3.5" ry="2.4" /> },
  logs: { color: "#64748b", mark: <path d="M10 12.5h7M10 15h7M10 17.5h5" fill="none" strokeWidth="1.4" stroke="currentColor" strokeLinecap="round" /> },
  config: { color: "#0ea5e9", mark: <><circle cx="13.5" cy="16" r="1.6" /><path d="M13.5 11.5v1.5M13.5 19v1.5M9 16h1.5M16.5 16H18M10.4 12.9l1 1M15.6 18.1l1 1M10.4 19.1l1-1M15.6 13.9l1-1" fill="none" strokeWidth="1.3" stroke="currentColor" strokeLinecap="round" /></> },
  cache: { color: "#475569", mark: <path d="M13.5 11.5a4.5 4.5 0 1 0 4.5 4.5h-4.5z" /> },
  libraries: { color: "#475569", mark: <path d="M10 12h2v8h-2zM13 12h2v8h-2zM16 12.6l1.8-.4 1.6 7.6-1.8.4z" /> },
  node_modules: { color: "#16a34a", mark: <path d="M13.5 11.5 17.5 13.8v4.4l-4 2.3-4-2.3v-4.4z" fill="none" strokeWidth="1.4" stroke="currentColor" /> },
  src: { color: "#3b82f6", mark: <path d="m11.5 13.5-2.5 2.5 2.5 2.5M15.5 13.5 18 16l-2.5 2.5" fill="none" strokeWidth="1.5" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" /> },
  backups: { color: "#14b8a6", mark: <path d="M13.5 11.5a4.5 4.5 0 1 1-4.2 2.9M9 11.8v2.8h2.8" fill="none" strokeWidth="1.4" stroke="currentColor" strokeLinecap="round" /> },
  ".git": { color: "#f97316", mark: <><circle cx="11" cy="13" r="1.3" /><circle cx="11" cy="19" r="1.3" /><circle cx="16" cy="15" r="1.3" /><path d="M11 14.3v3.4M11 16.5c2.5 0 4-.2 5-1.5" fill="none" strokeWidth="1.2" stroke="currentColor" /></> },
};

/** 하위 폴더: 색과 24칸 선 그림 (폴더 안쪽에 작게) */
const SUB: [RegExp, string, string][] = [
  [/^region$/i, "#22c55e", "M3 19 9 8l4 7 2.5-4L21 19z"],
  [/^(DIM-1|the_nether)$/i, "#ef4444", "M12 3c4 4 6 6.5 6 10a6 6 0 0 1-12 0c0-2 1-3.5 2.5-5 .3 2 1.5 3 2.5 3 .5-3-.5-5 1-8z"],
  [/^(DIM1|the_end)$/i, "#a855f7", "M2 12s4-6 10-6 10 6 10 6-4 6-10 6S2 12 2 12zM12 14.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z"],
  [/^playerdata$/i, "#38bdf8", "M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0"],
  [/^entities$/i, "#f97316", "M5 5h14v14H5zM9 10h.01M15 10h.01M9 15h6"],
  [/^stats$/i, "#0ea5e9", "M5 20V12M12 20V5M19 20v-6"],
  [/^advancements$/i, "#eab308", "M7 4h10v5a5 5 0 0 1-10 0zM7 6H4c0 3 1 4 3 4M17 6h3c0 3-1 4-3 4M12 14v6M8 20h8"],
  [/^poi$/i, "#14b8a6", "M12 21s7-6 7-11a7 7 0 0 0-14 0c0 5 7 11 7 11zM12 12a2 2 0 1 0 0-4 2 2 0 0 0 0 4z"],
  [/^data$/i, "#64748b", "M4 6c0-2 16-2 16 0v12c0 2-16 2-16 0zM4 6c0 2 16 2 16 0M4 12c0 2 16 2 16 0"],
  [/^dimensions$/i, "#a855f7", "M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9"],
  [/^datapacks$/i, "#22c55e", "M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9"],
  [/^(resourcepacks|textures|images?|img|assets)$/i, "#ec4899", "M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4"],
  [/^crash-reports$/i, "#ef4444", "M12 3 2 20h20zM12 10v4M12 17h.01"],
  [/^(versions|bundler)$/i, "#475569", "M4 8l8-4 8 4-8 4zM4 12l8 4 8-4M4 16l8 4 8-4"],
  [/^\.?paper(-remapped)?$/i, "#475569", "M3 11 21 3l-6 18-4-7z"],
  [/^\.fabric$/i, "#b45309", "M4 8h16M4 12h16M4 16h16M8 4v16M12 4v16M16 4v16"],
  [/^(update|updates)$/i, "#0ea5e9", "M12 4v11m0 0 4-4m-4 4-4-4M5 20h14"],
  [/^(public|www|static|web)$/i, "#3b82f6", "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"],
  [/^(dist|build|out|target|\.next)$/i, "#a855f7", "M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9"],
  [/^(venv|\.venv|__pycache__|\.local|site-packages)$/i, "#3b82f6", "M8 8V5h8v6H8v6h8v3M12 8H5v6M19 11v5h-7"],
  [/^(\.npm|\.cache|\.bun|tmp|temp)$/i, "#475569", "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2"],
  [/^(commands|cmds|cogs|handlers)$/i, "#5865f2", "m5 8 4 4-4 4M12 17h7"],
  [/^events$/i, "#eab308", "M13 3 5 14h6l-1 7 8-11h-6z"],
  [/^(database|db|sql|storage)$/i, "#14b8a6", "M4 6c0-2 16-2 16 0v12c0 2-16 2-16 0zM4 6c0 2 16 2 16 0M4 12c0 2 16 2 16 0"],
  [/^(lang|languages?|locales?|messages)$/i, "#ec4899", "M4 5h16v11H9l-5 4z"],
  [/^(sounds?|music|audio)$/i, "#ec4899", "M9 18V5l10-2v13M9 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0zM19 16a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z"],
  [/^(schematics|structures|generated)$/i, "#22c55e", "M4 20V9l8-5 8 5v11zM10 20v-6h4v6"],
  [/^(userdata|users|players)$/i, "#38bdf8", "M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 19a6 6 0 0 1 12 0M16 5.5a3 3 0 0 1 0 5.5M17.5 14a6 6 0 0 1 3.5 5"],
  [/^(scripts?|bin)$/i, "#22c55e", "m5 8 4 4-4 4M12 17h7"],
  [/^aude-setup$/i, "#8b6bff", "M12 20V9m0 0 4 4m-4-4-4 4M5 5h14"],
  // 플러그인 폴더
  [/^Essentials(X)?$/i, "#f59e0b", "M12 3l2.700 5.600 6.300.9-4.5 4.300 1 6.200-5.5-3-5.5 3 1-6.200L3 9.5l6.300-.9z"],
  [/^LuckPerms$/i, "#22c55e", "M7.5 16a4 4 0 1 1 3.800-5.200H21v3h-2v2h-2.5v-2h-5.200A4 4 0 0 1 7.5 16z"],
  [/^(BlueMap|dynmap|squaremap|Pl3xMap)$/i, "#0ea5e9", "M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14"],
  [/^(voicechat|simple-voice-chat|PlasmoVoice)$/i, "#ec4899", "M12 14a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v5a3 3 0 0 0 3 3zM6 11a6 6 0 0 0 12 0M12 17v4"],
  [/^(Geyser(-Spigot|-Fabric)?|floodgate|ViaVersion|ViaBackwards|ViaRewind)$/i, "#14b8a6", "M8 3h8v18H8zM11 18h2"],
  [/^(CoreProtect|WorldGuard|GriefPrevention|Lands|Towny)$/i, "#ef4444", "M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6z"],
  [/^(WorldEdit|FastAsyncWorldEdit)$/i, "#f97316", "M4 20 14 10M12 4c4 0 7 2 8 8-3-2-5-2-7-1z"],
  [/^(Vault|ShopGUIPlus|QuickShop.*|.*Shop.*|.*Economy.*)$/i, "#eab308", "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM8 9l2 6 2-5 2 5 2-6"],
  [/^(Citizens|MythicMobs|ZNPCs?.*|FancyNpcs)$/i, "#f97316", "M5 5h14v14H5zM9 10h.01M15 10h.01M9 15h6"],
  [/^(spark|bStats|Chunky)$/i, "#eab308", "M13 3 5 14h6l-1 7 8-11h-6z"],
  [/^DiscordSRV$/i, "#5865f2", "M4 5h16v11H9l-5 4zM9 10h.01M15 10h.01"],
];
const PLUG = "M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0zM12 17v4";
const subOf = (name: string, dir: string): [string, string] | null => {
  const m = SUB.find(([re]) => re.test(name));
  if (m) return [m[1], m[2]];
  if (/^\/plugins$/i.test(dir)) return ["#8b6bff", PLUG];
  if (/^\/(mods|config)$/i.test(dir)) return ["#0ea5e9", "M4 7h10M18 7h2M4 12h4M12 12h8M4 17h12M16 5v4M10 10v4M18 15v4"];
  return null;
};

/** 파일 종류: 확장자 → 색 · 짧은 글자 */
const FILES: [RegExp, string, string][] = [
  [/\.jar$/i, "#f59e0b", "JAR"],
  [/\.(ya?ml)$/i, "#ef4444", "YML"],
  [/\.json5?$/i, "#eab308", "{ }"],
  [/\.properties$/i, "#0ea5e9", "CFG"],
  [/\.(toml|ini|conf|cfg|env)$/i, "#0ea5e9", "CFG"],
  [/^\.env/i, "#0ea5e9", "ENV"],
  [/\.(log|log\.gz)$/i, "#64748b", "LOG"],
  [/\.(txt|md)$/i, "#94a3b8", "TXT"],
  [/\.(zip|tar|tgz|gz|rar|7z|mrpack)$/i, "#a855f7", "ZIP"],
  [/\.(png|jpe?g|gif|webp|svg|ico)$/i, "#ec4899", "IMG"],
  [/\.(mp3|ogg|wav)$/i, "#ec4899", "♪"],
  [/\.(js|mjs|cjs)$/i, "#eab308", "JS"],
  [/\.tsx?$/i, "#3b82f6", "TS"],
  [/\.py$/i, "#3b82f6", "PY"],
  [/\.(sh|bat|cmd|ps1)$/i, "#22c55e", "&gt;_"],
  [/\.(html?|css)$/i, "#f97316", "WEB"],
  [/\.(db|sqlite|sql|mv\.db)$/i, "#14b8a6", "DB"],
  [/\.(dat|dat_old|mca|nbt|schem|schematic|litematic)$/i, "#22c55e", "DAT"],
  [/\.(java|kt)$/i, "#f97316", "JAVA"],
  [/\.(lock)$/i, "#64748b", "LOCK"],
];

function fileKind(name: string): [string, string] {
  if (name === "eula.txt") return ["#22c55e", "OK"];
  if (name === "package.json") return ["#16a34a", "NPM"];
  if (name === "Dockerfile") return ["#0ea5e9", "DKR"];
  for (const [re, c, t] of FILES) if (re.test(name)) return [c, t];
  return ["#94a3b8", ""];
}

/** 폴더 아이콘 */
export function FolderIcon({ name = "", size = 28, open = false, dir = "/" }: { name?: string; size?: number; open?: boolean; dir?: string }) {
  const k = FOLDERS[name.toLowerCase()] ?? FOLDERS[name.toLowerCase().replace(/^.+_nether$/, "world_nether").replace(/^.+_the_end$/, "world_the_end")];
  const sub = k ? null : subOf(name, dir);
  const color = k?.color ?? sub?.[0] ?? "#e2b33a";
  return (
    <svg width={size} height={size} viewBox="0 0 28 28" aria-hidden className="shrink-0">
      <path d="M3 7.5A2.5 2.5 0 0 1 5.5 5h5.2l2.3 2.5h9.5A2.5 2.5 0 0 1 25 10v1H3z" fill={color} opacity=".75" />
      <path d={open ? "M2.2 11.5A1.5 1.5 0 0 1 3.7 10h21.6a1.4 1.4 0 0 1 1.4 1.7l-1.9 10A2.5 2.5 0 0 1 22.3 24H5.5A2.5 2.5 0 0 1 3 21.6z" : "M3 10h22v11.5A2.5 2.5 0 0 1 22.5 24h-17A2.5 2.5 0 0 1 3 21.5z"} fill={color} />
      {k && <g fill="rgba(0,0,0,.42)" color="rgba(0,0,0,.42)">{k.mark}</g>}
      {sub && <path d={sub[1]} transform="translate(8.8 11.8) scale(.43)" fill="none" stroke="rgba(0,0,0,.5)" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />}
    </svg>
  );
}

/** 뜻이 있는 파일: 확장자 글자 대신 그 뜻의 그림 (24칸 선) */
const MEANING: [RegExp, string, string][] = [
  // 관리자(OP): 사람 + 왕관
  [/^ops\.json$/i, "#f59e0b", "M12 13a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM5 21a7 7 0 0 1 14 0M8.5 4.5 10 6l2-2.5L14 6l1.5-1.5"],
  // 화이트리스트: 사람 + 체크
  [/^whitelist\.json$/i, "#22c55e", "M10 12a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM3.5 20a6.5 6.5 0 0 1 11-4.7M15 18l2 2 4-4"],
  // 차단한 플레이어: 사람 + 금지
  [/^banned-players\.json$/i, "#ef4444", "M10 12a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM3.5 20a6.5 6.5 0 0 1 10.3-5.3M18 14a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7zM15.5 19.5l5-5"],
  // 차단한 IP: 방패 + 금지
  [/^banned-ips\.json$/i, "#ef4444", "M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6zM9 9l6 6M15 9l-6 6"],
  // 들어온 사람 기록: 사람 둘
  [/^usercache\.json$/i, "#38bdf8", "M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 19a6 6 0 0 1 12 0M16 5.5a3 3 0 0 1 0 5.5M17.5 14a6 6 0 0 1 3.5 5"],
  // 서버 설정: 톱니
  [/^server\.properties$/i, "#0ea5e9", "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M5.6 18.4l1.8-1.8M16.6 7.4l1.8-1.8"],
  // 약관 동의: 문서 + 체크
  [/^eula\.txt$/i, "#22c55e", "M7 3h7l4 4v14H7zM14 3v4h4M9.5 14l2 2 4-4"],
  // 서버 아이콘: 사진
  [/^server-icon\.png$/i, "#ec4899", "M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15.5 9h.01"],
  // 버킷 · 스피곳 · 페이퍼 설정: 슬라이더
  [/^(bukkit|spigot|paper-global|paper-world-defaults|purpur|commands|permissions)\.yml$/i, "#a78bfa", "M4 7h10M18 7h2M4 12h4M12 12h8M4 17h12M20 17h0M16 5v4M10 10v4M18 15v4"],
  // 최근 로그
  [/^latest\.log$/i, "#94a3b8", "M6 4h12v16H6zM9 9h6M9 12h6M9 15h4"],
  // 환경변수: 열쇠
  [/^\.env(\..+)?$/i, "#eab308", "M7.5 16a4 4 0 1 1 3.8-5.2H21v3h-2v2h-2.5v-2h-5.2A4 4 0 0 1 7.5 16zM7.5 12h.01"],
  // 플러그인 안쪽 설정: 톱니 달린 문서
  [/^(config|settings|options)\.(ya?ml|json5?|toml|conf)$/i, "#a78bfa", "M4 7h10M18 7h2M4 12h4M12 12h8M4 17h12M16 5v4M10 10v4M18 15v4"],
  // 문구 · 언어 파일: 말풍선
  [/^(messages?|lang(uage)?|locale|ko|ko_kr|en|en_us)([_-].*)?\.(ya?ml|json|properties)$/i, "#ec4899", "M4 5h16v11H9l-5 4zM8 9h8M8 12h5"],
  // 월드 정보 · 사용 중 표시
  [/^level\.dat(_old)?$/i, "#22c55e", "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"],
  [/^(session\.lock|uid\.dat)$/i, "#64748b", "M7 11V8a5 5 0 0 1 10 0v3M6 11h12v9H6z"],
  [/^r\.-?\d+\.-?\d+\.mca$/i, "#22c55e", "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z"],
  // 플레이어 데이터 (UUID.dat · .json)
  [/^[0-9a-f]{8}-[0-9a-f-]{27}\.(dat|dat_old|json|ya?ml)$/i, "#38bdf8", "M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0"],
  // 봇 · 앱: 패키지 목록, 실행 코드
  [/^(package\.json|requirements\.txt|pyproject\.toml|Pipfile|pom\.xml|build\.gradle(\.kts)?)$/i, "#16a34a", "M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9"],
  [/^(package-lock\.json|yarn\.lock|pnpm-lock\.yaml|bun\.lockb?|poetry\.lock|Pipfile\.lock)$/i, "#64748b", "M7 11V8a5 5 0 0 1 10 0v3M6 11h12v9H6z"],
  [/^(index|main|bot|app|server|start)\.(js|mjs|cjs|ts|py|java|jar)$/i, "#5865f2", "M8 5v14l11-7z"],
  [/^tsconfig(\..+)?\.json$/i, "#3b82f6", "M4 4h16v16H4zM8 10h5M10.5 10v6M17 10.5c-2-1-3 1.5-1 2.5s1 3.5-1.5 2.5"],
  [/^(README|LICENSE)(\..+)?$/i, "#94a3b8", "M4 5c3-1 6-1 8 1 2-2 5-2 8-1v14c-3-1-6-1-8 1-2-2-5-2-8-1zM12 6v14"],
  [/^\.gitignore$/i, "#f97316", "M6 4v10M6 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM18 8a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM18 8c0 5-12 3-12 8"],
];
export function hasMeaning(name: string) { return MEANING.some(([re]) => re.test(name)); }

/** 파일 아이콘: 귀퉁이를 접은 종이 + 종류 글자 */
export function FileIcon({ name, size = 28 }: { name: string; size?: number }) {
  const m = MEANING.find(([re]) => re.test(name));
  if (m) return (
    <span className="grid shrink-0 place-items-center rounded-lg" style={{ width: size, height: size, background: `${m[1]}22`, color: m[1] }} aria-hidden>
      <svg viewBox="0 0 24 24" width={size * 0.66} height={size * 0.66} fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d={m[2]} /></svg>
    </span>
  );
  const [color, label] = fileKind(name);
  return (
    <svg width={size} height={size} viewBox="0 0 28 28" aria-hidden className="shrink-0">
      <path d="M7 3h9.5L22 8.5V23a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z" fill="#1e2230" stroke={color} strokeWidth="1.3" />
      <path d="M16.5 3v4a1.5 1.5 0 0 0 1.5 1.5h4" fill="none" stroke={color} strokeWidth="1.3" />
      {label
        ? <text x="13.5" y="19.5" textAnchor="middle" fontSize={label.length > 3 ? 5.2 : 6.2} fontWeight="800" fill={color} fontFamily="ui-sans-serif, system-ui" dangerouslySetInnerHTML={{ __html: label }} />
        : <path d="M9 13h9M9 16h9M9 19h6" stroke={color} strokeWidth="1.3" strokeLinecap="round" />}
    </svg>
  );
}

/** 파일이든 폴더든 이름으로 */
export function EntryIcon({ name, folder, size, dir }: { name: string; folder: boolean; size?: number; /** 이 항목이 들어 있는 폴더 */ dir?: string }) {
  return folder ? <FolderIcon name={name} size={size} dir={dir} /> : <FileIcon name={name} size={size} />;
}

/** 작은 동작 아이콘 (버튼 안) */
const ACTIONS = {
  download: "M12 4v11m0 0 4-4m-4 4-4-4M5 19h14",
  lock: "M7 11V8a5 5 0 0 1 10 0v3M6 11h12v9H6z",
  unlock: "M7 11V8a5 5 0 0 1 9.6-2M6 11h12v9H6z",
  restore: "M4 12a8 8 0 1 0 2.4-5.7M4 4v4.5h4.5",
  trash: "M5 7h14M10 7V5h4v2M7 7l1 13h8l1-13",
  edit: "M4 20h4L19 9l-4-4L4 16zM13 7l4 4",
  unzip: "M12 3v12m0 0 4-4m-4 4-4-4M4 15v4h16v-4",
  zip: "M8 3h8v18H8zM12 6v1M12 9v1M12 12v2",
  copy: "M8 8h11v11H8zM5 16V5h11",
  rename: "M4 18h16M7 14l7-7 3 3-7 7H7z",
  plus: "M12 5v14M5 12h14",
  folderPlus: "M3 7h6l2 2h10v10H3zM12 12v5M9.5 14.5h5",
  upload: "M12 20V9m0 0 4 4m-4-4-4 4M5 5h14",
  link: "M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1",
  up: "M12 19V5m0 0-6 6m6-6 6 6",
  refresh: "M20 12a8 8 0 1 1-2.4-5.7M20 4v4.5h-4.5",
  play: "M8 5v14l11-7z",
  wand: "M5 19 15 9M14 4v3M19 9h-3M17.5 5.5l-2 2",
  chat: "M4 5h16v11H9l-5 4z",
  x: "M6 6l12 12M18 6 6 18",
} as const;
export type ActionName = keyof typeof ACTIONS;
export function ActIcon({ name, size = 15 }: { name: ActionName; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="shrink-0">
      <path d={ACTIONS[name]} />
    </svg>
  );
}

/** 줄마다 붙는 작은 버튼 (아이콘 + 글자) */
export function RowButton({ icon, children, tone = "plain", onClick, disabled, title, compact }: { /** 휴대폰에서는 그림만 */ compact?: boolean; icon: ActionName; children?: React.ReactNode; tone?: "plain" | "warn" | "bad" | "accent"; onClick?: () => void; disabled?: boolean; title?: string }) {
  const c = {
    plain: "border-white/15 text-white/85 hover:border-white/40 hover:bg-white/[0.06]",
    accent: "border-accent/50 bg-accent/10 text-white hover:bg-accent/20",
    warn: "border-warn/40 text-warn hover:bg-warn/10",
    bad: "border-bad/40 text-bad hover:bg-bad/10",
  }[tone];
  return (
    <button type="button" title={title} aria-label={compact && typeof children === "string" ? children : undefined} disabled={disabled} onClick={onClick}
      className={`inline-flex items-center gap-1.5 justify-center whitespace-nowrap rounded-full border text-xs font-semibold transition disabled:opacity-40 ${compact ? "h-10 w-10 sm:h-auto sm:w-auto sm:px-3 sm:py-1.5" : "px-3.5 py-2"} ${c}`}>
      <ActIcon name={icon} size={compact ? 16 : 14} />{compact ? <span className="hidden sm:inline">{children}</span> : children}
    </button>
  );
}
