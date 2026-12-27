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
  [/Cannot find module '([^']+)'/i, (m) => ({
    id: `npm-${m[1]}`, tone: "bad", title: `${m[1]} 모듈이 없어요`,
    cause: "필요한 패키지가 아직 설치되지 않았어요.",
    fixes: [askAi(`Cannot find module '${m[1]}' 오류가 나. 패키지를 설치하고 다시 켜 줘.`, "AI 로 설치하기")],
  })],
  [/ModuleNotFoundError: No module named '([^']+)'/i, (m) => ({
    id: `pip-${m[1]}`, tone: "bad", title: `${m[1]} 모듈이 없어요`,
    cause: "필요한 파이썬 패키지가 아직 설치되지 않았어요.",
    fixes: [askAi(`No module named '${m[1]}' 오류가 나. 패키지를 설치하고 다시 켜 줘.`, "AI 로 설치하기")],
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
    id: "lag", tone: "warn", title: "서버가 조금 버거워해요",
    cause: "잠깐 느려졌어요. 자주 보이면 시야 거리를 줄이거나 메모리를 늘려 주세요.",
    fixes: [askAi("서버가 렉이 걸려. 가볍게 설정을 맞춰 줘.", "AI 로 가볍게 맞추기")],
  })],
];

let seq = 0;
const uniq = (k: string) => `${k}-${++seq}`;
const EVENTS: [RegExp, (m: RegExpMatchArray) => Event][] = [
  [/\]:\s*(?:\[Not Secure\]\s*)?<([A-Za-z0-9_.]{2,17})>\s(.+)$/, (m) => ({ id: uniq("chat"), text: `${m[1]}: ${m[2]}`, tone: "info" })],
  [/There are (\d+) of a max(?: of)? (\d+) players online:?\s*(.*)$/i, (m) => ({ id: uniq("list"), text: Number(m[1]) ? `지금 ${m[1]}명이 들어와 있어요: ${m[3]}` : "지금 들어와 있는 사람이 없어요", tone: "info" })],
  [/Made ([A-Za-z0-9_.]{2,17}) a server operator/i, (m) => ({ id: uniq("op"), text: `${m[1]} 님을 관리자로 만들었어요`, tone: "ok" })],
  [/Made ([A-Za-z0-9_.]{2,17}) no longer a server operator/i, (m) => ({ id: uniq("deop"), text: `${m[1]} 님의 관리자 권한을 뺐어요`, tone: "info" })],
  [/Set ([A-Za-z0-9_.]{2,17})'s game mode to (\w+)/i, (m) => ({ id: uniq("gm"), text: `${m[1]} 님을 ${({ Creative: "크리에이티브", Survival: "서바이벌", Adventure: "모험", Spectator: "관전" } as Record<string, string>)[m[2]!] ?? m[2]} 모드로 바꿨어요`, tone: "ok" })],
  [/Kicked ([A-Za-z0-9_.]{2,17})/i, (m) => ({ id: uniq("kick"), text: `${m[1]} 님을 내보냈어요`, tone: "warn" })],
  [/Set the time to (\d+)/i, () => ({ id: uniq("time"), text: "시간을 바꿨어요", tone: "ok" })],
  [/(?:Changing to|Set the weather to) clear/i, () => ({ id: uniq("weather"), text: "날씨를 맑게 바꿨어요", tone: "ok" })],
  [/\[Server\] (.+)$/, (m) => ({ id: uniq("say"), text: `모두에게 알렸어요: ${m[1]}`, tone: "ok" })],
  [/Added ([A-Za-z0-9_.]{2,17}) to the whitelist/i, (m) => ({ id: uniq("wl"), text: `${m[1]} 님을 화이트리스트에 넣었어요`, tone: "ok" })],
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
  const l = plain(line);
  for (const [re, make] of ISSUES) { const m = l.match(re); if (m) return { ...make(m), line: l.trim().slice(0, 300) }; }
  return null;
}

export function findEvent(line: string): Event | null {
  const l = plain(line);
  for (const [re, make] of EVENTS) { const m = l.match(re); if (m) return make(m); }
  return null;
}
