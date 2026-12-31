// 콘솔 로그에서 (1) 고쳐야 할 오류와 (2) 쉬운 말로 알려 줄 일을 찾는다.
// 규칙으로만 찾아서 빠르고 비용이 없다. 못 찾은 줄은 그냥 둔다.

export type Fix =
  | { kind: "goto"; label: string; main: string; sub?: string }
  | { kind: "power"; label: string; action: "start" | "restart" }
  | { kind: "eula"; label: string }
  | { kind: "ai"; label: string; prompt: string };

export type Issue = { id: string; title: string; cause: string; fixes: Fix[]; tone: "bad" | "warn"; line: string };
export type Event = { id: string; text: string; tone: "ok" | "info" | "warn" };

type Rule = [RegExp, (m: RegExpMatchArray) => Omit<Issue, "line">];

const askAi = (prompt: string, label = "AI 에게 고쳐 달라고 하기"): Fix => ({ kind: "ai", label, prompt });

const ISSUES: Rule[] = [
  [/OutOfMemoryError|Out of memory: true|Killed process \d+|JavaScript heap out of memory/i, () => ({
    id: "oom", tone: "bad", title: "메모리가 모자라요",
    cause: "서버가 쓸 수 있는 메모리를 다 썼어요. 플러그인 · 모드가 많거나 시야 거리가 크면 그래요.",
    fixes: [{ kind: "goto", label: "메모리 늘리기", main: "settings", sub: "billing" }, askAi("메모리가 모자라서 서버가 멈췄어. 메모리를 덜 쓰게 설정을 맞춰 줘.", "AI 로 가볍게 맞추기")],
  })],
  [/FAILED TO BIND TO PORT|Address already in use|EADDRINUSE/i, () => ({
    id: "port", tone: "bad", title: "포트가 이미 쓰이고 있어요",
    cause: "같은 포트를 쓰는 프로그램이 이미 켜져 있어요. 보통 다시 켜면 풀려요.",
    fixes: [{ kind: "power", label: "다시 켜기", action: "restart" }, askAi("포트가 이미 쓰이고 있다는 오류가 나. 고쳐 줘.")],
  })],
  [/You need to agree to the EULA/i, () => ({
    id: "eula", tone: "warn", title: "마인크래프트 약관 동의가 필요해요",
    cause: "처음 켤 때 한 번 동의해야 서버가 열려요.",
    fixes: [{ kind: "eula", label: "동의하고 켜기" }],
  })],
  [/UnsupportedClassVersionError|compiled by a more recent version of the Java Runtime|requires running the server with Java (\d+)/i, () => ({
    id: "java", tone: "bad", title: "자바 버전이 맞지 않아요",
    cause: "서버 버전이나 플러그인이 다른 자바 버전을 필요로 해요.",
    fixes: [{ kind: "goto", label: "버전 바꾸기", main: "settings", sub: "startup" }, askAi("자바 버전이 맞지 않는다는 오류가 나. 맞는 자바로 바꿔 줘.")],
  })],
  [/Unknown\/missing dependency plugins: \[([^\]]+)\]/i, (m) => ({
    id: `dep-${m[1]}`, tone: "bad", title: `필요한 플러그인이 없어요: ${m[1]}`,
    cause: "이 플러그인이 쓰려면 다른 플러그인이 먼저 있어야 해요.",
    fixes: [{ kind: "goto", label: "플러그인 찾기", main: "plugins" }, askAi(`${m[1]} 플러그인이 없어서 다른 플러그인이 안 켜져. 설치해 줘.`, "AI 로 설치하기")],
  })],
  [/Could not load '(?:plugins\/)?([^']+?)(?:\.jar)?'|Error occurred while enabling ([\w.-]+)/i, (m) => {
    const n = m[1] ?? m[2] ?? "플러그인";
    return {
      id: `plugin-${n}`, tone: "bad", title: `${n} 이(가) 켜지지 않았어요`,
      cause: "서버 버전과 맞지 않거나, 같이 있어야 하는 플러그인이 빠졌어요.",
      fixes: [{ kind: "goto", label: "플러그인 보기", main: "plugins" }, askAi(`${n} 플러그인이 켜지지 않아. 로그를 보고 고쳐 줘.`)],
    };
  }],
  [/Incompatible mods? found|Missing or unsupported mandatory dependencies|Mod (\S+) requires/i, () => ({
    id: "mods", tone: "bad", title: "모드끼리 맞지 않아요",
    cause: "버전이 다르거나 필요한 모드가 빠졌어요.",
    fixes: [{ kind: "goto", label: "모드 보기", main: "plugins" }, askAi("모드끼리 맞지 않는다는 오류가 나. 로그를 보고 고쳐 줘.")],
  })],
  [/exceeding the assigned disk space|No space left on device/i, () => ({
    id: "disk", tone: "bad", title: "저장공간이 가득 찼어요",
    cause: "파일이나 백업이 너무 많아요. 안 쓰는 파일을 지우면 다시 켜져요.",
    fixes: [{ kind: "goto", label: "파일 정리하기", main: "files" }, { kind: "goto", label: "용량 늘리기", main: "settings", sub: "billing" }],
  })],
  [/Aborting automatic restart, last crash occurred less than/i, () => ({
    id: "loop", tone: "bad", title: "서버가 켜지자마자 계속 멈춰요",
    cause: "같은 오류로 계속 멈춰서 자동으로 다시 켜기를 멈췄어요.",
    fixes: [askAi("서버가 켜지자마자 계속 멈춰. 로그를 보고 원인을 찾아서 고쳐 줘.", "AI 로 원인 찾기"), { kind: "power", label: "다시 켜 보기", action: "start" }],
  })],
  [/Cannot find module '(\/home\/container\/[^']+)'|can't open file '([^']+)'|Module not found "([^"]+\.[jt]s)"|Unable to access jarfile (\S+)/i, (m) => {
    const f = (m[1] ?? m[2] ?? m[3] ?? m[4] ?? "").split("/").pop();
    return { id: "entry", tone: "bad", title: `시작 파일이 없어요: ${f}`, cause: "서버가 켜려는 파일이 없거나 이름이 달라요. 봇 관리의 자동 설정이 맞는 파일로 바꿔 줘요.", fixes: [{ kind: "goto", label: "자동 설정 열기", main: "bot" }, askAi(`시작 파일 ${f} 이 없다고 나와. 맞는 파일로 고쳐 줘.`)] };
  }],
  [/Cannot use import statement outside a module|ERR_REQUIRE_ESM|require is not defined in ES module scope/i, () => ({
    id: "esm", tone: "bad", title: "코드 불러오는 방식이 섞여 있어요",
    cause: "import 와 require 중 하나로 맞춰야 해요. package.json 의 type 값에 따라 쓸 수 있는 방식이 달라요.",
    fixes: [askAi("import 와 require 방식이 맞지 않는 오류가 나. 코드에 맞게 고쳐 줘.")],
  })],
  [/SyntaxError: (.+)|IndentationError: (.+)|TabError: (.+)/, (m) => ({
    id: "syntax", tone: "bad", title: m[1] ? "코드에 잘못 쓴 곳이 있어요" : "들여쓰기가 맞지 않아요",
    cause: m[1] ? "괄호나 따옴표가 빠졌거나 오타가 있어요. 표시된 줄과 바로 윗줄을 확인해 주세요." : "파이썬은 줄 앞의 빈칸 수가 같아야 해요. 표시된 줄의 빈칸을 윗줄과 맞춰 주세요.",
    fixes: [askAi(`코드 문법 오류가 나: ${m[1] ?? m[2] ?? m[3]}. 파일을 보고 고쳐 줘.`)],
  })],
  [/ReferenceError: (\w+) is not defined|NameError: name '(\w+)' is not defined/, (m) => ({
    id: `name-${m[1] ?? m[2]}`, tone: "bad", title: `${m[1] ?? m[2]} 을(를) 찾을 수 없어요`,
    cause: "만들지 않은 변수나 불러오지 않은 기능을 쓰고 있어요. 이름의 오타나 빠진 import 를 확인해 주세요.",
    fixes: [askAi(`${m[1] ?? m[2]} 이 정의되지 않았다는 오류가 나. 고쳐 줘.`)],
  })],
  [/TypeError: Cannot read propert(?:y|ies) (?:'\w+' )?of (undefined|null)(?: \(reading '(\w+)'\))?|AttributeError: 'NoneType' object has no attribute '(\w+)'/, (m) => ({
    id: "nullish", tone: "bad", title: `비어 있는 값에서 ${m[2] ?? m[3] ?? "내용"} 을(를) 읽으려고 했어요`,
    cause: "값이 있을 거라고 생각한 곳이 비어 있어요. 채널이나 멤버를 찾지 못했을 때 자주 나와요.",
    fixes: [askAi("비어 있는 값을 읽는 오류가 나. 그 줄에 값이 있는지 확인하는 코드를 넣어 줘.")],
  })],
  [/KeyError: '([A-Z][A-Z0-9_]+)'/, (m) => ({
    id: `env-${m[1]}`, tone: "bad", title: `환경변수 ${m[1]} 이(가) 없어요`, cause: "코드가 읽는 값이 아직 들어 있지 않아요. 넣고 다시 켜면 돼요.",
    fixes: [{ kind: "goto", label: "환경변수 넣기", main: "bot", sub: "env" }],
  })],
  [/Missing Permissions|50013/, () => ({
    id: "perm", tone: "warn", title: "봇에게 권한이 없어요", cause: "디스코드 서버에서 봇 역할에 필요한 권한을 주거나, 봇 역할을 더 위로 올려 주세요.",
    fixes: [{ kind: "goto", label: "초대 링크 다시 만들기", main: "bot", sub: "invite" }],
  })],
  [/Unknown interaction|10062/, () => ({
    id: "interaction", tone: "warn", title: "명령어에 답하는 데 너무 오래 걸렸어요", cause: "디스코드는 3초 안에 답해야 해요. 오래 걸리는 일은 먼저 defer 로 답해 두어야 해요.",
    fixes: [askAi("Unknown interaction 오류가 나. 오래 걸리는 명령어에 defer 를 넣어 줘.")],
  })],
  [/(?:connect )?ECONNREFUSED ([\d.:a-z]+)|Can't connect to (?:MySQL|local MySQL) server/i, () => ({
    id: "conn", tone: "bad", title: "데이터베이스에 연결하지 못했어요", cause: "주소나 포트가 다르거나 데이터베이스가 꺼져 있어요.",
    fixes: [{ kind: "goto", label: "환경변수 확인", main: "bot", sub: "env" }, askAi("데이터베이스에 연결하지 못했다는 오류가 나. 원인을 찾아 줘.")],
  })],
  [/Cannot find module '([^']+)'/i, (m) => ({
    id: `npm-${m[1]}`, tone: "bad", title: `${m[1]} 모듈이 없어요`,
    cause: "필요한 패키지가 아직 설치되지 않았어요.",
    fixes: [{ kind: "goto", label: "패키지 자동 추가", main: "bot" }, askAi(`Cannot find module '${m[1]}' 오류가 나. 패키지를 설치하고 다시 켜 줘.`, "AI 로 설치하기")],
  })],
  [/ModuleNotFoundError: No module named '([^']+)'/i, (m) => ({
    id: `pip-${m[1]}`, tone: "bad", title: `${m[1]} 모듈이 없어요`,
    cause: "필요한 파이썬 패키지가 아직 설치되지 않았어요.",
    fixes: [{ kind: "goto", label: "패키지 자동 추가", main: "bot" }, askAi(`No module named '${m[1]}' 오류가 나. 패키지를 설치하고 다시 켜 줘.`, "AI 로 설치하기")],
  })],
  [/TokenInvalid|An invalid token was provided|Improper token has been passed|LoginFailure/i, () => ({
    id: "token", tone: "bad", title: "디스코드 봇 토큰이 틀렸어요",
    cause: "토큰이 바뀌었거나 잘못 붙여 넣었어요. 새 토큰을 넣으면 돼요.",
    fixes: [{ kind: "goto", label: "토큰 다시 넣기", main: "bot" }],
  })],
  [/disallowed intents|PrivilegedIntentsRequired/i, () => ({
    id: "intents", tone: "bad", title: "디스코드 권한(인텐트)을 켜야 해요",
    cause: "디스코드 개발자 페이지의 Bot 메뉴에서 Message Content · Server Members 를 켜 주세요.",
    fixes: [{ kind: "goto", label: "봇 관리 열기", main: "bot" }],
  })],
  [/Can't keep up! Is the server overloaded\?/i, () => ({
    id: "lag", tone: "warn", title: "서버 처리가 늦어지고 있어요",
    cause: "자주 나오면 시야 거리를 줄이거나 메모리를 늘려 주세요.",
    fixes: [askAi("서버가 렉이 걸려. 가볍게 설정을 맞춰 줘.", "AI 로 가볍게 맞추기")],
  })],
  [/^error(?:\[E\d+\])?: (.+)/, (m) => ({
    id: `build-${m[1]!.slice(0, 40)}`, tone: "bad", title: /could not compile/.test(m[1]!) ? "코드를 빌드하지 못했어요" : m[1]!.slice(0, 120),
    cause: /could not find `Cargo\.toml`/.test(m[1]!) ? "Cargo.toml 이 맨 위 폴더에 있어야 해요." : "표시된 줄을 고치고 다시 켜 주세요.",
    fixes: [askAi(`Rust 빌드 오류가 나: ${m[1]}. 파일을 보고 고쳐 줘.`)],
  })],
  [/no main manifest attribute/i, () => ({
    id: "manifest", tone: "bad", title: "실행할 수 없는 .jar 파일이에요",
    cause: "시작할 클래스가 적혀 있지 않아요. 라이브러리까지 담은 실행용 .jar 로 빌드해서 올려 주세요.",
    fixes: [{ kind: "goto", label: "파일 열기", main: "files" }],
  })],
  [/npm (?:ERR!|error) (?!A complete log|code|errno|syscall|path|\s*$)(.+)|^ERROR: (?:Could not (?:find|install)|No matching distribution)(.*)/, () => ({
    id: "install", tone: "bad", title: "패키지를 설치하지 못했어요",
    cause: "패키지 이름이나 버전이 틀렸거나, 지금 언어 버전과 맞지 않아요.",
    fixes: [{ kind: "goto", label: "패키지 확인", main: "bot" }, askAi("패키지 설치 오류가 나. 로그를 보고 고쳐 줘.")],
  })],
  [/Missing Access|50001/, () => ({
    id: "access", tone: "warn", title: "봇이 볼 수 없는 채널이에요", cause: "채널 권한에서 봇에게 채널 보기를 허용해 주세요.",
    fixes: [{ kind: "goto", label: "초대 링크 다시 만들기", main: "bot", sub: "invite" }],
  })],
  // 위 규칙에 없는 오류: AI 개요로 원인을 알려 준다
  [/\b(ERROR|SEVERE|FATAL|CRITICAL)\b(?!=|_|\.)|Exception in thread|^\s*(Uncaught )?[\w.]*(Error|Exception)(?: ?\[[\w-]+\])?(?:: |$)|Traceback \(most recent call last\)|panicked at|UnhandledPromiseRejection|: command not found$|^Unhandled exception/, () => ({
    id: "error", tone: "bad", title: "오류가 났어요",
    cause: "로그에 오류가 있어요. 아래 AI 개요에서 원인을 확인해 보세요.",
    fixes: [askAi("콘솔에 오류가 났어. 최근 로그를 보고 원인을 찾아서 고쳐 줘.", "AI 로 고치기")],
  })],
];

const EVENTS: [RegExp, (m: RegExpMatchArray) => Event][] = [
  [/Server process detected as entering a crashed state; rebooting/i, () => ({ id: "auto-restart", text: "서버가 멈춰서 자동으로 다시 켰어요", tone: "warn" })],
  [/Server marked as running|Done \([\d.]+s\)! For help/i, () => ({ id: "up", text: "서버가 켜졌어요", tone: "ok" })],
  [/Server marked as offline/i, () => ({ id: "down", text: "서버가 꺼졌어요", tone: "info" })],
  [/Server marked as starting/i, () => ({ id: "starting", text: "서버를 켜는 중이에요", tone: "info" })],
  [/\]:\s*([A-Za-z0-9_.]{2,17}) joined the game/i, (m) => ({ id: `join-${m[1]}`, text: `${m[1]} 님이 들어왔어요`, tone: "ok" })],
  [/\]:\s*([A-Za-z0-9_.]{2,17}) left the game/i, (m) => ({ id: `left-${m[1]}`, text: `${m[1]} 님이 나갔어요`, tone: "info" })],
  [/Saved the game|All dimensions are saved/i, () => ({ id: "saved", text: "월드를 저장했어요", tone: "info" })],
  [/Logged in as ([^\s#]+)|Bot is ready|is now online/i, (m) => ({ id: "bot", text: m[1] ? `봇이 ${m[1]} 로 로그인했어요` : "봇이 켜졌어요", tone: "ok" })],
  [/listening on (?:port )?:?(\d{2,5})|ready - started server on|Local:\s+http/i, () => ({ id: "web", text: "웹 서버가 열렸어요", tone: "ok" })],
  [/Finished pulling Docker container image/i, () => ({ id: "pulled", text: "서버 프로그램을 다 받았어요", tone: "info" })],
];

/** 색 코드(ANSI) 지우기 */
export const plain = (line: string) => line.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, "").replace(/\r/g, "");

export function findIssue(line: string): Issue | null {
  const l = plain(line.slice(0, 4000));
  for (const [re, make] of ISSUES) { const m = l.match(re); if (m) return { ...make(m), line: l.trim().slice(0, 300) }; }
  return null;
}

/** 오류가 난 내 파일과 줄 (설치한 패키지 안쪽은 뺀다) */
const PLACE = /(?:\/home\/container\/|file:\/\/\/home\/container\/)((?!node_modules|\.local|\.venv|venv)[^\s:"'()]+\.(?:[mc]?[jt]s|py|java|rs))(?:"?, line |:)(\d+)/;
const inner = /node_modules|site-packages|\/\.local\//;
export type Trouble = Issue & { place: { file: string; line: number } | null };

/** 마지막으로 켠 뒤의 로그에서 오류를 모은다. 새 것이 위로, 같은 오류는 한 번만 */
export function findTroubles(all: string[]): Trouble[] {
  const lines = all.map((l) => plain(l.slice(0, 4000)));
  const starts = [0, ...lines.flatMap((l, i) => (/Server marked as starting/i.test(l) ? [i] : []))];
  // 다시 켜자마자 또 멈췄거나 아직 아무 말이 없으면 바로 앞에 켰을 때의 오류를 보여 준다
  for (const [n, from] of [...starts.entries()].reverse().slice(0, 3)) {
    const got = troublesIn(lines.slice(from, starts[n + 1]));
    if (got.length) return got;
    if (/logged in as|로그인했어요|bot is ready/i.test(lines.slice(from, starts[n + 1]).join("\n"))) return [];
  }
  return [];
}
function troublesIn(log: string[]): Trouble[] {
  const out = new Map<string, Trouble>();
  const at = (i: number) => { const l = log[i]; const m = l && !inner.test(l) ? PLACE.exec(l) ?? /(?:-->\s+|panicked at )(src\/[\w/.-]+\.rs):(\d+)/.exec(l) : null; return m ? { file: m[1]!, line: Number(m[2]) } : null; };
  for (let i = 0; i < log.length; i++) {
    if (/^Traceback \(most recent/.test(log[i]!.trim())) continue; // 진짜 오류는 맨 끝 줄에 있다
    const x = findIssue(log[i]!);
    if (!x) continue;
    // 파이썬은 오류 위에, 노드는 오류 바로 위나 아래에 위치가 나온다
    let place: Trouble["place"] = null;
    for (let k = i; k >= Math.max(0, i - 14) && !place; k--) { if (k < i && /^\s+at /.test(log[k]!)) break; /* 앞 오류의 위치 */ place = at(k); if (k < i && /^Traceback/.test(log[k]!.trim())) break; }
    for (let k = i + 1; k <= Math.min(log.length - 1, i + 12) && !place; k++) { if (findIssue(log[k]!)) break; place = at(k); }
    const id = x.id === "error" ? `error-${x.line.slice(0, 80)}` : x.id;
    out.delete(id);
    out.set(id, { ...x, id, place, ...(x.id === "error" ? { title: x.line.replace(/^[\s\[]*\d{4}-\d\d-\d\d[T ]+[\d:.,]+(Z|[+-]\d\d:?\d\d)?\]?\s*(\d+\s+)?/, "").replace(/^\s*(Uncaught )?/, "").slice(0, 120) || "오류", cause: "원인을 자동으로 찾지 못했어요. AI에게 물어보면 알려 드려요." } : {}) });
  }
  // 오류 글 없이 꺼졌으면 종료 코드라도 알려 준다
  const code = out.size ? null : log.map((l) => /Exit code: (\d+)/i.exec(l)?.[1]).find((c) => c && c !== "0");
  if (code) out.set("exit", { id: "exit", tone: "bad", title: `프로그램이 멈췄어요 (종료 코드 ${code})`, cause: "코드가 끝까지 실행됐거나 오류 글 없이 멈췄어요.", line: `Exit code: ${code}`, fixes: [askAi("봇이 켜지자마자 멈춰. 코드와 로그를 보고 고쳐 줘.")], place: null });
  // 원인을 아는 오류를 먼저
  return [...out.values()].reverse().sort((a, b) => Number(a.id.startsWith("error-")) - Number(b.id.startsWith("error-"))).slice(0, 10);
}

export function findEvent(line: string): Event | null {
  const l = plain(line);
  for (const [re, make] of EVENTS) { const m = l.match(re); if (m) return make(m); }
  return null;
}
