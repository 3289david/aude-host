// LXC 에이전트(apps/lxc-agent) HTTP 클라이언트
import { hmacSha256Hex } from "./security";

export type LxcNodeRef = { agentUrl: string | null; agentSecret: string | null };

export type LxcStats = {
  state: string;
  cpuPercent: number;
  memoryBytes: number;
  memoryLimitBytes: number;
  diskBytes: number;
  netRxBytes: number;
  netTxBytes: number;
  ipv4: string[];
};

export type LxcFile = { name: string; is_file: boolean; size: number; modified_at: string; mode: string; mimetype: string; is_symlink: boolean; created_at: string };

function base(node: LxcNodeRef) {
  if (!node.agentUrl || !node.agentSecret) throw new Error("LXC 노드에 agentUrl/agentSecret 이 설정되지 않았습니다.");
  return { url: node.agentUrl.replace(/\/$/, ""), secret: node.agentSecret };
}

async function req<T>(node: LxcNodeRef, method: string, path: string, body?: unknown, rawBody?: Buffer | string): Promise<T> {
  const { url, secret } = base(node);
  const ts = Math.floor(Date.now() / 1000).toString();
  const payload = rawBody !== undefined ? "" : body !== undefined ? JSON.stringify(body) : "";
  const sig = hmacSha256Hex(secret, `${ts}.${method}.${path}.${payload}`);
  const res = await fetch(url + path, {
    method,
    headers: {
      "X-Aude-Ts": ts,
      "X-Aude-Sig": sig,
      ...(rawBody !== undefined ? { "Content-Type": "application/octet-stream" } : body !== undefined ? { "Content-Type": "application/json" } : {}),
    },
    body: rawBody !== undefined ? (rawBody as BodyInit) : body !== undefined ? payload : undefined,
  });
  const text = await res.text();
  let data: unknown = text;
  try { data = text ? JSON.parse(text) : undefined; } catch { /* text */ }
  if (!res.ok) {
    const msg = (data as { error?: string })?.error ?? res.statusText;
    throw new Error(`LXC 에이전트 ${method} ${path} 실패: ${msg}`);
  }
  return data as T;
}

const q = encodeURIComponent;

export const lxc = {
  create: (n: LxcNodeRef, input: { name: string; image: string; memoryMb: number; cpuPercent: number; diskMb: number; ip?: string; ports?: { start: number; count: number } }) =>
    req<{ ok: true; ipv4: string | null }>(n, "POST", "/containers", input),
  destroy: (n: LxcNodeRef, name: string) => req(n, "DELETE", `/containers/${q(name)}`),
  power: (n: LxcNodeRef, name: string, action: "start" | "stop" | "restart" | "kill") => req(n, "POST", `/containers/${q(name)}/power`, { action }),
  setLimits: (n: LxcNodeRef, name: string, limits: { memoryMb: number; cpuPercent: number; diskMb: number }) => req(n, "PUT", `/containers/${q(name)}/limits`, limits),
  stats: (n: LxcNodeRef, name: string) => req<LxcStats>(n, "GET", `/containers/${q(name)}/stats`),
  exec: (n: LxcNodeRef, name: string, command: string, timeoutSec = 60) =>
    req<{ code: number; stdout: string; stderr: string }>(n, "POST", `/containers/${q(name)}/exec`, { command, timeoutSec }),
  setupSsh: (n: LxcNodeRef, name: string, user: string) => req<{ user: string; password: string; port: number }>(n, "POST", `/containers/${q(name)}/ssh`, { user }),
  suspend: (n: LxcNodeRef, name: string) => req(n, "POST", `/containers/${q(name)}/power`, { action: "kill" }),
  reinstall: (n: LxcNodeRef, name: string, image: string) => req(n, "POST", `/containers/${q(name)}/reinstall`, { image }),

  // 파일시스템 (Pterodactyl 파일관리자와 같은 모양으로 응답)
  listFiles: (n: LxcNodeRef, name: string, dir: string) => req<LxcFile[]>(n, "GET", `/containers/${q(name)}/files?dir=${q(dir)}`),
  readFile: (n: LxcNodeRef, name: string, file: string) => req<{ content: string }>(n, "GET", `/containers/${q(name)}/files/content?file=${q(file)}`).then((r) => r.content),
  writeFile: (n: LxcNodeRef, name: string, file: string, content: string) => req(n, "PUT", `/containers/${q(name)}/files/content`, { file, content }),
  uploadFile: (n: LxcNodeRef, name: string, file: string, data: Buffer) => req(n, "PUT", `/containers/${q(name)}/files/raw?file=${q(file)}`, undefined, data),
  mkdir: (n: LxcNodeRef, name: string, root: string, folder: string) => req(n, "POST", `/containers/${q(name)}/files/mkdir`, { root, name: folder }),
  rename: (n: LxcNodeRef, name: string, root: string, from: string, to: string) => req(n, "POST", `/containers/${q(name)}/files/rename`, { root, from, to }),
  copy: (n: LxcNodeRef, name: string, location: string) => req(n, "POST", `/containers/${q(name)}/files/copy`, { location }),
  remove: (n: LxcNodeRef, name: string, root: string, files: string[]) => req(n, "POST", `/containers/${q(name)}/files/delete`, { root, files }),
  compress: (n: LxcNodeRef, name: string, root: string, files: string[]) => req<{ name: string }>(n, "POST", `/containers/${q(name)}/files/compress`, { root, files }),
  decompress: (n: LxcNodeRef, name: string, root: string, file: string) => req(n, "POST", `/containers/${q(name)}/files/decompress`, { root, file }),
  pull: (n: LxcNodeRef, name: string, url: string, directory: string) => req(n, "POST", `/containers/${q(name)}/files/pull`, { url, directory }),

  // 백업 (rootfs tar.gz)
  createBackup: (n: LxcNodeRef, name: string, backupName: string) => req<{ name: string; sizeBytes: number }>(n, "POST", `/containers/${q(name)}/backups`, { name: backupName }),
  restoreBackup: (n: LxcNodeRef, name: string, backupName: string) => req(n, "POST", `/containers/${q(name)}/backups/${q(backupName)}/restore`),
  deleteBackup: (n: LxcNodeRef, name: string, backupName: string) => req(n, "DELETE", `/containers/${q(name)}/backups/${q(backupName)}`),

  // 브라우저가 에이전트에 직접 붙는 서명 URL (콘솔 웹소켓, 파일/백업 다운로드)
  signedUrl(n: LxcNodeRef, path: string, ttlSec = 300, ws = false): string {
    const { url, secret } = base(n);
    const exp = Math.floor(Date.now() / 1000) + ttlSec;
    const sig = hmacSha256Hex(secret, `${exp}.${path}`);
    const sep = path.includes("?") ? "&" : "?";
    const full = `${url}${path}${sep}exp=${exp}&sig=${sig}`;
    return ws ? full.replace(/^http/, "ws") : full;
  },
};
