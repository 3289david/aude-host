// GitHub OAuth 연결, 레포 목록, Git 배포 파이프라인
import { db, t, eq, desc, sql } from "@aude/db";
import { env, appUrl, accountsUrl } from "./env";
import { decrypt, encrypt } from "./security";
import { ops, type ServerRow } from "./serverOps";
import { lxc } from "./lxc";
import { logActivity, systemLog } from "./activity";

const GH = "https://api.github.com";

export function githubAuthorizeUrl(state: string) {
  const p = new URLSearchParams({
    client_id: env("GITHUB_CLIENT_ID"),
    redirect_uri: accountsUrl("/api/auth/github/callback"),
    scope: "repo read:user",
    state,
  });
  return `https://github.com/login/oauth/authorize?${p}`;
}

export async function githubExchange(code: string): Promise<{ token: string; id: string; login: string }> {
  const res = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({ client_id: env("GITHUB_CLIENT_ID"), client_secret: env("GITHUB_CLIENT_SECRET"), code, redirect_uri: accountsUrl("/api/auth/github/callback") }),
  });
  const data = (await res.json()) as { access_token?: string; error_description?: string };
  if (!data.access_token) throw new Error(`GitHub 인증 실패: ${data.error_description ?? "unknown"}`);
  const me = await gh<{ id: number; login: string }>(data.access_token, "/user");
  return { token: data.access_token, id: String(me.id), login: me.login };
}

async function gh<T>(token: string, path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(GH + path, { ...init, headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", ...(init.headers ?? {}) } });
  if (!res.ok) throw new Error(`GitHub ${path} 실패: ${res.status}`);
  return (await res.json()) as T;
}

export async function userGithubToken(userId: string): Promise<string> {
  const u = await db.query.users.findFirst({ where: eq(t.users.id, userId) });
  if (!u?.githubToken) throw new Error("GitHub 계정이 연결되지 않았어요.");
  return decrypt(u.githubToken);
}

export async function saveGithubConnection(userId: string, conn: { token: string; id: string; login: string }) {
  await db.update(t.users).set({ githubToken: encrypt(conn.token), githubId: conn.id, githubLogin: conn.login }).where(eq(t.users.id, userId));
}

export async function listRepos(userId: string) {
  const token = await userGithubToken(userId);
  return gh<{ id: number; full_name: string; private: boolean; default_branch: string; pushed_at: string }[]>(token, "/user/repos?per_page=100&sort=pushed&affiliation=owner,collaborator,organization_member");
}

export async function listBranches(userId: string, repo: string) {
  const token = await userGithubToken(userId);
  return gh<{ name: string; commit: { sha: string } }[]>(token, `/repos/${repo}/branches?per_page=100`);
}

/** 레포에 push 웹훅 등록 */
export async function registerRepoWebhook(userId: string, serverId: string, repo: string, secret: string) {
  const token = await userGithubToken(userId);
  await gh(token, `/repos/${repo}/hooks`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "web", active: true, events: ["push"], config: { url: appUrl(`/api/webhooks/github/${serverId}`), content_type: "json", secret } }),
  });
}

async function appendLog(deployId: string, line: string) {
  await db.update(t.deployments).set({ log: sql`${t.deployments.log} || ${`[${new Date().toISOString().slice(11, 19)}] ${line}\n`}` }).where(eq(t.deployments.id, deployId));
}

/** 배포 실행 (워커 또는 API 에서 호출) */
export async function runDeployment(deployId: string) {
  const d = await db.query.deployments.findFirst({ where: eq(t.deployments.id, deployId) });
  if (!d) return;
  const server = await db.query.servers.findFirst({ where: eq(t.servers.id, d.serverId) });
  const cfg = await db.query.gitConfigs.findFirst({ where: eq(t.gitConfigs.serverId, d.serverId) });
  if (!server || !cfg) return;
  await db.update(t.deployments).set({ status: "RUNNING", startedAt: new Date() }).where(eq(t.deployments.id, deployId));
  const log = (m: string) => appendLog(deployId, m);
  try {
    const token = await userGithubToken(server.ownerId);
    await log(`${cfg.repo}@${d.commitSha.slice(0, 7)} 배포 시작`);

    await log("롤백용 백업 생성");
    const b = await ops.backups.create(server, `deploy-${d.commitSha.slice(0, 7)}`).catch(async (e) => { await log(`백업 건너뜀: ${String(e)}`); return null; });
    const backupRef = b ? ("uuid" in b ? (b as { uuid: string }).uuid : (b as { id: string }).id) : null;
    if (backupRef) await db.update(t.deployments).set({ backupRef }).where(eq(t.deployments.id, deployId));

    // GitHub tarball: 인증 요청 → 302 로 단기 서명된 codeload 주소를 받아 서버가 직접 내려받게 한다
    const res = await fetch(`${GH}/repos/${cfg.repo}/tarball/${d.commitSha}`, { headers: { Authorization: `Bearer ${token}` }, redirect: "manual" });
    const url = res.headers.get("location");
    if (!url) throw new Error(`tarball 주소를 받지 못했어요 (${res.status})`);

    await log("서버 정지");
    await ops.power(server, "stop").catch(() => undefined);
    await new Promise((r) => setTimeout(r, 4000));

    const base = cfg.deployPath.replace(/\/$/, "") || "/";
    const stage = ".aude-deploy";
    await ops.files.remove(server, base, [stage]).catch(() => undefined);
    await ops.files.mkdir(server, base, stage);
    const stageDir = `${base === "/" ? "" : base}/${stage}`;
    await log("소스 다운로드");
    await ops.files.pull(server, url, stageDir, "src.tar.gz");
    await waitForFile(server, stageDir, "src.tar.gz");
    await log("압축 해제");
    await ops.files.decompress(server, stageDir, "src.tar.gz");
    const inner = (await ops.files.list(server, stageDir)).find((f) => !f.is_file);
    if (!inner) throw new Error("압축 해제 결과 폴더가 없어요.");
    const items = await ops.files.list(server, `${stageDir}/${inner.name}`);
    await log(`${items.length}개 항목 반영`);
    const existing = new Set((await ops.files.list(server, base)).map((f) => f.name));
    const toReplace = items.map((i) => i.name).filter((n) => existing.has(n));
    if (toReplace.length) await ops.files.remove(server, base, toReplace);
    for (const it of items) {
      await ops.files.rename(server, base, `${stage}/${inner.name}/${it.name}`, it.name);
    }
    await ops.files.remove(server, base, [stage]);

    if (cfg.buildCommand) {
      if (server.backend === "LXC" && server.nodeId && server.lxcName) {
        const node = await db.query.nodes.findFirst({ where: eq(t.nodes.id, server.nodeId) });
        await log(`빌드: ${cfg.buildCommand}`);
        const r = await lxc.exec(node!, server.lxcName, `cd ${shellQuote(base)} && ${cfg.buildCommand}`, 900);
        await log(r.stdout.slice(-8000));
        if (r.code !== 0) throw new Error(`빌드 실패 (exit ${r.code}): ${r.stderr.slice(-2000)}`);
      } else {
        await log("Pterodactyl 서버는 에그의 시작 스크립트에서 의존성 설치/빌드를 수행합니다.");
      }
    }
    await log("서버 시작");
    await ops.power(server, "start");
    await db.update(t.deployments).set({ status: "SUCCESS", finishedAt: new Date() }).where(eq(t.deployments.id, deployId));
    await logActivity({ serverId: server.id, action: "deploy.success", meta: { sha: d.commitSha } });
    await log("배포 완료");
  } catch (e) {
    await log(`오류: ${String(e)}`);
    await db.update(t.deployments).set({ status: "FAILED", finishedAt: new Date() }).where(eq(t.deployments.id, deployId));
    await logActivity({ serverId: server.id, action: "deploy.failed", meta: { sha: d.commitSha, error: String(e) } });
    await systemLog("warn", "deploy", String(e), { deployId });
  }
}

async function waitForFile(server: ServerRow, dir: string, name: string) {
  for (let i = 0; i < 60; i++) {
    const list = await ops.files.list(server, dir).catch(() => []);
    if (list.some((f) => f.name === name && f.size > 0)) return;
    await new Promise((r) => setTimeout(r, 2000));
  }
  throw new Error("다운로드 시간 초과");
}

function shellQuote(s: string) {
  return `'${s.replace(/'/g, `'\\''`)}'`;
}

export async function rollbackDeployment(deployId: string, actorId: string) {
  const d = await db.query.deployments.findFirst({ where: eq(t.deployments.id, deployId) });
  if (!d?.backupRef) throw new Error("이 배포에는 롤백용 백업이 없어요.");
  const server = await db.query.servers.findFirst({ where: eq(t.servers.id, d.serverId) });
  if (!server) throw new Error("서버 없음");
  await ops.power(server, "kill").catch(() => undefined);
  await ops.backups.restore(server, d.backupRef);
  await db.update(t.deployments).set({ status: "ROLLED_BACK" }).where(eq(t.deployments.id, deployId));
  await logActivity({ serverId: server.id, userId: actorId, action: "deploy.rollback", meta: { deployId } });
}

export async function queueDeployment(serverId: string, trigger: string, sha?: string, msg?: string) {
  const cfg = await db.query.gitConfigs.findFirst({ where: eq(t.gitConfigs.serverId, serverId) });
  const server = await db.query.servers.findFirst({ where: eq(t.servers.id, serverId) });
  if (!cfg || !server) throw new Error("Git 배포가 설정되지 않았어요.");
  let commitSha = sha;
  let commitMsg = msg;
  if (!commitSha) {
    const token = await userGithubToken(server.ownerId);
    const c = await gh<{ sha: string; commit: { message: string } }>(token, `/repos/${cfg.repo}/commits/${encodeURIComponent(cfg.branch)}`);
    commitSha = c.sha;
    commitMsg = c.commit.message;
  }
  const [d] = await db.insert(t.deployments).values({ serverId, commitSha, commitMsg: commitMsg?.slice(0, 300) ?? null, trigger }).returning();
  return d!;
}

export async function recentDeployments(serverId: string) {
  return db.select().from(t.deployments).where(eq(t.deployments.serverId, serverId)).orderBy(desc(t.deployments.createdAt)).limit(30);
}
