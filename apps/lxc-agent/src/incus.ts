// Incus(또는 LXD) CLI 래퍼. 모든 호출은 셸 없이 인자 배열로 실행해 주입을 막는다.
import { execFile, spawn } from "node:child_process";

export const BIN = process.env.LXC_BIN ?? "incus";

export class CmdError extends Error {
  constructor(public code: number, public stderr: string, msg: string) { super(msg); }
}

export function run(args: string[], opts: { input?: Buffer | string; timeoutMs?: number; maxBuffer?: number } = {}): Promise<{ stdout: Buffer; stderr: string; code: number }> {
  return new Promise((resolve, reject) => {
    const p = spawn(BIN, args, { stdio: ["pipe", "pipe", "pipe"] });
    const out: Buffer[] = [];
    let err = "";
    let size = 0;
    const max = opts.maxBuffer ?? 64 * 1024 * 1024;
    const timer = opts.timeoutMs ? setTimeout(() => p.kill("SIGKILL"), opts.timeoutMs) : null;
    p.stdout.on("data", (d: Buffer) => { size += d.length; if (size <= max) out.push(d); });
    p.stderr.on("data", (d) => (err += d));
    p.on("error", reject);
    p.on("close", (code) => { if (timer) clearTimeout(timer); resolve({ stdout: Buffer.concat(out), stderr: err, code: code ?? -1 }); });
    if (opts.input !== undefined) p.stdin.end(opts.input); else p.stdin.end();
  });
}

export async function ok(args: string[], opts: Parameters<typeof run>[1] = {}): Promise<string> {
  const r = await run(args, opts);
  if (r.code !== 0) throw new CmdError(r.code, r.stderr, `${args.slice(0, 2).join(" ")} 실패: ${r.stderr.trim().slice(0, 500)}`);
  return r.stdout.toString("utf8");
}

export function spawnRaw(args: string[]) {
  return spawn(BIN, args, { stdio: ["pipe", "pipe", "pipe"] });
}

export async function query<T>(path: string): Promise<T> {
  return JSON.parse(await ok(["query", path])) as T;
}

/** "ubuntu:24.04" → "images:ubuntu/24.04". 이미 원격:이미지 형식이면 그대로 */
export function imageRef(image: string): string {
  const m = /^(ubuntu|debian|alpine|rockylinux|almalinux|archlinux|fedora|centos):(.+)$/.exec(image);
  if (m) return `images:${m[1]}/${m[2]}`;
  return image;
}

export function exec(name: string, argv: string[], opts: Parameters<typeof run>[1] = {}) {
  return run(["exec", name, "--", ...argv], opts);
}

export async function execOk(name: string, argv: string[], opts: Parameters<typeof run>[1] = {}) {
  const r = await exec(name, argv, opts);
  if (r.code !== 0) throw new CmdError(r.code, r.stderr, r.stderr.trim().slice(0, 500) || `exit ${r.code}`);
  return r.stdout.toString("utf8");
}

export { execFile };
