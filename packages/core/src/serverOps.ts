// Pterodactyl / LXC 백엔드를 하나의 인터페이스로 묶는 서버 조작 계층
import WebSocket from "ws";
import { db, t, eq, desc } from "@aude/db";
import { env } from "./env";
import { ptero, pteroClient, type FileObject } from "./pterodactyl";
import { lxc, type LxcNodeRef } from "./lxc";

export type ServerRow = typeof t.servers.$inferSelect;
export type PowerAction = "start" | "stop" | "restart" | "kill";

export type Resources = {
  state: string;
  cpuPercent: number;
  memoryMb: number;
  memoryLimitMb: number;
  diskMb: number;
  diskLimitMb: number;
  netRxBytes: number;
  netTxBytes: number;
  uptimeMs: number;
};

export type UnifiedBackup = { id: string; name: string; bytes: number; createdAt: string; completed: boolean; successful: boolean; locked: boolean };

function ident(s: ServerRow): string {
  if (!s.pteroIdentifier) throw new Error("아직 서버를 준비하는 중이에요. 잠시 뒤 다시 열어 주세요.");
  return s.pteroIdentifier;
}

async function lxcNode(s: ServerRow): Promise<{ node: LxcNodeRef; name: string }> {
  if (!s.nodeId || !s.lxcName) throw new Error("LXC 컨테이너 정보가 없어요.");
  const node = await db.query.nodes.findFirst({ where: eq(t.nodes.id, s.nodeId) });
  if (!node) throw new Error("노드를 찾을 수 없어요.");
  return { node, name: s.lxcName };
}

export async function effectiveLimits(s: ServerRow) {
  const plan = await db.query.plans.findFirst({ where: eq(t.plans.id, s.planId) });
  if (!plan) throw new Error("플랜을 찾을 수 없어요.");
  const extraActive = !s.extraExpiresAt || s.extraExpiresAt > new Date();
  return {
    memoryMb: plan.memoryMb + (extraActive ? s.extraMemoryMb : 0),
    diskMb: plan.diskMb + (extraActive ? s.extraDiskMb : 0),
    cpuPercent: plan.cpuPercent + (extraActive ? s.extraCpuPercent : 0),
    plan,
  };
}

export const ops = {
  async power(s: ServerRow, action: PowerAction) {
    // 마크: 켜기 직전에 Audefend 게이트웨이와 PROXY protocol 설정을 맞춘다 (실패해도 켜기는 계속)
    if ((action === "start" || action === "restart") && s.category === "MINECRAFT") await import("./shieldEdge").then((m) => m.prepareStart(s)).catch(() => undefined);
    if (s.backend === "PTERODACTYL") return pteroClient.power(ident(s), action);
    const { node, name } = await lxcNode(s);
    return lxc.power(node, name, action);
  },

  async command(s: ServerRow, command: string) {
    if (s.backend === "PTERODACTYL") return pteroClient.command(ident(s), command);
    const { node, name } = await lxcNode(s);
    return lxc.exec(node, name, command);
  },

  /** 명령을 보내고 콘솔 출력을 waitMs 동안 수집 */
  async commandWithOutput(s: ServerRow, command: string, waitMs = 1500): Promise<string[]> {
    if (s.backend === "LXC") {
      const { node, name } = await lxcNode(s);
      const r = await lxc.exec(node, name, command);
      return (r.stdout + (r.stderr ? "\n" + r.stderr : "")).split("\n");
    }
    const { token, socket } = await pteroClient.websocket(ident(s));
    return new Promise((resolve, reject) => {
      const lines: string[] = [];
      let sent = false;
      const ws = new WebSocket(socket, { headers: { Origin: env("PTERO_URL").replace(/\/$/, "") } });
      const done = () => { try { ws.close(); } catch { /* ignore */ } resolve(lines); };
      const timer = setTimeout(done, waitMs + 4000);
      ws.on("open", () => ws.send(JSON.stringify({ event: "auth", args: [token] })));
      ws.on("message", (raw) => {
        const msg = JSON.parse(raw.toString()) as { event: string; args?: string[] };
        if (msg.event === "auth success" && !sent) {
          sent = true;
          ws.send(JSON.stringify({ event: "send command", args: [command] }));
          clearTimeout(timer);
          setTimeout(done, waitMs);
        } else if (msg.event === "console output" && sent && msg.args?.[0]) {
          lines.push(stripAnsi(msg.args[0]));
        }
      });
      ws.on("error", (e) => { clearTimeout(timer); reject(e); });
    });
  },

  /** 명령 여러 개를 한 번에 보내고 출력을 모은다 (게임 규칙 읽기 등) */
  async commandsWithOutput(s: ServerRow, commands: string[], waitMs = 2000): Promise<string[]> {
    if (s.backend === "LXC") {
      const out: string[] = [];
      for (const c of commands) out.push(...(await ops.commandWithOutput(s, c, 0)));
      return out;
    }
    const { token, socket } = await pteroClient.websocket(ident(s));
    return new Promise((resolve, reject) => {
      const lines: string[] = [];
      let sent = false;
      const ws = new WebSocket(socket, { headers: { Origin: env("PTERO_URL").replace(/\/$/, "") } });
      const done = () => { try { ws.close(); } catch { /* ignore */ } resolve(lines); };
      const timer = setTimeout(done, waitMs + 5000);
      ws.on("open", () => ws.send(JSON.stringify({ event: "auth", args: [token] })));
      ws.on("message", (raw) => {
        const msg = JSON.parse(raw.toString()) as { event: string; args?: string[] };
        if (msg.event === "auth success" && !sent) {
          sent = true;
          for (const c of commands) ws.send(JSON.stringify({ event: "send command", args: [c] }));
          clearTimeout(timer);
          setTimeout(done, waitMs);
        } else if (msg.event === "console output" && sent && msg.args?.[0]) lines.push(stripAnsi(msg.args[0]));
      });
      ws.on("error", (e) => { clearTimeout(timer); reject(e); });
    });
  },

  /** 최근 콘솔 로그 (Wings "send logs" 이벤트 / LXC 는 journalctl) */
  async recentLogs(s: ServerRow): Promise<string[]> {
    if (s.backend === "LXC") {
      const { node, name } = await lxcNode(s);
      const r = await lxc.exec(node, name, "journalctl -n 150 --no-pager 2>/dev/null || tail -n 150 /var/log/syslog");
      return r.stdout.split("\n");
    }
    const { token, socket } = await pteroClient.websocket(ident(s));
    const live = await new Promise<string[]>((resolve, reject) => {
      const lines: string[] = [];
      const ws = new WebSocket(socket, { headers: { Origin: env("PTERO_URL").replace(/\/$/, "") } });
      const finish = () => { try { ws.close(); } catch { /* ignore */ } resolve(lines); };
      const timer = setTimeout(finish, 6000);
      ws.on("open", () => ws.send(JSON.stringify({ event: "auth", args: [token] })));
      ws.on("message", (raw) => {
        const msg = JSON.parse(raw.toString()) as { event: string; args?: string[] };
        if (msg.event === "auth success") {
          ws.send(JSON.stringify({ event: "send logs", args: [null] }));
          setTimeout(() => { clearTimeout(timer); finish(); }, 1500);
        } else if (msg.event === "console output" && msg.args?.[0]) lines.push(stripAnsi(msg.args[0]));
      });
      ws.on("error", (e) => { clearTimeout(timer); reject(e); });
    }).catch((e) => { if (!s.pteroServerId) throw e; return [] as string[]; });
    if (live.some((l) => l.trim()) || !s.pteroServerId) return live;
    // 오류로 꺼진 서버는 콘솔 연결이 로그를 주지 않는다. 노드에 남은 기록을 읽는다
    const p = await ptero.getServer(s.pteroServerId);
    return (await ptero.nodeLogs(p.node, p.uuid)).map(stripAnsi);
  },

  async resources(s: ServerRow): Promise<Resources> {
    const lim = await effectiveLimits(s);
    if (s.backend === "PTERODACTYL") {
      const r = await pteroClient.resources(ident(s));
      return {
        // 봇 · 앱은 "다 켜졌다" 는 신호가 없어 계속 켜는 중으로 남는다. 20초 넘게 돌고 있으면 켜진 것으로 본다
        state: r.current_state === "starting" && s.category !== "MINECRAFT" && r.resources.uptime > 20_000 ? "running" : r.current_state,
        cpuPercent: r.resources.cpu_absolute,
        memoryMb: r.resources.memory_bytes / 1048576,
        memoryLimitMb: lim.memoryMb,
        diskMb: r.resources.disk_bytes / 1048576,
        diskLimitMb: lim.diskMb,
        netRxBytes: r.resources.network_rx_bytes,
        netTxBytes: r.resources.network_tx_bytes,
        uptimeMs: r.resources.uptime,
      };
    }
    const { node, name } = await lxcNode(s);
    const st = await lxc.stats(node, name);
    return {
      state: st.state === "RUNNING" ? "running" : "offline",
      cpuPercent: st.cpuPercent,
      memoryMb: st.memoryBytes / 1048576,
      memoryLimitMb: lim.memoryMb,
      diskMb: st.diskBytes / 1048576,
      diskLimitMb: lim.diskMb,
      netRxBytes: st.netRxBytes,
      netTxBytes: st.netTxBytes,
      uptimeMs: 0,
    };
  },

  /** 브라우저 콘솔 연결 정보 */
  async consoleConnection(s: ServerRow): Promise<{ kind: "ptero"; socket: string; token: string } | { kind: "lxc"; url: string }> {
    if (s.backend === "PTERODACTYL") {
      const w = await pteroClient.websocket(ident(s));
      return { kind: "ptero", socket: w.socket, token: w.token };
    }
    const { node, name } = await lxcNode(s);
    return { kind: "lxc", url: lxc.signedUrl(node, `/containers/${encodeURIComponent(name)}/console`, 120, true) };
  },

  // ── 파일 ──
  files: {
    async list(s: ServerRow, dir: string): Promise<FileObject[]> {
      if (s.backend === "PTERODACTYL") return pteroClient.listFiles(ident(s), dir);
      const { node, name } = await lxcNode(s);
      return lxc.listFiles(node, name, dir);
    },
    async read(s: ServerRow, file: string): Promise<string> {
      if (s.backend === "PTERODACTYL") return pteroClient.readFile(ident(s), file);
      const { node, name } = await lxcNode(s);
      return lxc.readFile(node, name, file);
    },
    async write(s: ServerRow, file: string, content: string) {
      if (s.backend === "PTERODACTYL") return pteroClient.writeFile(ident(s), file, content);
      const { node, name } = await lxcNode(s);
      return lxc.writeFile(node, name, file, content);
    },
    async mkdir(s: ServerRow, root: string, folder: string) {
      if (s.backend === "PTERODACTYL") return pteroClient.mkdir(ident(s), root, folder);
      const { node, name } = await lxcNode(s);
      return lxc.mkdir(node, name, root, folder);
    },
    async rename(s: ServerRow, root: string, from: string, to: string) {
      if (s.backend === "PTERODACTYL") return pteroClient.rename(ident(s), root, from, to);
      const { node, name } = await lxcNode(s);
      return lxc.rename(node, name, root, from, to);
    },
    async copy(s: ServerRow, location: string) {
      if (s.backend === "PTERODACTYL") return pteroClient.copy(ident(s), location);
      const { node, name } = await lxcNode(s);
      return lxc.copy(node, name, location);
    },
    async remove(s: ServerRow, root: string, files: string[]) {
      if (s.backend === "PTERODACTYL") return pteroClient.remove(ident(s), root, files);
      const { node, name } = await lxcNode(s);
      return lxc.remove(node, name, root, files);
    },
    async compress(s: ServerRow, root: string, files: string[]) {
      if (s.backend === "PTERODACTYL") return pteroClient.compress(ident(s), root, files);
      const { node, name } = await lxcNode(s);
      return lxc.compress(node, name, root, files);
    },
    async decompress(s: ServerRow, root: string, file: string) {
      if (s.backend === "PTERODACTYL") return pteroClient.decompress(ident(s), root, file);
      const { node, name } = await lxcNode(s);
      return lxc.decompress(node, name, root, file);
    },
    async pull(s: ServerRow, url: string, directory: string, filename?: string) {
      if (s.backend === "PTERODACTYL") return pteroClient.pull(ident(s), url, directory, filename);
      const { node, name } = await lxcNode(s);
      return lxc.pull(node, name, url, directory);
    },
    async downloadUrl(s: ServerRow, file: string): Promise<string> {
      if (s.backend === "PTERODACTYL") return pteroClient.downloadUrl(ident(s), file);
      const { node, name } = await lxcNode(s);
      return lxc.signedUrl(node, `/containers/${encodeURIComponent(name)}/files/download?file=${encodeURIComponent(file)}`);
    },
    async uploadUrl(s: ServerRow, dir: string): Promise<{ url: string; kind: "ptero" | "lxc" }> {
      if (s.backend === "PTERODACTYL") {
        const u = await pteroClient.uploadUrl(ident(s));
        return { url: `${u}&directory=${encodeURIComponent(dir)}`, kind: "ptero" };
      }
      const { node, name } = await lxcNode(s);
      return { url: lxc.signedUrl(node, `/containers/${encodeURIComponent(name)}/files/upload?dir=${encodeURIComponent(dir)}`, 900), kind: "lxc" };
    },
  },

  // ── 백업 ──
  backups: {
    async list(s: ServerRow): Promise<UnifiedBackup[]> {
      if (s.backend === "PTERODACTYL") {
        const b = await pteroClient.listBackups(ident(s));
        return b.map((x) => ({ id: x.uuid, name: x.name, bytes: x.bytes, createdAt: x.created_at, completed: !!x.completed_at, successful: x.is_successful, locked: x.is_locked }));
      }
      const rows = await db.select().from(t.lxcBackups).where(eq(t.lxcBackups.serverId, s.id)).orderBy(desc(t.lxcBackups.createdAt));
      return rows.map((r) => ({ id: r.id, name: r.name, bytes: r.sizeBytes, createdAt: r.createdAt.toISOString(), completed: r.status !== "CREATING", successful: r.status === "READY", locked: r.locked }));
    },
    async create(s: ServerRow, name?: string) {
      const lim = await effectiveLimits(s);
      const existing = await ops.backups.list(s);
      if (existing.length >= lim.plan.backups) throw new Error(`백업은 최대 ${lim.plan.backups}개까지 만들 수 있어요.`);
      if (s.backend === "PTERODACTYL") return pteroClient.createBackup(ident(s), name);
      const { node, name: cname } = await lxcNode(s);
      const bname = `${new Date().toISOString().replace(/[:.]/g, "-")}`;
      const [row] = await db.insert(t.lxcBackups).values({ serverId: s.id, name: name || bname }).returning();
      try {
        const r = await lxc.createBackup(node, cname, row!.id);
        await db.update(t.lxcBackups).set({ status: "READY", sizeBytes: r.sizeBytes }).where(eq(t.lxcBackups.id, row!.id));
      } catch (e) {
        await db.update(t.lxcBackups).set({ status: "FAILED" }).where(eq(t.lxcBackups.id, row!.id));
        throw e;
      }
      return row;
    },
    async toggleLock(s: ServerRow, id: string) {
      if (s.backend === "PTERODACTYL") return pteroClient.toggleBackupLock(ident(s), id);
      const row = await db.query.lxcBackups.findFirst({ where: eq(t.lxcBackups.id, id) });
      if (!row || row.serverId !== s.id) throw new Error("백업을 찾을 수 없어요.");
      await db.update(t.lxcBackups).set({ locked: !row.locked }).where(eq(t.lxcBackups.id, id));
    },
    async restore(s: ServerRow, id: string) {
      if (s.backend === "PTERODACTYL") return pteroClient.restoreBackup(ident(s), id, true);
      const { node, name } = await lxcNode(s);
      return lxc.restoreBackup(node, name, id);
    },
    async remove(s: ServerRow, id: string) {
      if (s.backend === "PTERODACTYL") return pteroClient.deleteBackup(ident(s), id);
      const row = await db.query.lxcBackups.findFirst({ where: eq(t.lxcBackups.id, id) });
      if (!row || row.serverId !== s.id) throw new Error("백업을 찾을 수 없어요.");
      if (row.locked) throw new Error("잠긴 백업은 삭제할 수 없어요.");
      const { node, name } = await lxcNode(s);
      await lxc.deleteBackup(node, name, id);
      await db.delete(t.lxcBackups).where(eq(t.lxcBackups.id, id));
    },
    async downloadUrl(s: ServerRow, id: string) {
      if (s.backend === "PTERODACTYL") return pteroClient.backupDownloadUrl(ident(s), id);
      const { node, name } = await lxcNode(s);
      return lxc.signedUrl(node, `/containers/${encodeURIComponent(name)}/backups/${encodeURIComponent(id)}/download`);
    },
  },

  async suspend(s: ServerRow) {
    if (s.backend === "PTERODACTYL" && s.pteroServerId) return ptero.suspend(s.pteroServerId);
    const { node, name } = await lxcNode(s);
    return lxc.power(node, name, "kill");
  },
  async unsuspend(s: ServerRow) {
    if (s.backend === "PTERODACTYL" && s.pteroServerId) return ptero.unsuspend(s.pteroServerId);
  },
  async reinstall(s: ServerRow) {
    if (s.backend === "PTERODACTYL" && s.pteroServerId) {
      // 봇 · 앱: 파일이 있으면 설치가 실패로 끝나는 템플릿이 있어, 내 파일을 쓰는 서버라고 먼저 알려 준다
      const p = await ptero.getServer(s.pteroServerId), env = p.container.environment;
      if (env.USER_UPLOAD !== undefined && !["1", "true"].includes(String(env.USER_UPLOAD)) && !env.GIT_ADDRESS)
        await ptero.updateStartup(p.id, { startup: p.container.startup_command, environment: { ...env, USER_UPLOAD: "1" }, egg: p.egg, image: p.container.image, skip_scripts: false });
      return ptero.reinstall(p.id);
    }
    const egg = s.eggId ? await db.query.eggs.findFirst({ where: eq(t.eggs.id, s.eggId) }) : null;
    const { node, name } = await lxcNode(s);
    return lxc.reinstall(node, name, egg?.lxcImage ?? "ubuntu:24.04");
  },
};

export function stripAnsi(s: string): string {
  // eslint-disable-next-line no-control-regex
  return s.replace(/\u001b\[[0-9;?]*[ -/]*[@-~]/g, "");
}
