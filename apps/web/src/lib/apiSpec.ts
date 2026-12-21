// 공개 API(/v1) 명세. 문서 화면(docs.audest.kr/api)과 OpenAPI(api.audest.kr/v1/openapi.json)가 모두 이 값을 쓴다.
// 엔드포인트를 더하거나 바꾸면 여기만 고치면 된다.

export type Field = { name: string; type: string; required?: boolean; desc: string; example?: unknown };
export type Endpoint = {
  id: string; group: string; method: "GET" | "POST"; path: string; scope: string; title: string; desc: string;
  params?: Field[]; body?: Field[]; response: unknown; errors?: [number, string][];
};

export const SCOPES: [string, string][] = [
  ["servers:read", "서버 목록과 상태 보기"],
  ["servers:power", "서버 켜기 · 끄기 · 재시작"],
  ["servers:console", "콘솔 명령 · 로그 (MCP)"],
  ["servers:backup", "백업 만들기 (MCP)"],
  ["domains:read", "도메인 · DNS 보기 (MCP)"],
  ["domains:write", "DNS 레코드 바꾸기 (MCP)"],
  ["servers:deploy", "Git 배포 시작"],
  ["usage:read", "사용량 보기"],
  ["mail:send", "내 도메인 주소로 메일 보내기"],
  ["*", "위 권한 전부"],
];

export const ERRORS: [number, string, string][] = [
  [400, "bad_request", "보낸 값이 맞지 않아요. error 에 이유가 있어요."],
  [401, "unauthorized", "토큰이 없거나, 틀렸거나, 계정이 막혔어요."],
  [403, "forbidden", "토큰에 그 권한이 없거나, 이 서버에 쓸 수 없는 토큰이에요."],
  [404, "not_found", "서버나 주소가 없어요."],
  [429, "rate_limited", "1분에 120번을 넘겼어요. 잠시 뒤 다시 보내 주세요."],
  [500, "server_error", "우리 쪽 문제예요. 계속되면 고객지원에 알려 주세요."],
  [503, "unavailable", "서버가 있는 노드에 잠시 닿지 못했어요. 잠시 뒤 다시 보내 주세요."],
];

const SID: Field = { name: "id", type: "string (uuid)", required: true, desc: "서버 ID. 서버 화면 주소나 GET /v1/servers 에서 볼 수 있어요.", example: "b95b9eb7-4fc5-41d6-a88d-434db7d6e326" };
const server = { id: "b95b9eb7-4fc5-41d6-a88d-434db7d6e326", name: "마크 서버", status: "ACTIVE", category: "MINECRAFT", expiresAt: "2027-01-19T05:00:00.000Z" };

export const ENDPOINTS: Endpoint[] = [
  {
    id: "list-servers", group: "서버", method: "GET", path: "/v1/servers", scope: "servers:read", title: "내 서버 목록 보기",
    desc: "내가 가진 서버를 모두 돌려줘요. 서버 하나에만 쓰는 토큰이면 그 서버만 나와요.",
    response: { data: [server] },
  },
  {
    id: "get-server", group: "서버", method: "GET", path: "/v1/servers/{id}", scope: "servers:read", title: "서버 상태 보기",
    desc: "서버 정보와 지금 쓰고 있는 자원을 돌려줘요. 노드에 닿지 못하면 resources 는 null 이에요.",
    params: [SID],
    response: { data: { ...server, resources: { state: "running", cpuPercent: 12.5, memoryMb: 2148.3, memoryLimitMb: 4096, diskMb: 3120.7, diskLimitMb: 20480, netRxBytes: 182736451, netTxBytes: 92837412, uptimeMs: 7265000 } } },
    errors: [[404, "서버가 없거나 볼 권한이 없어요."]],
  },
  {
    id: "power", group: "서버", method: "POST", path: "/v1/servers/{id}/power", scope: "servers:power", title: "서버 켜기 · 끄기",
    desc: "서버를 켜고, 끄고, 다시 켜요. kill 은 저장하지 않고 바로 꺼요. 마인크래프트 서버는 EULA에 동의한 뒤에만 켤 수 있어요.",
    params: [SID],
    body: [{ name: "signal", type: '"start" | "stop" | "restart" | "kill"', required: true, desc: "할 일", example: "restart" }],
    response: { ok: true },
    errors: [[400, "signal 값이 틀렸거나, EULA 동의가 필요해요."]],
  },
  {
    id: "deploy", group: "서버", method: "POST", path: "/v1/servers/{id}/deploy", scope: "servers:deploy", title: "GitHub에서 배포하기",
    desc: "서버 화면의 GitHub 배포에 연결한 저장소를 받아 배포해요. 배포는 뒤에서 이어지고, 결과는 서버 화면의 배포 기록에서 볼 수 있어요.",
    params: [SID],
    body: [{ name: "sha", type: "string", desc: "배포할 커밋. 비우면 연결한 브랜치의 최신 커밋이에요.", example: "3f9c2a1" }],
    response: { data: { deploymentId: "8e3c6b0a-2f43-4f0e-9c5a-1d2b3c4d5e6f", commit: "3f9c2a1d8e7b6a5c4d3e2f1a0b9c8d7e6f5a4b3c" } },
    errors: [[400, "Git 배포가 연결되지 않았어요."]],
  },
  {
    id: "server-usage", group: "사용량", method: "GET", path: "/v1/servers/{id}/usage", scope: "usage:read", title: "서버 사용량 보기",
    desc: "최근 24시간의 CPU · 메모리 · 디스크 기록을 오래된 것부터 돌려줘요.",
    params: [SID],
    response: { data: [{ cpu: 8.2, memoryMb: 2011, diskMb: 3118, at: "2026-12-21T03:00:00.000Z" }, { cpu: 11.7, memoryMb: 2093, diskMb: 3120, at: "2026-12-21T03:05:00.000Z" }] },
  },
  {
    id: "account-usage", group: "사용량", method: "GET", path: "/v1/usage", scope: "usage:read", title: "포인트 · 서버 수 보기",
    desc: "서버 수와 남은 포인트를 돌려줘요.",
    response: { data: { servers: 3, points: 12500 } },
  },
  {
    id: "send-mail", group: "메일", method: "POST", path: "/v1/mail", scope: "mail:send", title: "내 도메인으로 메일 보내기",
    desc: "내 도메인 주소로 메일을 보내요. 도메인 화면의 메일 보내기를 켠 도메인만 돼요. 가입 인증 · 알림 메일처럼 받는 사람이 원한 메일에만 써 주세요.",
    body: [
      { name: "from", type: "string", required: true, desc: "보내는 주소. 내 도메인이어야 해요.", example: "noreply@myserver.kr" },
      { name: "name", type: "string", desc: "보내는 이름", example: "내 서버" },
      { name: "to", type: "string | string[]", required: true, desc: "받는 주소. 한 번에 20명까지예요.", example: "friend@example.com" },
      { name: "subject", type: "string", required: true, desc: "제목 (200자까지)", example: "가입을 환영해요" },
      { name: "text", type: "string", desc: "글 본문. text 와 html 중 하나는 있어야 해요.", example: "서버에 오신 걸 환영해요." },
      { name: "html", type: "string", desc: "HTML 본문" },
      { name: "replyTo", type: "string", desc: "답장 받을 주소" },
    ],
    response: { id: "<20261221030512.a1b2c3@myserver.kr>" },
    errors: [[400, "내 도메인이 아니거나, 메일 보내기가 꺼져 있거나, 본문이 없어요."]],
  },
];

export const GROUPS = [...new Set(ENDPOINTS.map((e) => e.group))];
const GROUP_DESC: Record<string, string> = { 서버: "서버 목록 · 정보 · 전원 · 배포", 사용량: "서버와 계정의 사용량", 메일: "내 도메인 주소로 메일 보내기" };

// ───── 예시 코드 ─────
const exampleBody = (e: Endpoint) => e.body ? Object.fromEntries(e.body.filter((f) => f.required || f.example !== undefined).map((f) => [f.name, f.example])) : null;
const fill = (p: string) => p.replace("{id}", "$SERVER_ID");
export function samples(e: Endpoint, base: string): { curl: string; js: string; python: string } {
  const body = exampleBody(e), url = `${base}${fill(e.path)}`;
  const curl = [`curl${e.method === "POST" ? " -X POST" : ""} "${url}"`, `  -H "Authorization: Bearer $AUDE_TOKEN"`, ...(body ? [`  -H "Content-Type: application/json"`, `  -d '${JSON.stringify(body)}'`] : [])].join(" \\\n");
  const jsUrl = "`" + base + e.path.replace("{id}", "${SERVER_ID}") + "`";
  const js = `const res = await fetch(${jsUrl}, {
  method: "${e.method}",
  headers: {
    Authorization: \`Bearer \${process.env.AUDE_TOKEN}\`,${body ? `\n    "Content-Type": "application/json",` : ""}
  },${body ? `\n  body: JSON.stringify(${JSON.stringify(body, null, 2).replace(/\n/g, "\n  ")}),` : ""}
});
if (!res.ok) throw new Error((await res.json()).error);
const data = await res.json();`;
  const py = `import os, requests

res = requests.${e.method.toLowerCase()}(
    f"${base}${e.path.replace("{id}", "{os.environ['SERVER_ID']}")}",
    headers={"Authorization": f"Bearer {os.environ['AUDE_TOKEN']}"},${body ? `\n    json=${JSON.stringify(body).replace(/true/g, "True").replace(/false/g, "False").replace(/null/g, "None")},` : ""}
    timeout=30,
)
res.raise_for_status()
data = res.json()`;
  return { curl, js, python: py };
}

// ───── OpenAPI 3.1 ─────
const schemaOf = (v: unknown): object => {
  if (Array.isArray(v)) return { type: "array", items: v.length ? schemaOf(v[0]) : {} };
  if (v === null) return { type: "null" };
  if (typeof v === "object") return { type: "object", properties: Object.fromEntries(Object.entries(v as Record<string, unknown>).map(([k, x]) => [k, schemaOf(x)])) };
  return { type: typeof v === "number" ? "number" : typeof v === "boolean" ? "boolean" : "string", example: v };
};
const fieldSchema = (f: Field) => ({ type: f.type.includes("[]") ? ["string", "array"] : f.type.startsWith('"') ? "string" : f.type.split(" ")[0], description: f.desc, ...(f.type.startsWith('"') ? { enum: f.type.split("|").map((x) => x.trim().replace(/"/g, "")) } : {}), ...(f.example !== undefined ? { example: f.example } : {}) });
export function openApi(base: string) {
  const paths: Record<string, Record<string, object>> = {};
  for (const e of ENDPOINTS) {
    (paths[e.path] ??= {})[e.method.toLowerCase()] = {
      operationId: e.id, tags: [e.group], summary: e.title, description: `${e.desc}\n\n권한: \`${e.scope}\``,
      security: [{ bearer: [] }],
      parameters: (e.params ?? []).map((p) => ({ name: p.name, in: "path", required: true, description: p.desc, schema: { type: "string", format: "uuid" }, example: p.example })),
      ...(e.body ? { requestBody: { required: e.body.some((f) => f.required), content: { "application/json": { schema: { type: "object", required: e.body.filter((f) => f.required).map((f) => f.name), properties: Object.fromEntries(e.body.map((f) => [f.name, fieldSchema(f)])) } } } } } : {}),
      responses: {
        200: { description: "성공", content: { "application/json": { schema: schemaOf(e.response), example: e.response } } },
        ...Object.fromEntries(ERRORS.map(([code, , d]) => [code, { $ref: `#/components/responses/E${code}`, description: d }])),
      },
    };
  }
  return {
    openapi: "3.1.0",
    info: { title: "Audest API", version: "1.0.0", description: "Audest 서버를 코드로 다루는 API예요. 모든 요청에 `Authorization: Bearer aude_...` 헤더가 필요해요.", contact: { name: "Audest 고객지원", url: "https://dash.audest.kr/support" }, license: { name: "Audest 이용약관", url: "https://audest.kr/legal/terms" } },
    servers: [{ url: base }],
    tags: GROUPS.map((g) => ({ name: g, description: GROUP_DESC[g] ?? g })),
    paths,
    components: {
      securitySchemes: { bearer: { type: "http", scheme: "bearer", description: "계정 설정 › 개발자에서 만든 aude_ 로 시작하는 토큰" } },
      schemas: { Error: { type: "object", required: ["error"], properties: { error: { type: "string", description: "사람이 읽는 오류 메시지" } } } },
      responses: Object.fromEntries(ERRORS.map(([code, , d]) => [`E${code}`, { description: d, content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } }])),
    },
  };
}
