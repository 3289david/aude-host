// 서버 콘솔 로그를 한국어로 (자주 나오는 줄만 정해진 규칙으로 바꾼다. AI 를 쓰지 않아 빠르고 비용이 없다)
// 바꿀 규칙이 없는 줄은 그대로 둔다. 플레이어 이름 · 숫자 · 경로 같은 값은 그대로 옮긴다.

type Rule = [RegExp, string | ((...m: string[]) => string)];

const GAMEMODE: Record<string, string> = { SURVIVAL: "서바이벌", CREATIVE: "크리에이티브", ADVENTURE: "모험", SPECTATOR: "관전", survival: "서바이벌", creative: "크리에이티브", adventure: "모험", spectator: "관전" };

const RULES: Rule[] = [
  // ── 호스팅(Pterodactyl) 시스템 메시지 ──
  [/Server marked as running\.*/i, "서버가 켜졌어요."],
  [/Server marked as starting\.*/i, "서버를 켜는 중이에요."],
  [/Server marked as stopping\.*/i, "서버를 끄는 중이에요."],
  [/Server marked as offline\.*/i, "서버가 꺼졌어요."],
  [/Checking server disk space usage, this could take a few seconds\.*/i, "저장공간을 확인하는 중이에요. 잠시만요."],
  [/Updating process configuration files\.*/i, "설정 파일을 맞추는 중이에요."],
  [/Ensuring file permissions are set correctly, this could take a few seconds\.*/i, "파일 권한을 맞추는 중이에요."],
  [/Pulling Docker container image, this could take a few minutes to complete\.*/i, "서버 프로그램을 내려받는 중이에요. 몇 분 걸릴 수 있어요."],
  [/Finished pulling Docker container image/i, "서버 프로그램을 다 받았어요."],
  [/Server is exceeding the assigned disk space limit, stopping process now\.*/i, "저장공간이 가득 차서 서버를 멈췄어요."],
  [/Aborting automatic restart, last crash occurred less than (\d+) seconds ago\./i, (_m, s) => `${s}초 안에 또 멈춰서 자동 재시작을 멈췄어요.`],
  [/Server process detected as entering a crashed state; rebooting\.*/i, "서버가 멈춰서 다시 켜는 중이에요."],
  [/Exit code: (\d+)/i, (_m, c) => `종료 코드: ${c}`],
  [/Out of memory: (true|false)/i, (_m, v) => `메모리 부족: ${v === "true" ? "예" : "아니요"}`],

  // ── 마인크래프트 ──
  [/Starting minecraft server version (\S+)/i, (_m, v) => `마인크래프트 서버 ${v} 을(를) 켜는 중이에요`],
  [/Loading properties/i, "설정을 불러오는 중이에요"],
  [/Default game type: (\w+)/i, (_m, g) => `기본 게임 모드: ${GAMEMODE[g] ?? g}`],
  [/Generating keypair/i, "보안 키를 만드는 중이에요"],
  [/Starting Minecraft server on \*?:?(\S*):(\d+)/i, (_m, _h, p) => `${p} 포트로 서버를 여는 중이에요`],
  [/Preparing level "([^"]+)"/i, (_m, w) => `월드 "${w}" 준비 중`],
  [/Preparing start region for dimension (\S+)/i, (_m, d) => `${d} 차원 시작 지역 준비 중`],
  [/Preparing spawn area: (\d+)%/i, (_m, p) => `스폰 지역 준비 중: ${p}%`],
  [/Time elapsed: (\d+) ms/i, (_m, t) => `걸린 시간: ${t}ms`],
  [/Done \(([\d.]+)s\)! For help, type "help"( or "\?")?/i, (_m, t) => `서버가 켜졌어요! (${(+t).toFixed(1)}초) 도움말은 "help" 를 입력하세요`],
  [/Stopping (the )?server/i, "서버를 끄는 중이에요"],
  [/Saving players/i, "플레이어 정보를 저장하는 중이에요"],
  [/Saving worlds/i, "월드를 저장하는 중이에요"],
  [/Saving chunks for level '([^']+)'\/(\S+)/i, (_m, w, d) => `"${w}" ${d} 청크 저장 중`],
  [/ThreadedAnvilChunkStorage( \([^)]*\))?: All chunks are saved/i, "청크 저장 완료"],
  [/ThreadedAnvilChunkStorage: All dimensions are saved/i, "모든 차원 저장 완료"],
  [/Flushing Chunk IO/i, "청크를 디스크에 쓰는 중이에요"],
  [/Closing Thread Pool/i, "작업을 정리하는 중이에요"],
  [/Closing Server/i, "서버를 닫는 중이에요"],
  [/Can't keep up! Is the server overloaded\? Running (\d+)ms or (\d+) ticks behind/i, (_m, ms, t) => `서버가 버거워해요! (${ms}ms · ${t}틱 늦음) 사양을 올리거나 플러그인을 줄여 보세요`],
  [/There are (\d+) of a max of (\d+) players online:?/i, (_m, n, max) => `접속 중 ${n}명 / 최대 ${max}명:`],
  [/UUID of player (\S+) is (\S+)/i, (_m, p, u) => `${p} 님의 UUID: ${u}`],
  [/(\S+?)(\[[^\]]*\])? logged in with entity id \d+ at \(([^)]*)\)/i, (_m, p) => `${p} 님이 접속했어요`],
  [/(\S+) joined the game/i, (_m, p) => `${p} 님이 들어왔어요`],
  [/(\S+) left the game/i, (_m, p) => `${p} 님이 나갔어요`],
  [/(\S+) lost connection: (.*)/i, (_m, p, r) => `${p} 님 연결이 끊겼어요: ${r}`],
  [/(\S+) issued server command: (.*)/i, (_m, p, c) => `${p} 님이 명령어를 썼어요: ${c}`],
  [/Made (\S+) a server operator/i, (_m, p) => `${p} 님을 관리자(OP)로 만들었어요`],
  [/Made (\S+) no longer a server operator/i, (_m, p) => `${p} 님의 관리자(OP)를 뺐어요`],
  [/Banned IP address (\S+)/i, (_m, ip) => `IP ${ip} 를 밴했어요`],
  [/Unbanned IP address (\S+)/i, (_m, ip) => `IP ${ip} 밴을 풀었어요`],
  [/Banned (\S+): (.*)/i, (_m, p, r) => `${p} 님을 밴했어요: ${r}`],
  [/Unbanned (\S+)/i, (_m, p) => `${p} 님 밴을 풀었어요`],
  [/Kicked (\S+): (.*)/i, (_m, p, r) => `${p} 님을 내보냈어요: ${r}`],
  [/Added (\S+) to the whitelist/i, (_m, p) => `${p} 님을 화이트리스트에 넣었어요`],
  [/Removed (\S+) from the whitelist/i, (_m, p) => `${p} 님을 화이트리스트에서 뺐어요`],
  [/Whitelist is now turned on/i, "화이트리스트를 켰어요"],
  [/Whitelist is now turned off/i, "화이트리스트를 껐어요"],
  [/Set the time to (\d+)/i, (_m, t) => `시간을 ${t} 으로 바꿨어요`],
  [/Set the weather to (\w+)/i, (_m, w) => `날씨를 ${w === "clear" ? "맑음" : w === "rain" ? "비" : w === "thunder" ? "천둥" : w} 으로 바꿨어요`],
  [/Set own game mode to (\w+) Mode/i, (_m, g) => `게임 모드를 ${GAMEMODE[g.toLowerCase()] ?? g} 으로 바꿨어요`],
  [/Unknown or incomplete command, see below for error/i, "없거나 덜 쓴 명령어예요. 아래를 확인하세요"],
  [/Unknown command\. Type "\/?help" for help\./i, "없는 명령어예요. \"help\" 를 입력해 보세요"],
  [/You need to agree to the EULA in order to run the server\. Go to eula\.txt for more info\./i, "서버를 켜려면 EULA 에 동의해야 해요 (eula.txt)"],
  [/Failed to load properties from file: (.*)/i, (_m, f) => `설정 파일을 읽지 못했어요: ${f}`],
  [/\*\*\*\* FAILED TO BIND TO PORT!/i, "**** 포트를 열지 못했어요!"],
  [/Perhaps a server is already running on that port\?/i, "이미 그 포트로 다른 서버가 켜져 있을 수 있어요"],
  [/Enabling (\S+) v?([\w.\-+]+)/i, (_m, p, v) => `플러그인 ${p} ${v} 켜는 중`],
  [/Disabling (\S+) v?([\w.\-+]+)/i, (_m, p, v) => `플러그인 ${p} ${v} 끄는 중`],
  [/Loading (\S+) v?([\w.\-+]+)$/i, (_m, p, v) => `플러그인 ${p} ${v} 불러오는 중`],
  [/Server permissions file permissions\.yml is empty, ignoring it/i, "permissions.yml 이 비어 있어서 건너뛰어요"],
  [/Running delayed init tasks/i, "남은 준비 작업을 하는 중이에요"],
  [/Using (\d+) threads for Netty based IO/i, (_m, n) => `네트워크 처리에 스레드 ${n}개 사용`],
  [/Environment: (.*)/i, (_m, e) => `환경: ${e}`],
  [/This server is running (.+) version (.+)/i, (_m, a, b) => `이 서버는 ${a} ${b} 로 돌아가요`],

  // ── Node.js · Python · Java ──
  [/npm WARN/g, "npm 경고"],
  [/npm ERR!/g, "npm 오류!"],
  [/added (\d+) packages?(?:, and audited (\d+) packages?)? in ([\d.]+m?s)/i, (_m, a, _b, t) => `패키지 ${a}개 설치 완료 (${t})`],
  [/found 0 vulnerabilities/i, "보안 문제 없음"],
  [/Traceback \(most recent call last\):/i, "오류가 났어요 (아래가 오류가 난 위치):"],
  [/ModuleNotFoundError: No module named '([^']+)'/i, (_m, m) => `"${m}" 모듈이 없어요. 패키지를 설치해 주세요 (pip install ${m})`],
  [/Error: Cannot find module '([^']+)'/i, (_m, m) => `"${m}" 모듈이 없어요. 패키지를 설치해 주세요 (npm install)`],
  [/Error: listen EADDRINUSE: address already in use (\S+)/i, (_m, a) => `${a} 은(는) 이미 쓰는 중이에요`],
  [/Exception in thread "([^"]+)"/i, (_m, t) => `"${t}" 에서 오류가 났어요`],
];

/** 로그 등급 (INFO · WARN · ERROR) */
const LEVELS: Rule[] = [
  [/([\/\s\[])INFO\]/g, "$1정보]"],
  [/([\/\s\[])WARN(ING)?\]/g, "$1경고]"],
  [/([\/\s\[])ERROR\]/g, "$1오류]"],
  [/\[Pterodactyl Daemon\]/g, "[Audest]"],
  [/container@pterodactyl~/g, "Audest~"],
];

/** 한 줄을 한국어로. ANSI 색 코드는 그대로 둔다 */
export function logKo(line: string): string {
  let out = line;
  for (const [re, to] of RULES) {
    re.lastIndex = 0;
    if (re.test(out)) { re.lastIndex = 0; out = out.replace(re, to as never); break; }
  }
  for (const [re, to] of LEVELS) { re.lastIndex = 0; out = out.replace(re, to as string); }
  return out;
}
