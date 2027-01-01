// 시작 설정의 값들은 템플릿에 영어로 적혀 있다. 손님에게는 쉬운 한국어로 보여 주고, 다른 메뉴에 이미 있는 것은 뺀다

export type StartVar = { name: string; description: string; env_variable: string; server_value: string; default_value: string; is_editable: boolean; rules: string };
export type StartRow = StartVar & { title: string; sub?: string; example?: string; /** 켜고 끄는 값 */ toggle: boolean };

type Text = [title: string, sub?: string, example?: string];
const FILE_SUB = "켤 때 가장 먼저 실행할 파일이에요.";
const TEXT: [RegExp, Text][] = [
  [/^(MAIN|JS|BOT_JS|NODE|INDEX|APP|START|STARTUP|BUN|TS)_?FILE$|^MAIN$/, ["시작 파일", FILE_SUB, "index.js"]],
  [/^(PY|BOT_PY|PYTHON|APP_PY)_?FILE$/, ["시작 파일", FILE_SUB, "main.py"]],
  [/^(JAR_?FILE|JAR)$/, ["시작 파일", FILE_SUB, "bot.jar"]],
  [/^SERVER_?JAR_?FILE$/, ["서버 파일", "켤 때 실행할 서버 파일이에요.", "server.jar"]],
  [/^(NODE|PY|PYTHON|BUN|PIP|NPM)_PACKAGES$/, ["추가로 설치할 패키지", "코드에 적어 두지 않은 패키지가 있을 때만 써요. 여러 개는 띄어서 적어요."]],
  [/^(UNNODE|UNINSTALL|RMV|REMOVE|UNPY)_PACKAGES$/, ["지울 패키지", "켤 때 지울 패키지예요."]],
  [/^REQUIREMENTS(_FILE)?$/, ["패키지 목록 파일", "봇에 필요한 패키지를 적어 둔 파일이에요.", "requirements.txt"]],
  [/^(NODE|PY|PYTHON|BUN|JAVA|JVM|START|STARTUP|CARGO|RUST)_?(ARGS|ARGUMENTS|FLAGS|OPTS|OPTIONS)$|^(ARGS|ARGUMENTS|FLAGS)$/, ["실행 옵션", "켤 때 덧붙이는 옵션이에요. 잘 모르면 그대로 두세요."]],
  [/^(CMD|COMMAND|CMD_RUN|RUN_CMD|START_CMD|STARTUP_CMD|START_COMMAND|STARTUP_COMMAND)$/, ["실행 명령", "켤 때 실행할 명령이에요. 잘 모르면 그대로 두세요."]],
  [/^(BUILD_CMD|BUILD_COMMAND)$/, ["준비 명령", "켜기 전에 코드를 준비하는 명령이에요."]],
  [/^GIT_ADDRESS$|^GIT_(REPO|URL)$/, ["GitHub 주소", "코드를 가져올 저장소 주소예요."]],
  [/^(BRANCH|GIT_BRANCH)$/, ["GitHub 브랜치", "저장소에서 가져올 브랜치예요.", "main"]],
  [/^(USERNAME|GIT_USER(NAME)?)$/, ["GitHub 아이디", "비공개 저장소일 때만 필요해요."]],
  [/^(ACCESS_TOKEN|GIT_TOKEN)$/, ["GitHub 접근 토큰", "비공개 저장소일 때만 필요해요."]],
  [/^AUTO_UPDATE$/, ["켤 때 코드 새로 받기", "GitHub 에 올린 최신 코드를 받은 뒤에 켜요."]],
  [/^USER_UPLOAD$/, ["코드 직접 올리기", "GitHub 대신 내가 올린 파일을 써요."]],
  [/^(DISCORD_|BOT_)*TOKEN$/, ["봇 토큰", "디스코드에서 받은 봇의 비밀번호예요."]],
  [/^(MINECRAFT|MC|VANILLA|BEDROCK)_VERSION$/, ["마인크래프트 버전", undefined, "1.21.4"]],
  [/^BUILD_NUMBER$/, ["서버 프로그램 빌드", "latest 로 두면 가장 새로운 것을 써요.", "latest"]],
  [/^(DL_PATH|DOWNLOAD_URL|DL_URL|MODPACK_URL)$/, ["내려받을 주소", "비워 두면 자동으로 정해요."]],
  [/^(FORGE|FABRIC|LOADER|NEOFORGE|QUILT)_VERSION$/, ["모드 로더 버전", "비워 두면 알맞은 버전을 써요."]],
  [/^(PG|POSTGRES_?|DB_?|MYSQL_?)USER(NAME)?$/, ["사용자 이름"]],
  [/^(PG|POSTGRES_?|DB_?|MYSQL_?)(DATABASE|DB|NAME)$/, ["데이터베이스 이름"]],
  [/^(SERVER_MEMORY|MEMORY|MAX_MEMORY)$/, ["최대 메모리"]],
  [/^(SERVER_)?PORT$/, ["포트"]],
  [/^(TZ|TIMEZONE)$/, ["시간대", undefined, "Asia/Seoul"]],
];
/** GitHub 메뉴에서 하는 일. 여기에 이미 값을 넣어 쓰고 있을 때만 보여 준다 */
const GIT = /^(GIT_\w+|BRANCH|USERNAME|ACCESS_TOKEN|AUTO_UPDATE)$/;
const isBool = (v: StartVar) => /(^|\|)boolean(\||$)/.test(v.rules) || /(^|\|)in:(0,1|1,0|true,false|false,true)(\||$)/.test(v.rules);
export const isOn = (v: StartVar) => /^(1|true)$/i.test(v.server_value ?? "");
/** 켜고 끌 때 템플릿이 받는 값으로 */
export const boolValue = (v: StartVar, on: boolean) => (/in:(true|false),/.test(v.rules) || /^(true|false)$/i.test(v.server_value || v.default_value || "") ? (on ? "true" : "false") : on ? "1" : "0");

/** 화면에 보일 줄. o.raw 는 시작 명령 원문 (같은 뜻의 칸이 둘이면 실제로 쓰이는 것만 남긴다) */
export function startRows(vars: StartVar[], o: { category: string; raw?: string; /** 위에 마인크래프트 버전 고르기가 있음 */ versionPicker?: boolean }): StartRow[] {
  const code = o.category === "DISCORD_BOT" || o.category === "TELEGRAM_BOT" || o.category === "APP" || o.category === "GENERAL";
  const git = vars.some((v) => /^GIT_(ADDRESS|REPO|URL)$/.test(v.env_variable) && v.server_value);
  const seen = new Map<string, StartRow>();
  for (const v of vars) {
    const k = v.env_variable;
    if (!v.is_editable) continue;
    if (code && !git && GIT.test(k)) continue;
    if (code && !git && k === "USER_UPLOAD") continue;
    // 지울 패키지는 넣어 둔 값이 있을 때만
    if (/^(UNNODE|UNINSTALL|RMV|REMOVE|UNPY)_PACKAGES$/.test(k) && !v.server_value) continue;
    if (o.versionPicker && /^(MINECRAFT|MC)_VERSION$/.test(k)) continue;
    // 데이터베이스 비밀번호는 연결 메뉴에서만 바꾼다. 여기서 바꾸면 안쪽 비밀번호와 달라진다
    if (o.category === "DATABASE" && /PASS(WORD)?$/i.test(k)) continue;
    const x = TEXT.find(([re]) => re.test(k))?.[1];
    const row: StartRow = { ...v, title: x?.[0] ?? (/[가-힣]/.test(v.name) ? v.name : k), sub: x?.[1] ?? (/[가-힣]/.test(v.description ?? "") ? v.description : undefined), example: x?.[2], toggle: isBool(v) };
    const old = seen.get(row.title), used = (r: StartRow) => !!o.raw?.includes(r.env_variable);
    if (!old || (!used(old) && used(row))) seen.set(row.title, row);
    // 둘 다 실제로 쓰이면 이름을 덧붙여 둘 다 보여 준다
    else if (used(old) && used(row)) { row.title += ` (${k})`; seen.set(row.title, row); }
  }
  const first = (r: StartRow) => (r.title === "시작 파일" || r.title === "서버 파일" ? 0 : /옵션|명령/.test(r.title) ? 2 : 1);
  return [...seen.values()].sort((a, b) => first(a) - first(b));
}

const LANG: [RegExp, string][] = [[/node(js)?/i, "Node.js"], [/python/i, "Python"], [/java/i, "Java"], [/bun/i, "Bun"], [/deno/i, "Deno"], [/rust/i, "Rust"], [/golang|(^|[^a-z])go([^a-z]|$)/i, "Go"], [/mariadb/i, "MariaDB"], [/mysql/i, "MySQL"], [/postgres/i, "PostgreSQL"], [/redis/i, "Redis"]];
/** "Nodejs 24" · "ghcr.io/…/yolks:nodejs_24" → "Node.js 24" */
export function imageLabel(label: string, img: string): string {
  const raw = /[/:]/.test(label) ? img.split("/").pop()!.replace(/^yolks:/, "") : label;
  const lang = LANG.find(([re]) => re.test(raw))?.[1];
  const ver = raw.match(/\d+(?:\.\d+)*/)?.[0];
  return lang ? (ver ? `${lang} ${ver}` : lang) : label;
}
/** 언어 이름만: 제목에 쓴다 */
export const imageLang = (label: string, img: string) => imageLabel(label, img).replace(/\s[\d.]+$/, "");
/** 새 버전이 위로 */
export const byVersion = (a: string, b: string) => {
  const n = (x: string) => (x.match(/\d+/g) ?? []).map(Number), [p, q] = [n(a), n(b)];
  for (let i = 0; i < Math.max(p.length, q.length); i++) if ((p[i] ?? 0) !== (q[i] ?? 0)) return (q[i] ?? 0) - (p[i] ?? 0);
  return 0;
};
