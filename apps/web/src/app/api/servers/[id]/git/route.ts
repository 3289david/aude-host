import { z } from "zod";
import { db, t, eq } from "@aude/db";
import { listRepos, listBranches, registerRepoWebhook } from "@aude/core/github";
import { randomToken } from "@aude/core/security";
import { logActivity } from "@aude/core/activity";
import { apiUrl } from "@aude/core/env";
import { route, requireServer, body, bad } from "@/lib/http";

export const GET = route<{ id: string }>(async (req, { id }) => {
  const a = await requireServer(id, "deploy");
  const cfg = await db.query.gitConfigs.findFirst({ where: eq(t.gitConfigs.serverId, id) });
  const owner = await db.query.users.findFirst({ where: eq(t.users.id, a.server.ownerId) });
  const repo = req.nextUrl.searchParams.get("branchesFor");
  if (repo) return { branches: (await listBranches(a.server.ownerId, repo)).map((b) => b.name) };
  const repos = owner?.githubToken && req.nextUrl.searchParams.get("repos") ? await listRepos(a.server.ownerId) : null;
  return {
    connected: !!owner?.githubToken, githubLogin: owner?.githubLogin ?? null, apiBase: apiUrl(),
    config: cfg ? { repo: cfg.repo, branch: cfg.branch, buildCommand: cfg.buildCommand, deployPath: cfg.deployPath, autoDeploy: cfg.autoDeploy, webhookUrl: apiUrl(`/webhooks/github/${id}`) } : null,
    repos: repos?.map((r) => ({ fullName: r.full_name, private: r.private, defaultBranch: r.default_branch })) ?? null,
  };
});

export const PUT = route<{ id: string }>(async (req, { id }) => {
  const a = await requireServer(id, "deploy");
  const b = await body(req, z.object({ repo: z.string().regex(/^[\w.-]+\/[\w.-]+$/), branch: z.string().min(1).max(200), buildCommand: z.string().max(500).nullable(), deployPath: z.string().regex(/^\/[\w\-./]*$/).default("/"), autoDeploy: z.boolean() }));
  if (b.deployPath.includes("..")) throw bad("잘못된 경로예요.");
  const existing = await db.query.gitConfigs.findFirst({ where: eq(t.gitConfigs.serverId, id) });
  const secret = existing?.webhookSecret ?? randomToken(24);
  await db.insert(t.gitConfigs).values({ serverId: id, ...b, webhookSecret: secret }).onConflictDoUpdate({ target: t.gitConfigs.serverId, set: b });
  let webhook = "registered";
  if (b.autoDeploy && (!existing || existing.repo !== b.repo)) {
    await registerRepoWebhook(a.server.ownerId, id, b.repo, secret).catch((e) => { webhook = `웹훅 등록 실패: ${String(e)} (레포 관리자 권한 필요)`; });
  }
  await logActivity({ serverId: id, userId: a.user.id, action: "git.configured", meta: { repo: b.repo, branch: b.branch } });
  return { ok: true, webhook };
});

export const DELETE = route<{ id: string }>(async (_req, { id }) => {
  await requireServer(id, "deploy");
  await db.delete(t.gitConfigs).where(eq(t.gitConfigs.serverId, id));
  return { ok: true };
});
