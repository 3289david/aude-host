// Pterodactyl Panel API 클라이언트
// - Application API (관리용): PTERO_APP_KEY
// - Client API (서버 조작용, 루트 관리자 계정의 클라이언트 키): PTERO_CLIENT_KEY
import { env } from "./env";

export class PteroError extends Error {
  constructor(public status: number, public body: unknown, message: string) {
    super(message);
  }
}

type Json = Record<string, unknown>;

async function call<T>(kind: "application" | "client", method: string, path: string, body?: unknown, raw = false, asText = false): Promise<T> {
  // 관리자 키로 부르는 주소라, 번호 자리에 ../ 를 넣어 다른 손님의 서버로 넘어가지 못하게 막는다
  if (/[\\#\s]|\/(\.|%2e){1,2}(\/|$)/i.test(path.split("?")[0]!)) throw new PteroError(400, null, "잘못된 요청이에요.");
  const base = env("PTERO_URL").replace(/\/$/, "");
  const key = kind === "application" ? env("PTERO_APP_KEY") : env("PTERO_CLIENT_KEY");
  const res = await fetch(`${base}/api/${kind}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${key}`,
      Accept: "application/json",
      ...(body !== undefined && !raw ? { "Content-Type": "application/json" } : {}),
      ...(raw ? { "Content-Type": "text/plain" } : {}),
    },
    body: body === undefined ? undefined : raw ? (body as string) : JSON.stringify(body),
  });
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  // 파일 내용은 글자 그대로 (.json 파일이 데이터로 바뀌면 화면이 비고 저장도 안 된다)
  if (asText && res.ok) return text as T;
  let parsed: unknown = text;
  try { parsed = text ? JSON.parse(text) : undefined; } catch { /* plain text */ }
  if (!res.ok) {
    const detail = (parsed as { errors?: { detail?: string }[] })?.errors?.[0]?.detail ?? res.statusText;
    throw new PteroError(res.status, parsed, `Pterodactyl ${method} ${path} 실패: ${detail}`);
  }
  return parsed as T;
}

const app = <T = Json>(m: string, p: string, b?: unknown) => call<T>("application", m, p, b);
const client = <T = Json>(m: string, p: string, b?: unknown) => call<T>("client", m, p, b);

type Attr<T> = { object: string; attributes: T };
type List<T> = { object: "list"; data: Attr<T>[]; meta?: { pagination?: { total_pages: number; current_page: number } } };

/**
 * 패널 버전: PTERO_VERSION=2 면 Pterodactyl v2 (v2.0.0-beta 이상).
 * v2 는 nest 가 없고 에그가 /eggs 에 바로 있다. 나머지 API 경로는 v1 과 같다.
 */
export const isPteroV2 = () => (process.env.PTERO_VERSION ?? "1").trim().startsWith("2");

async function allPages<T>(path: string): Promise<T[]> {
  const out: T[] = [];
  let page = 1;
  for (;;) {
    const sep = path.includes("?") ? "&" : "?";
    const r = await app<List<T>>("GET", `${path}${sep}page=${page}&per_page=100`);
    out.push(...r.data.map((d) => d.attributes));
    const pg = r.meta?.pagination;
    if (!pg || pg.current_page >= pg.total_pages) break;
    page++;
  }
  return out;
}

// ───────── Application API ─────────
export type PteroUser = { id: number; uuid: string; username: string; email: string };
export type PteroServer = {
  id: number; uuid: string; identifier: string; name: string; suspended: boolean; user: number;
  /** installing · install_failed · reinstall_failed · suspended · null(정상) */ status?: string | null;
  limits: { memory: number; disk: number; cpu: number; swap: number; io: number };
  feature_limits: { databases: number | null; allocations: number; backups: number };
  allocation: number; node: number; egg: number; container: { startup_command: string; image: string; environment: Record<string, string> };
};
export type PteroEgg = {
  id: number; name: string; description: string | null; docker_image: string; docker_images: Record<string, string>; startup: string;
  relationships?: { variables?: { data: Attr<{ env_variable: string; default_value: string; name: string; user_editable: boolean }>[] } };
};
export type PteroAllocation = { id: number; ip: string; alias: string | null; port: number; assigned: boolean };
export type PteroNode = { id: number; name: string; location_id: number; memory: number; disk: number; allocated_resources: { memory: number; disk: number }; maintenance_mode: boolean };

export const ptero = {
  async findUserByEmail(email: string): Promise<PteroUser | null> {
    const r = await app<List<PteroUser>>("GET", `/users?filter[email]=${encodeURIComponent(email)}`);
    return r.data[0]?.attributes ?? null;
  },
  async createUser(input: { email: string; username: string; first_name: string; last_name: string; external_id?: string }): Promise<PteroUser> {
    const r = await app<Attr<PteroUser>>("POST", "/users", input);
    return r.attributes;
  },
  async listNodes(): Promise<PteroNode[]> {
    return allPages<PteroNode>("/nodes");
  },
  async getNode(id: number): Promise<PteroNode> {
    return (await app<Attr<PteroNode>>("GET", `/nodes/${id}`)).attributes;
  },
  async freeAllocations(nodeId: number, count: number): Promise<PteroAllocation[]> {
    const all = await allPages<PteroAllocation>(`/nodes/${nodeId}/allocations`);
    return all.filter((a) => !a.assigned).slice(0, count);
  },
  async listNests(): Promise<{ id: number; name: string }[]> {
    // v2: nest 가 없어서 "전체" 하나로 묶는다 (id 0)
    if (isPteroV2()) return [{ id: 0, name: "전체 에그" }];
    return allPages<{ id: number; name: string }>("/nests");
  },
  async listEggs(nestId: number): Promise<PteroEgg[]> {
    if (isPteroV2()) return allPages<PteroEgg>("/eggs?include=variables");
    const r = await app<List<PteroEgg>>("GET", `/nests/${nestId}/eggs?include=variables`);
    return r.data.map((d) => d.attributes);
  },
  async getEgg(nestId: number | null, eggId: number): Promise<PteroEgg> {
    if (isPteroV2() || !nestId) return (await app<Attr<PteroEgg>>("GET", `/eggs/${eggId}?include=variables`)).attributes;
    return (await app<Attr<PteroEgg>>("GET", `/nests/${nestId}/eggs/${eggId}?include=variables`)).attributes;
  },
  async createServer(input: {
    name: string; user: number; egg: number; docker_image: string; startup: string;
    environment: Record<string, string>;
    limits: { memory: number; swap: number; disk: number; io: number; cpu: number };
    feature_limits: { databases: number | null; allocations: number; backups: number };
    allocation: { default: number; additional?: number[] };
    external_id?: string;
  }): Promise<PteroServer> {
    return (await app<Attr<PteroServer>>("POST", "/servers", { ...input, start_on_completion: true })).attributes;
  },
  async getServer(id: number): Promise<PteroServer> {
    return (await app<Attr<PteroServer>>("GET", `/servers/${id}`)).attributes;
  },
  async updateBuild(id: number, current: PteroServer, limits: { memory: number; disk: number; cpu: number }, feature?: Partial<PteroServer["feature_limits"]>) {
    return app("PATCH", `/servers/${id}/build`, {
      allocation: current.allocation,
      memory: limits.memory, swap: current.limits.swap, disk: limits.disk, io: current.limits.io, cpu: limits.cpu,
      feature_limits: { ...current.feature_limits, ...feature },
    });
  },
  async setUserPassword(id: number, current: PteroUser, password: string) {
    return app("PATCH", `/users/${id}`, { email: current.email, username: current.username, first_name: "Aude", last_name: "User", password });
  },
  async getUser(id: number): Promise<PteroUser> {
    return (await app<Attr<PteroUser>>("GET", `/users/${id}`)).attributes;
  },
  async updateDetails(id: number, input: { name: string; user: number; external_id?: string; description?: string }) {
    return app("PATCH", `/servers/${id}/details`, input);
  },
  async updateStartup(id: number, input: { startup: string; environment: Record<string, string>; egg: number; image: string; skip_scripts: boolean }) {
    return app("PATCH", `/servers/${id}/startup`, input);
  },
  /** 꺼진 서버의 마지막 로그 (콘솔 연결은 켜져 있을 때만 로그를 준다) */
  async nodeLogs(nodeId: number, uuid: string): Promise<string[]> {
    const node = (await app<Attr<PteroNode & { fqdn: string; scheme: string; daemon_listen: number }>>("GET", `/nodes/${nodeId}`)).attributes;
    const { token } = await app<{ token: string }>("GET", `/nodes/${nodeId}/configuration`);
    const res = await fetch(`${node.scheme}://${node.fqdn}:${node.daemon_listen}/api/servers/${uuid}/logs?size=100`, { headers: { Authorization: `Bearer ${token}`, Accept: "application/json" }, signal: AbortSignal.timeout(6000) });
    if (!res.ok) throw new Error(`로그를 읽지 못했어요 (${res.status})`);
    return ((await res.json()) as { data?: string[] }).data ?? [];
  },
  suspend: (id: number) => app("POST", `/servers/${id}/suspend`),
  unsuspend: (id: number) => app("POST", `/servers/${id}/unsuspend`),
  reinstall: (id: number) => app("POST", `/servers/${id}/reinstall`),
  deleteServer: (id: number, force = false) => app("DELETE", `/servers/${id}${force ? "/force" : ""}`),
  // 노드 간 이전은 Pterodactyl 1.x Application API에 공개 엔드포인트가 없다.
  // Wings 전송 기능은 관리자 패널의 내부 경로(/admin/servers/view/{id}/manage/transfer)로만 노출되므로
  // 관리자 패널 세션이 필요하다. 이 플랫폼에서는 백업 → 새 노드 생성 → 복원 방식으로 이전한다(provisioning.migrateServer).
};

// ───────── Client API ─────────
export type ClientResources = {
  current_state: string; is_suspended: boolean;
  resources: { memory_bytes: number; cpu_absolute: number; disk_bytes: number; network_rx_bytes: number; network_tx_bytes: number; uptime: number };
};
export type FileObject = { name: string; mode: string; size: number; is_file: boolean; is_symlink: boolean; mimetype: string; created_at: string; modified_at: string };
export type Backup = { uuid: string; name: string; ignored_files: string[]; sha256_hash: string | null; bytes: number; created_at: string; completed_at: string | null; is_successful: boolean; is_locked: boolean };
export type PteroDatabase = { id: string; host: { address: string; port: number }; name: string; username: string; connections_from: string; max_connections: number; relationships?: { password?: { attributes: { password: string } } } };
export type Schedule = {
  id: number; name: string; cron: { day_of_week: string; day_of_month: string; month: string; hour: string; minute: string };
  is_active: boolean; only_when_online: boolean; last_run_at: string | null; next_run_at: string | null;
  relationships?: { tasks?: { data: Attr<ScheduleTask>[] } };
};
export type ScheduleTask = { id: number; sequence_id: number; action: "command" | "power" | "backup"; payload: string; time_offset: number; continue_on_failure: boolean };
export type StartupVar = { name: string; description: string; env_variable: string; default_value: string; server_value: string; is_editable: boolean; rules: string };
export type NetAlloc = { id: number; ip: string; ip_alias: string | null; port: number; notes: string | null; is_default: boolean };

const enc = encodeURIComponent;

export const pteroClient = {
  resources: async (ident: string) => (await client<Attr<ClientResources>>("GET", `/servers/${ident}/resources`)).attributes,
  details: async (ident: string) => (await client<Attr<Json>>("GET", `/servers/${ident}`)).attributes,
  websocket: async (ident: string) => (await client<{ data: { token: string; socket: string } }>("GET", `/servers/${ident}/websocket`)).data,
  power: (ident: string, signal: "start" | "stop" | "restart" | "kill") => client("POST", `/servers/${ident}/power`, { signal }),
  command: (ident: string, command: string) => client("POST", `/servers/${ident}/command`, { command }),

  // 파일
  listFiles: async (ident: string, dir: string) =>
    (await client<List<FileObject>>("GET", `/servers/${ident}/files/list?directory=${enc(dir)}`)).data.map((d) => d.attributes),
  readFile: (ident: string, file: string) => call<string>("client", "GET", `/servers/${ident}/files/contents?file=${enc(file)}`, undefined, false, true),
  writeFile: (ident: string, file: string, content: string) => call<void>("client", "POST", `/servers/${ident}/files/write?file=${enc(file)}`, content, true),
  downloadUrl: async (ident: string, file: string) => (await client<Attr<{ url: string }>>("GET", `/servers/${ident}/files/download?file=${enc(file)}`)).attributes.url,
  uploadUrl: async (ident: string) => (await client<Attr<{ url: string }>>("GET", `/servers/${ident}/files/upload`)).attributes.url,
  rename: (ident: string, root: string, from: string, to: string) => client("PUT", `/servers/${ident}/files/rename`, { root, files: [{ from, to }] }),
  copy: (ident: string, location: string) => client("POST", `/servers/${ident}/files/copy`, { location }),
  remove: (ident: string, root: string, files: string[]) => client("POST", `/servers/${ident}/files/delete`, { root, files }),
  mkdir: (ident: string, root: string, name: string) => client("POST", `/servers/${ident}/files/create-folder`, { root, name }),
  compress: async (ident: string, root: string, files: string[]) => (await client<Attr<FileObject>>("POST", `/servers/${ident}/files/compress`, { root, files })).attributes,
  decompress: (ident: string, root: string, file: string) => client("POST", `/servers/${ident}/files/decompress`, { root, file }),
  pull: (ident: string, url: string, directory: string, filename?: string) =>
    client("POST", `/servers/${ident}/files/pull`, { url, directory, ...(filename ? { filename, use_header: false } : { use_header: true }), foreground: true }),

  // 백업
  listBackups: async (ident: string) => (await client<List<Backup>>("GET", `/servers/${ident}/backups`)).data.map((d) => d.attributes),
  createBackup: async (ident: string, name?: string, locked = false) => (await client<Attr<Backup>>("POST", `/servers/${ident}/backups`, { name, is_locked: locked })).attributes,
  toggleBackupLock: (ident: string, uuid: string) => client("POST", `/servers/${ident}/backups/${uuid}/lock`),
  restoreBackup: (ident: string, uuid: string, truncate = false) => client("POST", `/servers/${ident}/backups/${uuid}/restore`, { truncate }),
  deleteBackup: (ident: string, uuid: string) => client("DELETE", `/servers/${ident}/backups/${uuid}`),
  backupDownloadUrl: async (ident: string, uuid: string) => (await client<Attr<{ url: string }>>("GET", `/servers/${ident}/backups/${uuid}/download`)).attributes.url,

  // 예약 작업
  // ── 서버 안 데이터베이스 (MySQL) ──
  listDatabases: async (ident: string) => (await client<List<PteroDatabase>>("GET", `/servers/${ident}/databases?include=password`)).data.map((d) => d.attributes),
  createDatabase: async (ident: string, database: string, remote = "%") => (await client<Attr<PteroDatabase>>("POST", `/servers/${ident}/databases?include=password`, { database, remote })).attributes,
  rotateDatabase: async (ident: string, id: string) => (await client<Attr<PteroDatabase>>("POST", `/servers/${ident}/databases/${id}/rotate-password?include=password`)).attributes,
  deleteDatabase: (ident: string, id: string) => client("DELETE", `/servers/${ident}/databases/${id}`),
  listSchedules: async (ident: string) => (await client<List<Schedule>>("GET", `/servers/${ident}/schedules?include=tasks`)).data.map((d) => d.attributes),
  createSchedule: async (ident: string, s: { name: string; minute: string; hour: string; day_of_month: string; month: string; day_of_week: string; is_active: boolean; only_when_online: boolean }) =>
    (await client<Attr<Schedule>>("POST", `/servers/${ident}/schedules`, s)).attributes,
  deleteSchedule: (ident: string, id: number) => client("DELETE", `/servers/${ident}/schedules/${id}`),
  executeSchedule: (ident: string, id: number) => client("POST", `/servers/${ident}/schedules/${id}/execute`),
  createTask: (ident: string, scheduleId: number, t: { action: ScheduleTask["action"]; payload: string; time_offset: number; continue_on_failure?: boolean }) =>
    client("POST", `/servers/${ident}/schedules/${scheduleId}/tasks`, t),
  deleteTask: (ident: string, scheduleId: number, taskId: number) => client("DELETE", `/servers/${ident}/schedules/${scheduleId}/tasks/${taskId}`),

  // 스타트업
  startup: async (ident: string) => {
    const r = await client<List<StartupVar> & { meta: { startup_command: string; raw_startup_command: string; docker_images: Record<string, string> } }>("GET", `/servers/${ident}/startup`);
    return { variables: r.data.map((d) => d.attributes), meta: r.meta };
  },
  setVariable: (ident: string, key: string, value: string) => client("PUT", `/servers/${ident}/startup/variable`, { key, value }),
  setDockerImage: (ident: string, docker_image: string) => client("PUT", `/servers/${ident}/settings/docker-image`, { docker_image }),
  reinstall: (ident: string) => client("POST", `/servers/${ident}/settings/reinstall`),

  // 네트워크
  allocations: async (ident: string) => (await client<List<NetAlloc>>("GET", `/servers/${ident}/network/allocations`)).data.map((d) => d.attributes),
  assignAllocation: async (ident: string) => (await client<Attr<NetAlloc>>("POST", `/servers/${ident}/network/allocations`)).attributes,
  setPrimaryAllocation: (ident: string, id: number) => client("POST", `/servers/${ident}/network/allocations/${id}/primary`),
  setAllocationNote: (ident: string, id: number, notes: string) => client("POST", `/servers/${ident}/network/allocations/${id}`, { notes }),
  deleteAllocation: (ident: string, id: number) => client("DELETE", `/servers/${ident}/network/allocations/${id}`),
};
