// AI 에게 보내면 안 되는 값을 가리고, 데이터베이스 명령이 얼마나 위험한지 가른다. (다른 것에 기대지 않는 순수한 함수만)
import { parseEnv } from "./envFile";

/** 가린 자리에 남는 표시. 이 글자가 든 내용은 다시 저장하지 못하게 막는다 (진짜 값이 지워진다) */
export const HIDDEN = "[숨김]";
const TOKEN = /(?<![\w-])[\w-]{23,30}\.[\w-]{6,7}\.[\w-]{27,45}(?![\w-])/g;
/** 디스코드 봇 토큰 모양: 첫 부분이 봇 번호(숫자)를 base64 로 바꾼 것이라 다른 글자와 헷갈리지 않는다 */
const isToken = (x: string) => /^\d{15,21}$/.test(Buffer.from(x.split(".")[0]!, "base64url").toString("latin1"));
export const findDiscordToken = (text: string): string | null => text.match(TOKEN)?.find(isToken) ?? null;

/** 봇 토큰 · 주소 안의 비밀번호를 가린다 */
export const maskText = (text: string) => text
  .replace(TOKEN, (x) => (isToken(x) ? HIDDEN : x))
  .replace(/(\b[a-z][a-z0-9+.-]*:\/\/[^:@\s\/"'\\]*):([^@\s\/"'\\]+)@/gi, `$1:${HIDDEN}@`);

const SECRET = /TOKEN|SECRET|PASS|PWD|KEY|AUTH|CRED|PRIVATE|WEBHOOK|COOKIE|SESSION|CERT|DSN|SALT|JWT|(^|_)(URL|URI)$/i;
export const isSecretName = (name: string) => SECRET.test(name);
/** 코드 · 설정 파일에 그대로 적힌 비밀번호: "password": "…" */
export const maskCode = (text: string) => maskText(text).replace(/((?:token|password|passwd|secret|api_?key|private_?key)["']?\s*[:=]\s*)(["'])([^"'\n]{6,})\2/gi, (all, a: string, q: string, v: string) => (/^(process\.env|\$\{|%)/.test(v) ? all : `${a}${q}${HIDDEN}${q}`));

/** 위로 올라가는 경로(..)는 어디를 가리키는지 알 수 없으니 비밀 파일로 본다 */
export const isEnvPath = (path: string) => /(^|[\\/])\.\.([\\/]|$)/.test(path) || /^\.env/i.test(path.split(/[\\/]/).filter((x) => x && x !== ".").pop()?.trim() ?? "");
/** 환경변수: 이름은 모두, 값은 비밀이 아닌 것만 */
export const envView = (text: string) => [...parseEnv(text)].map(([name, v]) => ({ name, filled: !!v, value: !v ? "" : isSecretName(name) || maskText(v) !== v ? HIDDEN : v.slice(0, 200) }));

export type Risk = "LOW" | "MEDIUM" | "HIGH";
/** 데이터에 든 낱말로 잘못 가르지 않게 따옴표 안을 뺀다. 주석 · 역슬래시가 있으면 어디까지가 글자인지 DB 마다 달라서 전부 본다 */
const bareSql = (q: string) => (/--|\/\*|#|\\|\$/.test(q) ? q : q.replace(/'(?:[^']|'')*'/g, "''")).toLowerCase()
  .replace(/\bon\s+(delete|update)\s+(cascade|restrict|no\s+action|set\s+null|set\s+default|current_timestamp)/g, " ").replace(/\bdo\s+(update\s+set|nothing)\b|\bduplicate\s+key\s+update\b|\bfor\s+(no\s+key\s+)?update\b/g, " insert ");
export function sqlRisk(q: string): Risk {
  const x = bareSql(q), list = x.split(";").map((s) => s.trim()).filter(Boolean);
  if (/\b(drop|truncate|delete|grant|revoke)\b/.test(x) || /\b(create|alter)\s+(or\s+replace\s+)?(user|role|database|system|function|procedure|trigger|extension|event|server)\b/.test(x)) return "HIGH";
  if (list.some((s) => /^(rename|replace|do|call|execute|exec|prepare|copy|load|reindex|vacuum|kill|shutdown|reset|lock|flush|handler)\b/.test(s) || (/\bupdate\b/.test(s) && !/\bwhere\b/.test(s)))) return "HIGH";
  if (/\b(set_config|pg_(terminate|cancel|read|write|ls|reload|sleep)\w*|lo_\w+|dblink\w*|load_file|query_to_xml\w*)\s*\(|\boutfile\b|\bdumpfile\b/.test(x)) return "HIGH";
  if (list.length && list.every((s) => /^(select|show|describe|desc|explain|with|table)\b/.test(s)) && !/\b(insert|update|alter|create|into|set|analyze|nextval|setval)\b/.test(x)) return "LOW";
  return "MEDIUM";
}
/** 비밀번호가 보이거나 바뀌는 SQL: 우리가 적어 둔 비밀번호와 달라져서 아무도 못 들어가게 된다 */
export const sqlTouchesPassword = (q: string) => /pg_authid|pg_shadow|mysql["`]?\s*\.\s*["`]?(user|global_priv)|authentication_string|\bidentified\b|\b(encrypted\s+)?password\s+('|null)|\bset\s+password\b/i.test(q);

const R_READ = /^(get|mget|strlen|exists|ttl|pttl|type|keys|scan|dbsize|hget|hmget|hgetall|hkeys|hvals|hlen|hexists|hscan|lrange|llen|lindex|smembers|scard|sismember|sscan|zrange|zrevrange|zscore|zcard|zrank|zcount|zscan|getrange|ping|time|info|memory|xrange|xlen|randomkey|object)$/i;
const R_BAD = /^(flushall|flushdb|del|unlink|getdel|rename|renamenx|eval|evalsha|fcall|script|function|shutdown|slaveof|replicaof|failover|cluster|module|migrate|restore|swapdb|client|bgrewriteaof|debug|spop|ltrim|hdel|lrem|srem|zrem|xtrim|xdel|zremrangebyrank|zremrangebyscore|sort)$/i;
export const redisRisk = (text: string): Risk => { const c = text.trim().split(/\s+/)[0] ?? ""; return R_READ.test(c) ? "LOW" : R_BAD.test(c) ? "HIGH" : "MEDIUM"; };
/** 설정 · 계정 명령: 비밀번호가 보이거나 연결이 끊긴다 */
export const redisBlocked = (text: string) => /^["']?(config|acl|auth|hello|reset|quit)\b/i.test(text.trim());

/** 서버 주인에게 물어봐야 하는 콘솔 명령. 앞에 / 나 minecraft: 를 붙이거나 execute … run 으로 감싸도, 여러 줄이나 && ; | 로 이어 붙여도 알아본다 */
const DANGER = /(^|\brun\s+)\/?([a-z0-9_-]+:)?(stop|op|deop|ban|ban-ip|pardon|pardon-ip|kill|whitelist\s+off|rm|shutdown|reboot|halt|lp|luckperms|pex|sudo)(?![\w-])/i;
export const dangerousCommand = (text: string) => text.split(/[\r\n\u2028\u2029;&|]+/).some((x) => DANGER.test(x.trim()));

/** 리눅스 셸 명령: 막을 것을 다 적을 수는 없으니, 보기만 하는 명령 하나가 아니면 모두 물어본다 */
export const shellReadOnly = (text: string) => /^(ls|cat|head|tail|pwd|df|du|free|uptime|ps|whoami|uname|wc|which|journalctl|systemctl\s+status)(\s[^;&|`$<>()\\\r\n]*)?$/.test(text.trim())
  && !/\.env|shadow|id_[a-z0-9]+|\.ssh|\.pem|\.key|--(vacuum|rotate|flush|relinquish|setup|update)/i.test(text);

/** 고치면 권한이 생기거나 막아 둔 것이 풀리는 파일 */
const GUARDED = /^(ops\.json|whitelist\.json|banned-(players|ips)\.json|ops\.txt|server\.properties|permissions\.ya?ml|eula\.txt|authorized_keys)$/i;
export const isGuardedPath = (path: string) => GUARDED.test(path.split(/[\\/]/).filter((x) => x && x !== ".").pop()?.trim() ?? "");

export type ScheduleTaskLike = { action?: unknown; payload?: unknown };
/** 예약 작업이 하는 일: 바로 시키면 물어볼 일은 예약으로 시켜도 물어본다 */
export const scheduleRisk = (tasks: unknown): Risk => !Array.isArray(tasks) || (tasks as ScheduleTaskLike[]).some((x) => {
  const p = String(x?.payload ?? "").trim();
  return x?.action === "command" ? dangerousCommand(p) : x?.action === "power" ? !/^(start|restart)$/.test(p) : x?.action !== "backup";
}) ? "HIGH" : "MEDIUM";
