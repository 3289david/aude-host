// 서버 AI 가 쓰는 도구. 화면에 있는 기능을 그대로 부르고, 서버 종류에 맞는 것만 준다
import { db, t, eq, and } from "@aude/db";
import { ops, effectiveLimits, type ServerRow } from "./serverOps";
import { paper, installPaperJar, modrinth, installModrinthVersion, installModpack, onlinePlayers, playerLists, detectLoader, createDatapack, BEDROCK_VARIANTS } from "./minecraft";
import { pteroClient } from "./pterodactyl";
import { GAMERULES, readGamerules, setGamerule, getProperty, setProperty, setMotd, koreanPatch, restartAutoSetup, enableMap, disableMap, features, setFeatures, joinLink, makeServerIcon } from "./mcExtras";
import { AUTO_ITEMS, STARTERS } from "./mcItems";
import { installStarters, removeStarter } from "./mcStarter";
import { playerAct } from "./mcPlayers";
import { needsEula, ensureEulaFile } from "./mcEula";
import { createSubdomain, renameSubdomain, removeDomain, addCustomDomain } from "./domains";
import { updateSettings as shieldSettings, ensurePolicy, validCidr } from "./shield";
import { applyLimits, newStatusSlug } from "./provisioning";
import { setMaintenance, setPaused } from "./maintenance";
import { powerAfterWarning, cancelPending } from "./powerWarn";
import { autoBackupInfo, setAutoBackup } from "./autoBackup";
import { setShowcase, SHOWCASE_TAGS } from "./showcase";
import { queueDeployment, runDeployment, recentDeployments } from "./github";
import { discordBotInfo, installStarter, readEnv } from "./discordBot";
import { scanBot, autoSetupBot, switchLang } from "./botScan";
import { setEnv, dropEnv } from "./envFile";
import { dbSource, finishDbSetup, rotatePassword } from "./dbAdmin";
import { listTables, readTable, runSql, listKeys, readKey, SqlError, type DbConn } from "./dbClient";
import { dbEnv, saveDbEnv, linkDb, myServers } from "./dbLink";
import { mapUrl, linkUrl, statusUrl } from "./env";
import { can, type MemberRole } from "./permissions";
import { logActivity } from "./activity";
import { AI_SCREENS, screensFor, type AiKind } from "./aiScreens";
import { HIDDEN, isEnvPath, isSecretName, envView, maskCode, redisBlocked, redisRisk, sqlRisk, sqlTouchesPassword, dangerousCommand, shellReadOnly, isGuardedPath, scheduleRisk, type Risk } from "./aiSafe";

/** 지금 부탁한 사람. charge 는 그림 만들기처럼 따로 드는 AI 사용량을 적는다 */
export type AiCtx = { userId: string; role: MemberRole; charge: (units: number) => Promise<void> };

export type ToolDef = {
  name: string;
  description: string;
  input_schema: Record<string, unknown>;
  risk: Risk | ((input: Record<string, unknown>, s: ServerRow) => Risk);
  perm: Parameters<typeof can>[1];
  /** 이 종류의 서버에서만 쓴다 (없으면 모두) */
  on?: AiKind[];
  run: (s: ServerRow, input: Record<string, unknown>, ctx: AiCtx) => Promise<unknown>;
};

const str = (d: string) => ({ type: "string", description: d });
const obj = (props: Record<string, unknown>, required: string[] = []) => ({ type: "object", properties: props, required });

const BASE: ToolDef[] = [
  { name: "plan_task", description: "여러 단계 작업을 시작하기 전에 계획을 사용자에게 보여준다.", input_schema: obj({ steps: { type: "array", items: { type: "string" } } }, ["steps"]), risk: "LOW", perm: "view", run: async (_s, i) => ({ planned: i.steps }) },
  { name: "complete_task", description: "작업 완료를 보고한다.", input_schema: obj({ summary: str("완료 요약") }, ["summary"]), risk: "LOW", perm: "view", run: async (_s, i) => ({ done: i.summary }) },
  { name: "get_server_status", description: "서버 상태와 CPU/메모리/디스크 사용량을 조회한다.", input_schema: obj({}), risk: "LOW", perm: "view", run: (s) => ops.resources(s) },
  { name: "read_console", description: "최근 콘솔 출력(최대 150줄)을 읽는다.", input_schema: obj({}), risk: "LOW", perm: "console.read", run: async (s) => (await ops.recentLogs(s)).slice(-150) },
  { name: "run_command", description: "서버 콘솔 명령을 실행하고 출력을 돌려준다.", input_schema: obj({ command: str("실행할 명령") }, ["command"]), risk: (i, s) => (dangerousCommand(String(i.command)) || (s.backend === "LXC" && !shellReadOnly(String(i.command))) ? "HIGH" : "MEDIUM"), perm: "console.write", run: async (s, i) => (await ops.commandWithOutput(s, String(i.command), 2000)).slice(-80) },
  { name: "list_players", description: "접속 중인 플레이어와 화이트리스트/밴/OP 목록을 조회한다. (마인크래프트)", input_schema: obj({}), risk: "LOW", perm: "players", run: async (s) => ({ online: await onlinePlayers(s), ...(await playerLists(s)) }) },
  { name: "whitelist", description: "플레이어를 화이트리스트에 넣거나 뺀다. 꺼져 있어도 된다.", input_schema: obj({ action: { type: "string", enum: ["add", "remove"] }, player: str("플레이어 이름") }, ["action", "player"]), risk: "MEDIUM", perm: "players", run: (s, i) => playerAct(s, i.action === "add" ? "whitelistAdd" : "whitelistRemove", String(i.player)) },
  { name: "moderate_player", description: "플레이어를 내보내거나 차단하거나 차단을 푼다.", input_schema: obj({ action: { type: "string", enum: ["kick", "ban", "pardon"] }, player: str("이름"), reason: str("사유") }, ["action", "player"]), risk: (i) => (i.action === "ban" ? "HIGH" : "MEDIUM"), perm: "players", run: (s, i) => playerAct(s, i.action as "kick", String(i.player), String(i.reason ?? "")) },
  { name: "search_plugins", description: "Modrinth 에서 플러그인/모드를 검색한다.", input_schema: obj({ query: str("검색어") }, ["query"]), risk: "LOW", perm: "plugins", run: async (s, i) => { const loader = s.mcLoader ?? (await detectLoader(s)); const r = await modrinth.search(String(i.query), { loader, type: ["fabric", "forge", "neoforge", "quilt"].includes(loader) ? "mod" : "plugin" }); return r.hits.slice(0, 8).map((h) => ({ id: h.project_id, title: h.title, description: h.description, downloads: h.downloads, versions: h.versions.slice(-5) })); } },
  { name: "install_plugin", description: "Modrinth 프로젝트의 호환 최신 버전을 설치한다.", input_schema: obj({ projectId: str("Modrinth 프로젝트 ID"), gameVersion: str("마인크래프트 버전") }, ["projectId"]), risk: "MEDIUM", perm: "plugins", run: async (s, i) => { const loader = s.mcLoader ?? (await detectLoader(s)); const vs = await modrinth.versions(String(i.projectId), loader, i.gameVersion ? String(i.gameVersion) : undefined); if (!vs[0]) throw new Error("호환 버전 없음"); return installModrinthVersion(s, vs[0].id); } },
  { name: "list_files", description: "디렉터리 파일 목록을 본다.", input_schema: obj({ directory: str("경로, 예: /") }, ["directory"]), risk: "LOW", perm: "files.read", run: async (s, i) => (await ops.files.list(s, String(i.directory))).map((f) => ({ name: f.name, file: f.is_file, size: f.size })) },
  { name: "read_file", description: "텍스트 파일 내용을 읽는다 (최대 60KB). 비밀 값은 [숨김] 으로 나온다.", input_schema: obj({ path: str("파일 경로") }, ["path"]), risk: "LOW", perm: "files.read", run: async (s, i) => { const text = String(await ops.files.read(s, String(i.path))); return isEnvPath(String(i.path)) ? { env: envView(text) } : maskCode(text).slice(0, 60_000); } },
  { name: "write_file", description: "새 텍스트 파일을 만들거나 통째로 바꾼다. 있는 파일을 조금 고칠 때는 edit_file 을 쓴다. .env 는 set_env 로 고친다.", input_schema: obj({ path: str("파일 경로"), content: str("내용") }, ["path", "content"]), risk: (i) => guard(i.path), perm: "files.write", run: (s, i) => { const path = notEnv(i.path); return ops.files.write(s, path, whole(i.content)); } },
  { name: "edit_file", description: "파일에서 한 부분만 찾아 바꾼다. find 는 파일에 딱 한 번 나오는 글이어야 한다.", input_schema: obj({ path: str("파일 경로"), find: str("지금 있는 글 (그대로)"), replace: str("바꿀 글") }, ["path", "find", "replace"]), risk: (i) => guard(i.path), perm: "files.write", run: async (s, i) => {
    const path = notEnv(i.path), find = whole(i.find), next = whole(i.replace), text = String(await ops.files.read(s, path));
    const n = find ? text.split(find).length - 1 : 0;
    if (n !== 1) throw new Error(n ? `그 글이 ${n}번 나와요. 앞뒤를 더 넣어 주세요.` : "그 글이 파일에 없어요. read_file 로 다시 확인해 주세요.");
    await ops.files.write(s, path, text.replace(find, () => next));
    return { ok: true };
  } },
  { name: "delete_files", description: "파일/폴더를 삭제한다.", input_schema: obj({ root: str("기준 디렉터리"), files: { type: "array", items: { type: "string" } } }, ["root", "files"]), risk: "HIGH", perm: "files.write", run: (s, i) => ops.files.remove(s, String(i.root), i.files as string[]) },
  { name: "power", description: "서버를 켜거나 끄거나 다시 켠다.", input_schema: obj({ action: { type: "string", enum: ["start", "stop", "restart", "kill"] } }, ["action"]), risk: (i) => (i.action === "start" ? "LOW" : i.action === "restart" ? "MEDIUM" : "HIGH"), perm: "power", run: async (s, i) => {
    if (i.action === "start" || i.action === "restart") {
      if (await needsEula(s)) throw new Error("마인크래프트 약관에 아직 동의하지 않았어요. 서버 주인이 직접 동의해야 하니 open_screen 으로 eula 를 열어 주세요.");
      await ensureEulaFile(s);
    }
    return ops.power(s, i.action as "start");
  } },
  { name: "create_backup", description: "백업을 만든다.", input_schema: obj({ name: str("백업 이름") }), risk: "LOW", perm: "backups", run: (s, i) => ops.backups.create(s, i.name ? String(i.name) : undefined) },
  { name: "restore_backup", description: "백업으로 되돌린다. 지금 데이터가 덮어써진다.", input_schema: obj({ backupId: str("백업 ID") }, ["backupId"]), risk: "HIGH", perm: "backups", run: async (s, i) => { await ops.power(s, "kill").catch(() => undefined); return ops.backups.restore(s, String(i.backupId)); } },
  // ── 더 많은 관리: 플러그인 · 버전 · 포트 · DB · 예약 · 백업 · 설정 · 보안 ──
  { name: "list_installed_plugins", description: "설치된 플러그인/모드(jar) 목록을 본다.", input_schema: obj({}), risk: "LOW", perm: "plugins", run: async (s) => { const loader = s.mcLoader ?? (await detectLoader(s)); const dir = MOD_LOADERS.includes(loader) ? "/mods" : "/plugins"; return { dir, files: (await ops.files.list(s, dir).catch(() => [])).filter((f) => f.name.endsWith(".jar")).map((f) => f.name) }; } },
  { name: "uninstall_plugin", description: "플러그인/모드 jar 파일을 지운다.", input_schema: obj({ file: str("jar 파일 이름") }, ["file"]), risk: "MEDIUM", perm: "plugins", run: async (s, i) => { const loader = s.mcLoader ?? (await detectLoader(s)); const file = String(i.file); if (!/^[^/\\]+\.jar$/i.test(file)) throw new Error("list_installed_plugins 에 나온 jar 파일 이름만 지울 수 있어요."); return ops.files.remove(s, MOD_LOADERS.includes(loader) ? "/mods" : "/plugins", [file]); } },
  { name: "list_plugin_versions", description: "Modrinth 프로젝트의 설치 가능한 버전 목록(마크 버전별)을 본다.", input_schema: obj({ projectId: str("Modrinth 프로젝트 ID"), gameVersion: str("마인크래프트 버전(선택)") }, ["projectId"]), risk: "LOW", perm: "plugins", run: async (s, i) => { const loader = s.mcLoader ?? (await detectLoader(s)); return (await modrinth.versions(String(i.projectId), loader, i.gameVersion ? String(i.gameVersion) : undefined)).slice(0, 15).map((v) => ({ id: v.id, version: v.version_number, games: v.game_versions.slice(-4) })); } },
  { name: "install_plugin_version", description: "정한 버전(versionId)의 플러그인/모드를 설치한다.", input_schema: obj({ versionId: str("Modrinth 버전 ID") }, ["versionId"]), risk: "MEDIUM", perm: "plugins", run: (s, i) => installModrinthVersion(s, String(i.versionId)) },
  { name: "install_modpack", description: "모드팩(Modrinth 버전 ID)을 설치한다. 서버를 끄고 모드 · 설정이 바뀐다.", input_schema: obj({ versionId: str("모드팩 버전 ID") }, ["versionId"]), risk: "HIGH", perm: "plugins", run: async (s, i) => { const logs: string[] = []; await installModpack(s, String(i.versionId), (m) => logs.push(m)); return { logs: logs.slice(-20) }; } },
  { name: "get_startup", description: "시작 설정(버전 · 자바 · 시작 변수)을 본다.", input_schema: obj({}), risk: "LOW", perm: "startup", run: async (s) => { const r = await pteroClient.startup(need(s)); return { images: r.meta.docker_images, variables: r.variables.filter((v) => v.is_editable).map((v) => ({ key: v.env_variable, name: v.name, value: isSecretName(v.env_variable) && v.server_value ? HIDDEN : v.server_value, rules: v.rules })) }; } },
  { name: "set_startup_variable", description: "시작 변수를 바꾼다 (예: 마크 버전 MINECRAFT_VERSION, 빌드 BUILD_NUMBER). 다시 켜면 적용.", input_schema: obj({ key: str("변수 이름"), value: str("값") }, ["key", "value"]), risk: "MEDIUM", perm: "startup", run: (s, i) => { if (isSecretName(String(i.key))) throw new Error("비밀번호는 여기서 바꿀 수 없어요."); return pteroClient.setVariable(need(s), String(i.key), String(i.value)); } },
  { name: "set_docker_image", description: "자바 버전 등 실행 이미지를 바꾼다 (get_startup 의 images 중 하나).", input_schema: obj({ image: str("이미지") }, ["image"]), risk: "MEDIUM", perm: "startup", run: (s, i) => pteroClient.setDockerImage(need(s), String(i.image)) },
  { name: "list_ports", description: "서버에 열린 포트 목록을 본다.", input_schema: obj({}), risk: "LOW", perm: "network", run: async (s) => (await pteroClient.allocations(need(s))).map((a) => ({ id: a.id, ip: a.ip_alias ?? a.ip, port: a.port, primary: a.is_default, note: a.notes })) },
  { name: "add_port", description: "포트를 하나 더 연다.", input_schema: obj({ note: str("메모(선택)") }), risk: "MEDIUM", perm: "network", run: async (s, i) => { const max = (await effectiveLimits(s)).plan.allocations; if ((await pteroClient.allocations(need(s))).length >= max) throw new Error(`포트는 ${max}개까지 쓸 수 있어요.`); await applyLimits(s).catch(() => undefined); const a = await pteroClient.assignAllocation(need(s)); if (i.note) await pteroClient.setAllocationNote(need(s), a.id, String(i.note)); return { port: a.port }; } },
  { name: "list_databases", description: "서버 안 MySQL 데이터베이스와 접속 정보를 본다.", input_schema: obj({}), risk: "LOW", perm: "settings", run: async (s) => (await pteroClient.listDatabases(need(s))).map((d) => ({ name: d.name, user: d.username, host: `${d.host.address}:${d.host.port}` })) },
  { name: "create_database", description: "서버 안에 MySQL 데이터베이스를 만든다. 비밀번호는 보여 주지 않는다. 봇 · 앱이면 save_to_env 를 true 로 해서 DATABASE_URL · DB_HOST · DB_USER · DB_PASSWORD · DB_NAME 을 환경변수에 바로 넣는다.", input_schema: obj({ name: str("이름(영문 · 숫자 · _)"), save_to_env: { type: "boolean" } }, ["name"]), risk: "MEDIUM", perm: "settings", on: ["mc", "bot", "app"], run: async (s, i, c) => {
    const d = await pteroClient.createDatabase(need(s), String(i.name).replace(/[^a-zA-Z0-9_]/g, "").slice(0, 32));
    const password = d.relationships?.password?.attributes.password ?? "", out = { name: d.name, user: d.username, host: `${d.host.address}:${d.host.port}` };
    if (!i.save_to_env || s.category === "MINECRAFT" || !can(c.role, "files.write")) return { ...out, password: "화면의 데이터베이스 메뉴에서 볼 수 있음" };
    const env = dbEnv({ kind: "mysql", host: d.host.address, port: d.host.port, user: d.username, password, database: d.name });
    await saveDbEnv(s, env, false);
    return { ...out, savedToEnv: Object.keys(env) };
  } },
  { name: "list_schedules", description: "예약 작업 목록을 본다.", input_schema: obj({}), risk: "LOW", perm: "schedules", run: async (s) => (await pteroClient.listSchedules(need(s))).map((x) => ({ id: x.id, name: x.name, cron: x.cron, active: x.is_active, next: x.next_run_at })) },
  { name: "create_schedule", description: "예약 작업을 만든다. tasks: [{action: command|power|backup, payload, time_offset}]", input_schema: obj({ name: str("이름"), minute: str("분 (cron)"), hour: str("시 (cron)"), day_of_week: str("요일 (cron, 기본 *)"), tasks: { type: "array", items: { type: "object", properties: { action: { type: "string", enum: ["command", "power", "backup"] }, payload: { type: "string" }, time_offset: { type: "number" } }, required: ["action"] } } }, ["name", "minute", "hour", "tasks"]), risk: (i) => scheduleRisk(i.tasks), perm: "schedules", run: async (s, i) => { const id = need(s); const sc = await pteroClient.createSchedule(id, { name: String(i.name), minute: String(i.minute), hour: String(i.hour), day_of_month: "*", month: "*", day_of_week: String(i.day_of_week ?? "*"), is_active: true, only_when_online: false }); for (const t of (i.tasks as { action: "command"; payload: string; time_offset?: number }[]) ?? []) await pteroClient.createTask(id, sc.id, { action: t.action, payload: t.payload ?? "", time_offset: Number(t.time_offset ?? 0) }); return { id: sc.id }; } },
  { name: "delete_schedule", description: "예약 작업을 지운다.", input_schema: obj({ id: { type: "number" } }, ["id"]), risk: "MEDIUM", perm: "schedules", run: (s, i) => pteroClient.deleteSchedule(need(s), Number(i.id)) },
  { name: "list_backups", description: "백업 목록을 본다.", input_schema: obj({}), risk: "LOW", perm: "backups", run: (s) => ops.backups.list(s) },
  { name: "delete_backup", description: "백업을 지운다.", input_schema: obj({ backupId: str("백업 ID") }, ["backupId"]), risk: "HIGH", perm: "backups", run: (s, i) => ops.backups.remove(s, String(i.backupId)) },
  { name: "rename_server", description: "서버 이름을 바꾼다.", input_schema: obj({ name: str("새 이름") }, ["name"]), risk: "LOW", perm: "settings", run: async (s, i) => { await db.update(t.servers).set({ name: String(i.name).slice(0, 60) }).where(eq(t.servers.id, s.id)); return { ok: true }; } },
  { name: "set_auto_restart", description: "멈추면 자동으로 다시 켜기를 켜거나 끈다.", input_schema: obj({ on: { type: "boolean" } }, ["on"]), risk: "LOW", perm: "settings", run: async (s, i) => { await db.update(t.servers).set({ autoRestartCrash: !!i.on, healthcheckAutoRestart: !!i.on }).where(eq(t.servers.id, s.id)); return { on: !!i.on }; } },
  { name: "block_countries", description: "Audefend: 나라 코드(KR 제외)로 접속을 막거나 푼다.", input_schema: obj({ countries: { type: "array", items: { type: "string" } }, block: { type: "boolean" } }, ["countries", "block"]), risk: "MEDIUM", perm: "settings", run: async (s, i) => { const cc = (i.countries as string[]).map((c) => c.toUpperCase()).filter((c) => /^[A-Z]{2}$/.test(c) && c !== "KR"); const pol = await db.query.shieldPolicies.findFirst({ where: eq(t.shieldPolicies.serverId, s.id) }); const cur = pol?.settings.blockCountries ?? []; return shieldSettings(s.id, { blockCountries: i.block ? [...new Set([...cur, ...cc])] : cur.filter((c) => !cc.includes(c)) }); } },
  // ── 다운로드 · 파일 정리 ──
  { name: "download_file", description: "인터넷의 https 파일을 서버 폴더로 바로 내려받는다 (플러그인 jar, 리소스팩, 월드 zip 등). 공식 배포처(GitHub Releases, Hangar, 제작자 사이트)만 쓴다.", input_schema: obj({ url: str("https 주소"), directory: str("넣을 폴더, 예: /plugins"), filename: str("저장할 이름. 주소가 파일 이름으로 끝나지 않으면 꼭 넣는다") }, ["url", "directory"]), risk: (i) => guard(pullName(i)), perm: "files.write", run: async (s, i) => { const url = publicHttps(String(i.url)); const name = pullName(i); if (!name) throw new Error("저장할 이름(filename)을 넣어 주세요."); notEnv(`${i.directory}/${name}`); await ops.files.pull(s, url, String(i.directory), name); return { started: true, note: "큰 파일은 몇 초 뒤 list_files 로 확인" }; } },
  { name: "make_folder", description: "폴더를 만든다.", input_schema: obj({ root: str("기준 폴더"), name: str("이름") }, ["root", "name"]), risk: "LOW", perm: "files.write", run: (s, i) => ops.files.mkdir(s, String(i.root), String(i.name)) },
  { name: "move_file", description: "파일/폴더 이름을 바꾸거나 옮긴다.", input_schema: obj({ root: str("기준 폴더"), from: str("지금 이름"), to: str("새 이름 또는 폴더/이름") }, ["root", "from", "to"]), risk: (i) => guard(i.from, i.to), perm: "files.write", run: (s, i) => ops.files.rename(s, notUp(i.root), notEnv(i.from), notEnv(i.to)) },
  { name: "copy_file", description: "파일을 같은 폴더에 복사한다 (고치기 전 원본 남기기).", input_schema: obj({ path: str("파일 경로") }, ["path"]), risk: "LOW", perm: "files.write", run: (s, i) => ops.files.copy(s, notEnv(i.path)) },
  { name: "unzip", description: "압축 파일을 그 폴더에 푼다.", input_schema: obj({ root: str("폴더"), file: str("압축 파일 이름") }, ["root", "file"]), risk: (i) => (/[^/\\.\s]/.test(String(i.root)) && !/\.\./.test(String(i.root)) ? "MEDIUM" : "HIGH") /* 맨 위 폴더에 풀면 권한 파일을 덮어쓸 수 있다 */, perm: "files.write", run: (s, i) => ops.files.decompress(s, String(i.root), String(i.file)) },
  // ── 마인크래프트 ──
  { name: "install_recommended", description: `추천 플러그인을 서버 버전에 맞춰 설치하고, 켜지면 한국어 · 권한까지 자동으로 맞춘다. 같이 필요한 것도 알아서 받는다. slug: ${STARTERS.filter((x) => !x.hidden).map((x) => `${x.slug}(${x.name})`).join(", ")}`, input_schema: obj({ slugs: { type: "array", items: { type: "string", enum: STARTERS.map((x) => x.slug) } } }, ["slugs"]), risk: "MEDIUM", perm: "plugins", run: (s, i) => { onlyMc(s); return installStarters(s, (i.slugs as string[]) ?? []); } },
  { name: "auto_setup", description: `기본 세팅을 설치한다. 넣지 않은 것은 뺀다: ${AUTO_ITEMS.map((x) => `${x.id}(${x.name})`).join(", ")}`, input_schema: obj({ items: { type: "array", items: { type: "string", enum: AUTO_ITEMS.map((x) => x.id) } } }, ["items"]), risk: "MEDIUM", perm: "plugins", run: (s, i) => { onlyMc(s); return restartAutoSetup(s, (i.items as string[]) ?? []); } },
  { name: "list_minecraft_versions", description: "바꿀 수 있는 마인크래프트 버전 목록을 최신순으로 본다.", input_schema: obj({}), risk: "LOW", perm: "startup", run: async () => (await paper.versions("paper")).slice(0, 40) },
  { name: "change_minecraft_version", description: "Paper 서버의 마인크래프트 버전을 바꾼다. 26 이상은 Java 25, 1.20.5 이상은 21, 1.17 이상은 17 로 set_docker_image 도 맞춰야 한다. 월드가 있으면 낮은 버전으로 내리지 않는다.", input_schema: obj({ version: str("버전, 예: 1.21.8") }, ["version"]), risk: "HIGH", perm: "startup", run: async (s, i) => { onlyMc(s); const l = s.mcLoader ?? (await detectLoader(s)); if (MOD_LOADERS.includes(l)) throw new Error("모드 서버는 이 방법으로 버전을 바꿀 수 없어요."); return installPaperJar(s, String(i.version)); } },
  { name: "get_game_rules", description: "게임 규칙과 지금 값을 본다 (서버가 켜져 있어야 값이 나온다).", input_schema: obj({}), risk: "LOW", perm: "settings", run: async (s) => { onlyMc(s); const v = await readGamerules(s); return GAMERULES.map((g) => ({ key: g.key, name: g.label, value: v[g.key] })); } },
  { name: "set_game_rule", description: "게임 규칙을 바꾼다. key 는 get_game_rules 의 key.", input_schema: obj({ key: str("규칙 key"), value: { type: ["boolean", "integer"] } }, ["key", "value"]), risk: "LOW", perm: "settings", run: (s, i) => { onlyMc(s); return setGamerule(s, String(i.key), i.value as boolean | number); } },
  { name: "get_server_property", description: "server.properties 의 값 하나를 본다 (max-players, difficulty, gamemode, white-list, view-distance …).", input_schema: obj({ key: str("이름") }, ["key"]), risk: "LOW", perm: "files.read", run: (s, i) => getProperty(s, propKey(i.key)) },
  { name: "set_server_property", description: "server.properties 의 값 하나를 바꾼다. 다시 켜면 적용. 포트(server-port)는 바꾸지 않는다.", input_schema: obj({ key: str("이름"), value: str("값") }, ["key", "value"]), risk: (i) => (/^(online-mode|op-permission-level|function-permission-level)$/.test(String(i.key).trim()) ? "HIGH" : "MEDIUM"), perm: "files.write", run: async (s, i) => { const k = propKey(i.key); if (/^(server-port|server-ip|query\.port|rcon\.)/.test(k)) throw new Error("이 값은 바꾸면 접속이 안 돼요."); await setProperty(s, k, String(i.value).replace(/[\r\n]/g, " ")); return { restart: true }; } },
  { name: "set_motd", description: "서버 목록에 보이는 소개(MOTD)를 바꾼다. 두 줄까지, 색은 &a 처럼.", input_schema: obj({ text: str("소개") }, ["text"]), risk: "LOW", perm: "settings", run: async (s, i) => { onlyMc(s); await setMotd(s, String(i.text)); return { restart: true }; } },
  { name: "korean_patch", description: "서버 안내 문구와 플러그인 언어를 한국어로 바꾼다.", input_schema: obj({}), risk: "LOW", perm: "plugins", run: (s) => { onlyMc(s); return koreanPatch(s); } },
  // ── 접속 주소 ──
  { name: "list_addresses", description: "서버 접속 주소 목록을 본다.", input_schema: obj({}), risk: "LOW", perm: "network", run: async (s) => (await db.select().from(t.domains).where(eq(t.domains.serverId, s.id))).map((d) => ({ id: d.id, address: d.hostname, type: d.type })) },
  { name: "add_address", description: "접속 주소를 하나 더 만든다. 이름만 넣으면 기본 도메인(마인크래프트는 mine.pub, 나머지는 krl.kr)이 붙고, 이름.krl.kr 이나 이름.mine.pub 처럼 도메인까지 넣어도 된다.", input_schema: obj({ name: str("영문 소문자 · 숫자 · - 로 3자 이상") }, ["name"]), risk: "MEDIUM", perm: "network", run: async (s, i, c) => ({ address: (await createSubdomain(s, String(i.name), c.userId)).hostname }) },
  { name: "rename_address", description: "접속 주소 이름을 바꾼다. 옛 주소로는 더 이상 들어올 수 없다.", input_schema: obj({ id: str("list_addresses 의 id"), name: str("새 이름") }, ["id", "name"]), risk: "HIGH", perm: "network", run: async (s, i, c) => ({ address: (await renameSubdomain(s, String(i.id), String(i.name), c.userId)).hostname }) },
];

const onlyMc = (s: ServerRow) => { if (s.category !== "MINECRAFT") throw new Error("마인크래프트 서버에서만 할 수 있어요."); };
const propKey = (v: unknown) => { const k = String(v).trim(); if (!/^[a-z0-9.-]{2,60}$/.test(k)) throw new Error("없는 설정 이름이에요."); return k; };
/** AI 가 내려받을 주소: https 이고 IP · 내부 이름이 아닌 곳만 */
function publicHttps(raw: string): string {
  let u: URL;
  try { u = new URL(raw); } catch { throw new Error("올바른 주소가 아니에요."); }
  if (u.protocol !== "https:" || u.username || !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(u.hostname) || /\.(local|internal|lan|home|arpa)$/i.test(u.hostname)) throw new Error("공개된 https 주소만 받을 수 있어요.");
  return u.toString();
}

const MOD_LOADERS = ["fabric", "forge", "neoforge", "quilt"];
/** 게임 패널 서버만 되는 도구 */
function need(s: ServerRow) {
  if (s.backend !== "PTERODACTYL" || !s.pteroIdentifier) throw new Error("이 서버에서는 할 수 없어요.");
  return s.pteroIdentifier;
}

/** 우리가 제공하는 기능 */
const MORE: ToolDef[] = [
  { name: "maintenance_mode", description: "점검 모드를 켜거나 끈다. 마인크래프트는 허락된 사람(OP · 화이트리스트)만 들어올 수 있게 되고, 끄면 원래대로 돌아온다. 서버는 꺼지지 않는다.", input_schema: obj({ on: { type: "boolean" }, message: str("상태 페이지에 보일 안내(선택)") }, ["on"]), risk: "MEDIUM", perm: "settings", run: async (s, i, c) => {
    const r = await setMaintenance(s, !!i.on, c.userId, i.message ? String(i.message) : null);
    if (!r.on || s.category !== "MINECRAFT") return r;
    const l = await playerLists(s).catch(() => null);
    return { ...r, canJoin: l, note: "이미 들어와 있는 사람은 그대로 있어요. 내보내려면 moderate_player 를 쓰세요." };
  } },
  { name: "pause_server", description: "서버를 잠시 멈추거나 다시 연다. 멈추면 서버가 꺼지고 저절로 켜지지 않는다.", input_schema: obj({ paused: { type: "boolean" } }, ["paused"]), risk: (i) => (i.paused ? "HIGH" : "LOW"), perm: "power", run: async (s, i, c) => { if (!i.paused && (await needsEula(s))) throw new Error("마인크래프트 약관에 먼저 동의해야 해요."); await setPaused(s, !!i.paused, c.userId); return { paused: !!i.paused }; } },
  { name: "restart_with_notice", description: "1분 뒤에 다시 켜거나 끈다. 접속한 사람에게 먼저 알린다.", input_schema: obj({ action: { type: "string", enum: ["restart", "stop"] }, kick: { type: "boolean", description: "저장한 뒤 접속자 내보내기" } }, ["action"]), risk: (i) => (i.action === "stop" ? "HIGH" : "MEDIUM"), perm: "power", run: async (s, i, c) => { if (i.action === "restart" && (await needsEula(s))) throw new Error("마인크래프트 약관에 먼저 동의해야 해요."); await powerAfterWarning(s, i.action === "stop" ? "stop" : "restart", { ingame: true, discord: true, kick: !!i.kick }, c.userId); return { inSeconds: 60 }; } },
  { name: "cancel_restart", description: "1분 뒤로 잡아 둔 재시작 · 끄기를 취소한다.", input_schema: obj({}), risk: "LOW", perm: "power", run: async (s) => ({ cancelled: cancelPending(s.id) }) },
  { name: "auto_backup", description: "매일 하는 자동 백업을 보거나 바꾼다. 아무것도 안 넣으면 지금 설정만 본다.", input_schema: obj({ on: { type: "boolean" }, hour: { type: "integer", description: "0~23시" }, keep: { type: "integer", description: "남길 개수" } }), risk: "LOW", perm: "backups", run: async (s, i) => { if (Object.keys(i).length) await setAutoBackup(s, { on: typeof i.on === "boolean" ? i.on : undefined, hour: typeof i.hour === "number" ? i.hour : undefined, keep: typeof i.keep === "number" ? i.keep : undefined }); const now = await db.query.servers.findFirst({ where: eq(t.servers.id, s.id) }); return autoBackupInfo(now ?? s); } },
  { name: "run_schedule", description: "예약 작업을 지금 한 번 실행한다.", input_schema: obj({ id: { type: "number" } }, ["id"]), risk: "HIGH", perm: "schedules", run: (s, i) => pteroClient.executeSchedule(need(s), Number(i.id)) },
  { name: "close_port", description: "포트를 닫는다. 그 포트를 쓰던 기능은 멈춘다.", input_schema: obj({ id: { type: "number" } }, ["id"]), risk: "HIGH", perm: "network", run: (s, i) => pteroClient.deleteAllocation(need(s), Number(i.id)) },
  { name: "remove_address", description: "접속 주소를 지운다. 그 주소로는 더 이상 들어올 수 없다.", input_schema: obj({ id: str("list_addresses 의 id") }, ["id"]), risk: "HIGH", perm: "network", run: async (s, i, c) => { const d = await db.query.domains.findFirst({ where: and(eq(t.domains.id, String(i.id)), eq(t.domains.serverId, s.id)) }); if (!d) throw new Error("없는 주소예요."); await removeDomain(d.id, c.userId); return { removed: d.hostname }; } },
  { name: "connect_own_domain", description: "손님이 산 도메인을 연결한다. 도메인 산 곳에 넣어야 할 값(records)을 돌려준다.", input_schema: obj({ domain: str("예: play.example.com") }, ["domain"]), risk: "MEDIUM", perm: "network", run: async (s, i, c) => ({ records: (await addCustomDomain(s, String(i.domain), c.userId)).records }) },
  { name: "block_ip", description: "IP 주소를 막거나 푼다.", input_schema: obj({ ip: str("예: 1.2.3.4"), block: { type: "boolean" } }, ["ip", "block"]), risk: "MEDIUM", perm: "settings", run: async (s, i, c) => {
    const cidr = String(i.ip).trim();
    if (!validCidr(cidr)) throw new Error("IP 주소 형식이 아니에요.");
    await ensurePolicy(s);
    const mine = and(eq(t.shieldIpRules.serverId, s.id), eq(t.shieldIpRules.cidr, cidr), eq(t.shieldIpRules.action, "block"));
    await db.delete(t.shieldIpRules).where(mine);
    if (i.block) await db.insert(t.shieldIpRules).values({ serverId: s.id, cidr, action: "block", reason: null, source: "manual" });
    await logActivity({ serverId: s.id, userId: c.userId, action: i.block ? "shield.block" : "shield.unblock", meta: { cidr } });
    return { ip: cidr, blocked: !!i.block };
  } },
  { name: "status_page", description: "서버가 켜져 있는지 누구나 볼 수 있는 상태 페이지를 열거나 닫는다.", input_schema: obj({ public: { type: "boolean" } }, ["public"]), risk: "LOW", perm: "settings", run: async (s, i) => { const statusSlug = s.statusSlug ?? newStatusSlug(); await db.update(t.servers).set({ statusPublic: !!i.public, statusSlug }).where(eq(t.servers.id, s.id)); return i.public ? { url: statusUrl(`/${statusSlug}`) } : { closed: true }; } },
  // ── 마인크래프트 ──
  { name: "set_op", description: "플레이어에게 관리자(OP) 권한을 주거나 뺏는다. 권한을 주면 서버에서 무엇이든 할 수 있다.", input_schema: obj({ player: str("이름"), on: { type: "boolean" } }, ["player", "on"]), risk: (i) => (i.on ? "HIGH" : "MEDIUM"), perm: "players", on: ["mc"], run: (s, i) => playerAct(s, i.on ? "op" : "deop", String(i.player)) },
  { name: "whitelist_mode", description: "허락한 사람만 들어오게 하는 화이트리스트를 켜거나 끈다.", input_schema: obj({ on: { type: "boolean" } }, ["on"]), risk: "MEDIUM", perm: "players", on: ["mc"], run: (s, i) => playerAct(s, i.on ? "whitelistOn" : "whitelistOff") },
  { name: "join_link", description: "친구가 직접 화이트리스트에 이름을 넣는 신청 링크를 켜거나 끈다.", input_schema: obj({ on: { type: "boolean" } }, ["on"]), risk: "LOW", perm: "players", on: ["mc"], run: async (s, i) => { const j = await joinLink(s, !!i.on); return { on: j.on, url: j.on ? linkUrl(j.token) : null }; } },
  { name: "live_map", description: "인터넷에서 보는 실시간 3D 지도를 켜거나 끈다. 켠 뒤 서버를 다시 켜면 몇 분 안에 보인다.", input_schema: obj({ on: { type: "boolean" }, public: { type: "boolean", description: "누구나 볼 수 있게" } }, ["on"]), risk: "MEDIUM", perm: "plugins", on: ["mc"], run: async (s, i) => {
    if (!i.on) { await disableMap(s); return { on: false }; }
    const m = await enableMap(s);
    if (typeof i.public === "boolean") await setFeatures(s.id, { map: { ...((await features(s.id)).map ?? m), public: i.public } });
    return { state: m.state, url: mapUrl(m.slug) };
  } },
  { name: "enable_bedrock", description: "휴대폰 · 게임기(베드락)로도 들어올 수 있게 한다. 1~2분 뒤에 설치된다.", input_schema: obj({}), risk: "MEDIUM", perm: "plugins", on: ["mc"], run: async (s) => {
    const egg = s.eggId ? await db.query.eggs.findFirst({ where: eq(t.eggs.id, s.eggId) }) : null;
    if (s.backend !== "PTERODACTYL" || !BEDROCK_VARIANTS.includes((egg?.variant ?? "").toLowerCase())) throw new Error("플러그인을 쓰는 자바 서버에서만 켤 수 있어요.");
    if (s.bedrock !== "ON") await db.update(t.servers).set({ bedrock: "PENDING" }).where(eq(t.servers.id, s.id));
    return { state: s.bedrock === "ON" ? "ON" : "PENDING" };
  } },
  { name: "make_server_icon", description: "서버 목록에 보일 그림을 만들어 넣는다. 다시 켜면 보인다.", input_schema: obj({ description: str("어떤 그림인지") }, ["description"]), risk: "MEDIUM", perm: "files.write", on: ["mc"], run: async (s, i, c) => { await makeServerIcon(s, String(i.description).slice(0, 300)); await c.charge(20); return { restart: true }; } },
  { name: "remove_recommended", description: "추천 플러그인을 지운다.", input_schema: obj({ slug: { type: "string", enum: STARTERS.map((x) => x.slug) } }, ["slug"]), risk: "MEDIUM", perm: "plugins", on: ["mc"], run: async (s, i) => ({ removed: await removeStarter(s, String(i.slug)) }) },
  { name: "create_datapack", description: "직접 만든 간단한 기능(데이터팩)을 넣는다. 맞는 플러그인이 없을 때 쓴다. functions 는 {이름: 마인크래프트 명령어 여러 줄}.", input_schema: obj({ world: str("월드 폴더, 보통 world"), name: str("영문 이름"), description: str("설명"), packFormat: { type: "integer", description: "마크 버전에 맞는 pack_format" }, functions: { type: "object", additionalProperties: { type: "string" } }, loadFunction: str("켜질 때 한 번 실행할 함수(선택)"), tickFunction: str("계속 실행할 함수(선택)") }, ["world", "name", "description", "packFormat", "functions"]), risk: "MEDIUM", perm: "files.write", on: ["mc"], run: async (s, i) => ({ ...(await createDatapack(s, i as Parameters<typeof createDatapack>[1])), next: "run_command 로 reload 를 실행하면 적용" }) },
  { name: "showcase", description: "서버 둘러보기에 내 서버를 올리거나 내린다.", input_schema: obj({ on: { type: "boolean" }, description: str("서버 소개 (다섯 글자 이상)"), tags: { type: "array", items: { type: "string", enum: SHOWCASE_TAGS } } }, ["on"]), risk: "MEDIUM", perm: "settings", on: ["mc"], run: (s, i) => setShowcase(s, { on: !!i.on, description: String(i.description ?? s.features.showcase?.description ?? ""), tags: (i.tags as string[] | undefined) ?? s.features.showcase?.tags ?? [] }) },
  // ── 봇 · 앱 ──
  { name: "bot_status", description: "봇이 디스코드에 연결됐는지, 이름, 들어가 있는 서버 수, 최근에 멈춘 때를 본다.", input_schema: obj({}), risk: "LOW", perm: "settings", on: ["bot"], run: async (s) => { const { tokenVar: _, ...x } = { tokenVar: "", ...(await discordBotInfo(s)) }; return x; } },
  { name: "check_code", description: "올린 코드를 살펴본다: 언어, 시작 파일, 빠진 패키지, 비어 있는 환경변수.", input_schema: obj({}), risk: "LOW", perm: "files.read", on: ["bot", "app"], run: (s) => scanBot(s) },
  { name: "auto_setup_code", description: "코드에 맞게 빠진 패키지 · 시작 파일 · 환경변수 이름을 알아서 채운다. 코드를 바꾼 뒤에도 쓴다.", input_schema: obj({}), risk: "MEDIUM", perm: "files.write", on: ["bot", "app"], run: (s, _i, c) => autoSetupBot(s, c.userId, can(c.role, "startup")) },
  { name: "make_first_bot", description: "코드가 없을 때 바로 켤 수 있는 첫 봇을 넣는다 (/안녕 명령어 하나). 있는 파일은 덮어쓰지 않는다.", input_schema: obj({ language: { type: "string", enum: ["node", "python"], description: "서버 언어와 같게" } }, ["language"]), risk: "MEDIUM", perm: "settings", on: ["bot"], run: (s, i, c) => { if (!can(c.role, "files.write")) throw new Error("파일을 고칠 권한이 없어요."); return installStarter(s, i.language === "python" ? "python" : "node", c.userId); } },
  { name: "change_language", description: "봇을 돌리는 언어를 바꾼다. 파일은 그대로 둔다.", input_schema: obj({ language: { type: "string", enum: ["node", "python", "java", "rust"] } }, ["language"]), risk: "HIGH", perm: "startup", on: ["bot"], run: async (s, i, c) => { await switchLang(s, i.language as "node", c.userId); return { restart: true }; } },
  { name: "list_env", description: "환경변수 이름과 값이 들어 있는지를 본다. 비밀 값은 나오지 않는다.", input_schema: obj({}), risk: "LOW", perm: "files.read", on: ["bot", "app"], run: async (s) => envView(await readEnv(s)) },
  { name: "set_env", description: "환경변수 하나를 넣거나 바꾼다. value 를 비우면 이름만 만든다. 봇 토큰은 넣지 않는다 (bot_token 화면). 다시 켜면 적용.", input_schema: obj({ name: str("영문 이름"), value: str("값") }, ["name", "value"]), risk: "MEDIUM", perm: "files.write", on: ["bot", "app"], run: async (s, i) => {
    const name = String(i.name).trim(), value = whole(i.value);
    if (!/^[A-Za-z_][A-Za-z0-9_]{0,99}$/.test(name)) throw new Error("이름은 영문 · 숫자 · _ 로 적어요.");
    if (/\n/.test(value)) throw new Error("한 줄로 된 값만 넣을 수 있어요.");
    await ops.files.write(s, "/.env", setEnv(await readEnv(s), { [name]: value }));
    return { saved: name, restart: true };
  } },
  { name: "remove_env", description: "환경변수 하나를 지운다.", input_schema: obj({ name: str("이름") }, ["name"]), risk: "HIGH", perm: "files.write", on: ["bot", "app"], run: async (s, i) => { await ops.files.write(s, "/.env", dropEnv(await readEnv(s), String(i.name))); return { removed: String(i.name) }; } },
  { name: "deploy_from_github", description: "연결해 둔 GitHub 저장소의 최신 코드를 서버에 올린다.", input_schema: obj({}), risk: "HIGH", perm: "deploy", on: ["bot", "app"], run: async (s) => { const d = await queueDeployment(s.id, "manual"); void runDeployment(d.id).catch(() => undefined); return { started: true, commit: d.commitMsg }; } },
  { name: "deploy_history", description: "최근에 코드를 올린 기록과 실패한 이유를 본다.", input_schema: obj({}), risk: "LOW", perm: "deploy", on: ["bot", "app"], run: async (s) => (await recentDeployments(s.id)).slice(0, 5).map((d) => ({ status: d.status, commit: d.commitMsg, at: d.createdAt, log: d.log.slice(-1500) })) },
  { name: "list_my_servers", description: "내가 가진 다른 서버(봇 · 데이터베이스 등)를 본다.", input_schema: obj({}), risk: "LOW", perm: "view", on: ["bot", "app", "sql", "redis"], run: async (s, _i, c) => (await myServers(c.userId)).filter((x) => x.id !== s.id) },
  { name: "connect_my_database", description: "내 데이터베이스 서버를 이 봇 · 앱에 연결한다. 주소와 비밀번호를 환경변수에 바로 넣는다.", input_schema: obj({ databaseServerId: str("list_my_servers 의 id (DATABASE)"), replace: { type: "boolean", description: "이미 연결된 것을 바꿀 때" } }, ["databaseServerId"]), risk: (i) => (i.replace ? "HIGH" : "MEDIUM"), perm: "files.write", on: ["bot", "app"], run: (s, i, c) => linkDb(String(i.databaseServerId), s.id, c.userId, !!i.replace) },
  // ── 관리형 데이터베이스 ──
  { name: "db_info", description: "데이터베이스 종류 · 주소 · 준비 상태를 본다. 비밀번호는 나오지 않는다.", input_schema: obj({}), risk: "LOW", perm: "settings", on: ["sql", "redis"], run: async (s) => { const { password: _, ...x } = (await dbSource(s, "self")).info; return x; } },
  { name: "db_prepare", description: "처음 한 번, 접속 계정을 만들고 연결이 되는지 확인한다.", input_schema: obj({}), risk: "MEDIUM", perm: "settings", on: ["sql", "redis"], run: async (s, _i, c) => { if (!(await finishDbSetup(s, c.userId))) throw new Error("먼저 서버를 켜야 해요."); return { ok: true }; } },
  { name: "db_change_password", description: "데이터베이스 비밀번호를 새로 만든다. 연결해 둔 봇 · 앱은 다시 연결해야 한다.", input_schema: obj({}), risk: "HIGH", perm: "settings", on: ["sql", "redis"], run: (s, _i, c) => rotatePassword(s, "self", c.userId) },
  { name: "connect_to_my_server", description: "이 데이터베이스를 내 봇 · 앱 서버에 연결한다. 주소와 비밀번호를 그 서버의 환경변수에 바로 넣는다.", input_schema: obj({ serverId: str("list_my_servers 의 id"), replace: { type: "boolean", description: "이미 연결된 것을 바꿀 때" } }, ["serverId"]), risk: (i) => (i.replace ? "HIGH" : "MEDIUM"), perm: "settings", on: ["sql", "redis"], run: (s, i, c) => linkDb(s.id, String(i.serverId), c.userId, !!i.replace) },
  { name: "db_tables", description: "저장된 표 목록을 본다.", input_schema: obj({}), risk: "LOW", perm: "settings", on: ["sql"], run: (s) => withDb(s, listTables) },
  { name: "db_table", description: "표 하나의 칸 이름 · 종류와 내용 앞부분을 본다.", input_schema: obj({ table: str("표 이름"), schema: str("PostgreSQL 이면 schema, 보통 public"), page: { type: "integer", description: "0부터, 50줄씩" } }, ["table"]), risk: "LOW", perm: "settings", on: ["sql"], run: (s, i) => withDb(s, async (c) => { const r = await readTable(c, String(i.table), i.schema ? String(i.schema) : c.kind === "postgresql" ? "public" : null, Number(i.page ?? 0)); return { columns: r.cols.map((x) => ({ name: x.name, type: x.type, key: x.pk, nullable: x.nullable, auto: x.auto })), rows: r.rows.slice(0, 50), more: r.more }; }) },
  { name: "db_query", description: "저장된 데이터를 찾거나 바꾼다 (SQL 실행). 표 만들기, 넣기, 고치기, 지우기, 찾기 모두 된다. 지우거나 고칠 때는 먼저 select 로 몇 줄인지 확인한다.", input_schema: obj({ sql: str("SQL") }, ["sql"]), risk: (i) => sqlRisk(String(i.sql)), perm: "settings", on: ["sql"], run: (s, i) => { if (sqlTouchesPassword(String(i.sql))) throw new Error("비밀번호는 db_change_password 로만 바꿔요."); return withDb(s, (c) => runSql(c, String(i.sql).slice(0, 20_000))); } },
  { name: "redis_keys", description: "저장된 키(이름) 목록을 찾는다.", input_schema: obj({ find: str("찾을 글자(선택)") }), risk: "LOW", perm: "settings", on: ["redis"], run: (s, i) => withDb(s, (c) => listKeys(c, String(i.find ?? "").slice(0, 200))) },
  { name: "redis_read", description: "키 하나에 든 값을 본다.", input_schema: obj({ key: str("키") }, ["key"]), risk: "LOW", perm: "settings", on: ["redis"], run: (s, i) => withDb(s, (c) => readKey(c, String(i.key))) },
  { name: "redis_command", description: "저장된 값을 넣거나 바꾼다 (Redis 명령어 하나 실행: SET, DEL, EXPIRE, HSET …).", input_schema: obj({ command: str("명령어. 빈칸이 든 값은 큰따옴표로") }, ["command"]), risk: (i) => redisRisk(String(i.command)), perm: "settings", on: ["redis"], run: (s, i) => { if (redisBlocked(String(i.command))) throw new Error("이 명령은 쓸 수 없어요."); return withDb(s, (c) => runSql(c, String(i.command).slice(0, 20_000))); } },
  // ── 화면 단추 (화면이 이 호출을 보고 답 아래에 단추를 그린다) ──
  { name: "open_screen", description: `사람이 직접 해야 하는 일(토큰 · 비밀번호 보기, 약관 동의, 결제, 초대)이 있을 때 그 화면으로 가는 단추를 보여 준다. 화면: ${Object.entries(AI_SCREENS).map(([k, x]) => `${k}(${x.label})`).join(", ")}`, input_schema: obj({ screen: { type: "string", enum: Object.keys(AI_SCREENS) } }, ["screen"]), risk: "LOW", perm: "view", run: async (_s, i) => { const x = AI_SCREENS[String(i.screen)]; if (!x) throw new Error("없는 화면이에요."); return { shown: x.label }; } },
  { name: "offer_choices", description: "손님이 고르기 쉽게 답을 단추로 보여 준다. 물어볼 것이 있거나 다음에 할 만한 일이 있을 때 쓴다. 누르면 그 글이 그대로 전송된다.", input_schema: obj({ options: { type: "array", items: { type: "string" }, description: "2~4개, 손님이 말하듯 짧게" } }, ["options"]), risk: "LOW", perm: "view", run: async () => ({ shown: true }) },
];

/** SQL 이 틀렸으면 데이터베이스가 알려 준 말을 돌려줘서 AI 가 고쳐 쓰게 한다 */
async function withDb<T>(s: ServerRow, run: (c: DbConn) => Promise<T>) {
  const { info, conn } = await dbSource(s, "self");
  if (!info.running) throw new Error("데이터베이스가 꺼져 있어요. 먼저 켜야 해요.");
  if (!info.ready) throw new Error("접속 계정이 아직 없어요. db_prepare 를 먼저 하세요.");
  try { return await run(conn); } catch (e) { if (e instanceof SqlError) throw new Error(`데이터베이스 오류: ${e.message.slice(0, 600)}`); throw e; }
}
const notEnv = (path: unknown) => { if (isEnvPath(String(path))) throw new Error("비밀 값이 든 파일이라 이 방법으로는 다룰 수 없어요. 환경변수 도구를 쓰세요."); return String(path); };
const notUp = (dir: unknown) => { if (/(^|[\\/])\.\.([\\/]|$)/.test(String(dir))) throw new Error("서버 폴더 안의 경로만 쓸 수 있어요."); return String(dir); };
/** 관리자 명단 · 약관 같은 파일을 건드리면 물어본다 */
const guard = (...paths: unknown[]): Risk => (paths.some((x) => isGuardedPath(String(x ?? ""))) ? "HIGH" : "MEDIUM");
/** 내려받아 저장할 이름. 상대 서버가 정한 이름(헤더)은 쓰지 않는다 */
function pullName(i: Record<string, unknown>): string {
  let n = String(i.filename ?? "").trim();
  if (!n) { try { n = decodeURIComponent(new URL(String(i.url)).pathname.split("/").pop() ?? ""); } catch { n = ""; } if (!/\.[a-z0-9]{1,8}$/i.test(n)) return ""; }
  if (/[\\/\r\n]/.test(n)) throw new Error("저장할 이름에는 폴더를 넣을 수 없어요.");
  return n;
}
/** 가려진 채로 저장하면 진짜 값이 사라진다 */
const whole = (x: unknown) => { const v = String(x ?? ""); if (v.includes(HIDDEN)) throw new Error(`${HIDDEN} 이 들어 있으면 저장할 수 없어요. 그 줄은 빼고 edit_file 로 필요한 곳만 고치세요.`); return v; };


const MC_ONLY = new Set(["list_players", "whitelist", "moderate_player", "search_plugins", "install_plugin", "list_installed_plugins", "uninstall_plugin", "list_plugin_versions", "install_plugin_version", "install_modpack", "install_recommended", "auto_setup", "list_minecraft_versions", "change_minecraft_version", "get_game_rules", "set_game_rule", "get_server_property", "set_server_property", "set_motd", "korean_patch"]);
/** 데이터베이스 서버에서 빼는 것: 콘솔 명령 · 파일 고치기는 승인을 건너뛰거나 데이터를 깨뜨릴 수 있다 */
const NOT_DB = new Set(["run_command", "list_files", "read_file", "write_file", "edit_file", "delete_files", "download_file", "make_folder", "move_file", "copy_file", "unzip", "list_databases", "create_database", "set_docker_image", "create_schedule", "run_schedule"]);
export const TOOLS: ToolDef[] = [...BASE, ...MORE];

/** 이 서버에 맞는 AI 종류 */
export async function aiKind(s: ServerRow): Promise<AiKind> {
  if (s.category === "MINECRAFT") return "mc";
  if (s.category === "DISCORD_BOT") return "bot";
  if (s.category !== "DATABASE") return "app";
  const egg = s.eggId ? await db.query.eggs.findFirst({ where: eq(t.eggs.id, s.eggId), columns: { variant: true } }) : null;
  return /redis|valkey|keydb/i.test(egg?.variant ?? "") ? "redis" : "sql";
}
export const toolFits = (x: ToolDef, kind: AiKind) => (x.on ? x.on.includes(kind) : kind === "mc" || !MC_ONLY.has(x.name)) && !((kind === "sql" || kind === "redis") && NOT_DB.has(x.name));
export const toolsFor = (kind: AiKind, role: MemberRole) => TOOLS.filter((x) => toolFits(x, kind) && can(role, x.perm)).map((x) => {
  if (x.name !== "open_screen") return x;
  const list = screensFor(kind);
  return { ...x, description: `${x.description.split("화면: ")[0]}화면: ${list.map(([k, v]) => `${k}(${v.label})`).join(", ")}`, input_schema: obj({ screen: { type: "string", enum: list.map(([k]) => k) } }, ["screen"]) };
});
