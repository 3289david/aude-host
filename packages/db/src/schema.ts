// Audest - 전체 데이터 모델 (Drizzle ORM / PostgreSQL)
import {
  pgTable, pgEnum, text, integer, boolean, timestamp, json, jsonb, bigserial, bigint, doublePrecision,
  numeric, real, uniqueIndex, index, primaryKey,
} from "drizzle-orm/pg-core";
import { relations } from "drizzle-orm";

const id = () => text("id").primaryKey().$defaultFn(() => crypto.randomUUID());
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () => timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date());
const ts = (name: string) => timestamp(name, { withTimezone: true });

// ───────────────────────── enums ─────────────────────────
export const userRole = pgEnum("user_role", ["USER", "ADMIN"]);
export const emailTokenType = pgEnum("email_token_type", ["VERIFY", "RESET", "MAGIC"]);
export const nodeBackend = pgEnum("node_backend", ["PTERODACTYL", "LXC"]);
export const serverCategory = pgEnum("server_category", [
  "MINECRAFT", "DISCORD_BOT", "TELEGRAM_BOT", "GAME", "APP", "DATABASE", "LAVALINK", "VOICE", "GENERAL",
]);
export const serverStatus = pgEnum("server_status", ["PROVISIONING", "ACTIVE", "SUSPENDED", "EXPIRED", "INSTALL_FAILED", "DELETED"]);
export const memberRole = pgEnum("member_role", ["OWNER", "ADMIN", "MODERATOR", "DEVELOPER", "VIEWER"]);
export const domainType = pgEnum("domain_type", ["SUBDOMAIN", "CUSTOM"]);
export const deploymentStatus = pgEnum("deployment_status", ["QUEUED", "RUNNING", "SUCCESS", "FAILED", "ROLLED_BACK"]);
export const orderType = pgEnum("order_type", ["NEW_SERVER", "RENEWAL", "UPGRADE", "AI_CREDIT", "POINT_CHARGE", "POOL", "POOL_RENEWAL", "POOL_UPGRADE", "DOMAIN"]);
export const orderStatus = pgEnum("order_status", ["PENDING", "PAID", "FULFILLED", "CANCELLED", "EXPIRED", "FAILED"]);
export const paymentMethod = pgEnum("payment_method", ["BANK_TRANSFER", "GROBLE", "CRYPTO", "POINTS", "FREE", "CARD"]);
export const cryptoAsset = pgEnum("crypto_asset", ["USDT_TRC20", "USDT_SOL", "BTC", "LTC", "TRX", "SOL"]);
export const cryptoStatus = pgEnum("crypto_status", ["AWAITING", "DETECTED", "CONFIRMED", "REVIEW", "REJECTED", "EXPIRED"]);
export const preorderStatus = pgEnum("preorder_status", ["WAITING", "FULFILLED", "CANCELLED"]);
export const ticketStatus = pgEnum("ticket_status", ["OPEN", "ANSWERED", "CLOSED"]);
export const aiActionStatus = pgEnum("ai_action_status", ["EXECUTED", "PENDING_APPROVAL", "APPROVED", "REJECTED", "FAILED"]);

// ───────────────────────── 계정/인증 ─────────────────────────
export type RemoteChannels = { sms?: boolean; discord?: boolean; telegram?: boolean; mcp?: boolean };
export const users = pgTable("users", {
  id: id(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash"),
  name: text("name").notNull(),
  role: userRole("role").notNull().default("USER"),
  emailVerifiedAt: ts("email_verified_at"),
  phoneVerifiedAt: ts("phone_verified_at"),
  phoneHash: text("phone_hash").unique(),
  /** 인증한 휴대폰을 문자 관리 번호로 넣은 때. 한 번만 넣고, 지우면 다시 넣지 않는다 (번호가 바뀌면 비운다) */
  smsLineAt: ts("sms_line_at"),
  /** 본인 인증한 휴대폰 번호 (암호화). 관리자 안내 문자를 보낼 때만 풀어 쓴다 */
  phoneEnc: text("phone_enc"),
  /** 관리자끼리 보는 메모 (회원에게 보이지 않음) */
  adminNote: text("admin_note"),
  ciHash: text("ci_hash").unique(),
  totpSecret: text("totp_secret"),
  totpEnabled: boolean("totp_enabled").notNull().default(false),
  discordId: text("discord_id").unique(),
  /** 내 PC 서버(터널) 프로 플랜 만료 */
  tunnelProUntil: ts("tunnel_pro_until"),
  discordUsername: text("discord_username"),
  discordNotify: boolean("discord_notify").notNull().default(true),
  /** 마크 닉네임 (디스코드 관리자 → OP 동기화, 채팅 연동 이름) */
  mcName: text("mc_name"),
  /** 마이크로소프트 로그인으로 확인한 마크 계정 (직접 적은 이름이면 비어 있다) */
  mcUuid: text("mc_uuid"),
  githubId: text("github_id").unique(),
  googleId: text("google_id").unique(),
  kakaoId: text("kakao_id"),
  naverId: text("naver_id"),
  githubToken: text("github_token"),
  githubLogin: text("github_login"),
  avatar: text("avatar"), // 프로필 사진: 직접 올린 data URL 또는 소셜 계정 사진 주소
  oauthAvatars: jsonb("oauth_avatars").$type<Partial<Record<"discord" | "github" | "google" | "kakao" | "naver", string>>>(),
  points: integer("points").notNull().default(0),
  /** 친구 초대 코드 (audest.kr/r/코드) */
  refCode: text("ref_code").unique(),
  /** 나를 초대한 회원 */
  referredBy: text("referred_by"),
  locale: text("locale").notNull().default("ko"),
  banned: boolean("banned").notNull().default(false),
  banReason: text("ban_reason"),
  pteroUserId: integer("ptero_user_id").unique(),
  /** 새 기기에서 로그인하면 메일로 알림 */
  loginAlerts: boolean("login_alerts").notNull().default(true),
  /** 받을 알림 메일: expiry(만료 · 자동 연장) · support(고객지원 답변) · events(이벤트 · 쿠폰). false 면 안 보냄 */
  mailPrefs: jsonb("mail_prefs").$type<Partial<Record<"expiry" | "support" | "events" | "marketing" | "server" | `${"expiry" | "support" | "events" | "server" | "login" | "pay"}_dm`, boolean>>>().notNull().default({}),
  /** 회원 탈퇴한 때 (개인정보는 지우고, 결제 기록만 법정 기간 동안 남긴다) */
  deletedAt: ts("deleted_at"),
  /** 채널별 서버 관리 끄기 (없으면 켜짐) */
  remote: jsonb("remote").$type<RemoteChannels>().notNull().default({}),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const sessions = pgTable("sessions", {
  id: id(),
  tokenHash: text("token_hash").notNull().unique(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  ip: text("ip"),
  userAgent: text("user_agent"),
  expiresAt: ts("expires_at").notNull(),
  // 마지막으로 쓴 때 (로그인 기기 목록에 보여준다, 5분마다 갱신)
  lastSeenAt: ts("last_seen_at"),
  createdAt: createdAt(),
});

export const emailTokens = pgTable("email_tokens", {
  id: id(),
  tokenHash: text("token_hash").notNull().unique(),
  type: emailTokenType("type").notNull(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  expiresAt: ts("expires_at").notNull(),
  usedAt: ts("used_at"),
  createdAt: createdAt(),
});

export const apiTokens = pgTable("api_tokens", {
  id: id(),
  name: text("name").notNull(),
  prefix: text("prefix").notNull(),
  tokenHash: text("token_hash").notNull().unique(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  serverId: text("server_id"),
  /** 워크스페이스 토큰: 만든 사람이 아니라 회사(소유자 권한)로 움직이고, 그 워크스페이스 서버만 다룬다 */
  workspaceId: text("workspace_id"),
  expiresAt: ts("expires_at"),
  scopes: text("scopes").array().notNull().default([]),
  lastUsedAt: ts("last_used_at"),
  createdAt: createdAt(),
});

export const loginEvents = pgTable("login_events", {
  id: id(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  ip: text("ip").notNull(),
  fingerprint: text("fingerprint"),
  userAgent: text("user_agent"),
  /** password · magic · passkey · qr · cert · sso · discord · google · github · kakao · naver · register */
  method: text("method"),
  createdAt: createdAt(),
}, (tb) => [index("login_ip_idx").on(tb.ip), index("login_fp_idx").on(tb.fingerprint), index("login_user_idx").on(tb.userId, tb.createdAt)]);

export const rateLimitBuckets = pgTable("rate_limit_buckets", {
  key: text("key").primaryKey(),
  count: integer("count").notNull(),
  resetAt: ts("reset_at").notNull(),
});

export const phoneVerifications = pgTable("phone_verifications", {
  id: id(),
  impUid: text("imp_uid").notNull().unique(),
  userId: text("user_id"),
  purpose: text("purpose").notNull(),
  ciHash: text("ci_hash"),
  phoneHash: text("phone_hash"),
  verifiedAt: ts("verified_at"),
  createdAt: createdAt(),
});

// ───────────────────────── 노드/상품 ─────────────────────────
export const nodes = pgTable("nodes", {
  id: id(),
  name: text("name").notNull(),
  location: text("location").notNull(),
  backend: nodeBackend("backend").notNull(),
  pteroNodeId: integer("ptero_node_id"),
  pteroLocationId: integer("ptero_location_id"),
  agentUrl: text("agent_url"),
  agentSecret: text("agent_secret"),
  publicIp: text("public_ip"),
  /** 기본 접속 주소의 호스트 (예: join.audest.kr). 이 노드 IP 를 가리키는 A 레코드가 있어야 한다 */
  publicHost: text("public_host"),
  memoryMb: integer("memory_mb").notNull(),
  diskMb: integer("disk_mb").notNull(),
  cpuPercent: integer("cpu_percent").notNull(),
  maintenance: boolean("maintenance").notNull().default(false),
  /** IPv6 에이전트가 마지막으로 보고한 때. 최근이면 AAAA 를 붙인다 */
  ip6AgentAt: ts("ip6_agent_at"),
  /** 이 노드 WireGuard 의 공개 키와 접속 주소 (에이전트가 보고) */
  wgPublicKey: text("wg_public_key"),
  wgEndpoint: text("wg_endpoint"),
  /** 엣지로 가는 WireGuard 공개키 */
  ip6UpKey: text("ip6_up_key"),
  ip6UpAt: ts("ip6_up_at"),
  createdAt: createdAt(),
});

export const lxcIps = pgTable("lxc_ips", {
  id: id(),
  nodeId: text("node_id").notNull().references(() => nodes.id, { onDelete: "cascade" }),
  address: text("address").notNull(),
  serverId: text("server_id").unique(),
});

export const eggs = pgTable("eggs", {
  id: id(),
  name: text("name").notNull(),
  description: text("description"),
  category: serverCategory("category").notNull(),
  pteroNestId: integer("ptero_nest_id"),
  pteroEggId: integer("ptero_egg_id"),
  variant: text("variant"), // 예: paper, purpur, bedrock, nodejs, python, bun, terraria, mysql, lavalink, teamspeak
  lxcImage: text("lxc_image"),
  dockerImage: text("docker_image"),
  allowCustomImage: boolean("allow_custom_image").notNull().default(false),
  startup: text("startup"),
  environment: jsonb("environment").$type<Record<string, string>>(),
  enabled: boolean("enabled").notNull().default(true),
  createdAt: createdAt(),
});

export const plans = pgTable("plans", {
  id: id(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  category: serverCategory("category").notNull(),
  backend: nodeBackend("backend").notNull(),
  memoryMb: integer("memory_mb").notNull(),
  diskMb: integer("disk_mb").notNull(),
  cpuPercent: integer("cpu_percent").notNull(),
  databases: integer("databases").notNull().default(0),
  backups: integer("backups").notNull().default(10),
  allocations: integer("allocations").notNull().default(1),
  priceKrw: integer("price_krw").notNull(),
  isFree: boolean("is_free").notNull().default(false),
  sortOrder: integer("sort_order").notNull().default(0),
  active: boolean("active").notNull().default(true),
  eggId: text("egg_id").references(() => eggs.id),
  createdAt: createdAt(),
});

// ───────────────────────── 사양(리소스 풀) ─────────────────────────
// 사용자가 RAM/디스크/CPU 를 묶음으로 구매하고, 그 안에서 서버별로 자유롭게 나눠 쓴다.
export const resourcePools = pgTable("resource_pools", {
  id: id(),
  ownerId: text("owner_id").notNull().references(() => users.id),
  memoryMb: integer("memory_mb").notNull(),
  diskMb: integer("disk_mb").notNull(),
  cpuPercent: integer("cpu_percent").notNull(),
  expiresAt: ts("expires_at").notNull(),
  /** 만료 하루 전에 포인트로 30일 자동 연장 */
  autoRenew: boolean("auto_renew").notNull().default(false),
  createdAt: createdAt(),
}, (tb) => [index("pools_owner_idx").on(tb.ownerId)]);

/** 저장공간 추가 신청: 20GB 씩, 사양당 최대 100GB 까지 무료. 실제 사용량이 80% 이상이면 자동 승인 */
export const storageRequests = pgTable("storage_requests", {
  id: id(),
  poolId: text("pool_id").notNull().references(() => resourcePools.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  amountMb: integer("amount_mb").notNull(),
  status: text("status").notNull().default("PENDING"), // PENDING | APPROVED | REJECTED
  auto: boolean("auto").notNull().default(false),
  usagePct: integer("usage_pct").notNull().default(0),
  decidedBy: text("decided_by"),
  decidedAt: ts("decided_at"),
  createdAt: createdAt(),
}, (tb) => [index("storage_req_pool_idx").on(tb.poolId, tb.status)]);

/** 사양 공유: 소유자가 초대한 사람도 같은 사양 안에서 서버를 만들고 나눠 쓴다 */
export const poolMembers = pgTable("pool_members", {
  id: id(),
  poolId: text("pool_id").notNull().references(() => resourcePools.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  createdAt: createdAt(),
}, (tb) => [uniqueIndex("pool_member_unique").on(tb.poolId, tb.userId), index("pool_members_user_idx").on(tb.userId)]);

// ───────────────────────── 서버 ─────────────────────────
export type ServerFeatures = {
  /** 실시간 지도 (BlueMap): PENDING 설치 대기 → INSTALLED 첫 실행 대기 → ON */
  map?: { state: "PENDING" | "INSTALLED" | "ON" | "FAILED"; port?: number; allocationId?: number; slug: string; public: boolean };
  /** 화이트리스트 신청 링크 */
  join?: { token: string; on: boolean; bedrock?: boolean };
  /** 한국어 패치를 적용한 시각 */
  korean?: string;
  /** 새 마크 서버 자동 세팅: PENDING 설치 대기 → INSTALLED 첫 실행 대기 → DONE */
  auto?: { state: "PENDING" | "INSTALLED" | "DONE"; voicePort?: number; voiceAllocId?: number; installed?: string[]; at?: string; /** 설치 화면에서 고를 때까지 기다리는 때 (지나면 전부 설치) */ until?: string; /** 고른 것 (없으면 전부) */ items?: string[] };
  /** 추천 플러그인 마무리: 서버가 켜지면 한국어 · 권한을 맞출 것 */
  tune?: { slugs: string[]; at: string };
  /** AI 자동 모드: 켜면 위험한 작업도 묻지 않고 바로 한다 */
  aiAuto?: boolean;
  /** 점검 모드를 켜면서 우리가 화이트리스트를 켰다 (끄면 되돌린다) */
  maintLock?: boolean;
  /** Audefend: 게임 서버(Paper)가 PROXY protocol 을 받게 설정됨 → 게이트웨이 mc-shield 가 진짜 접속자 IP 를 붙여 보낸다 */
  proxyProtocol?: boolean;
  /** 관리형 MySQL 서버의 접속 계정 (비밀번호는 암호화) */
  dbAccess?: { user: string; database: string; pass: string };
  /** 서버 둘러보기(/showcase)에 올리기: 소개 · 태그 */
  showcase?: { on: boolean; description: string; tags: string[]; at: string };
};

export const servers = pgTable("servers", {
  id: id(),
  name: text("name").notNull(),
  ownerId: text("owner_id").notNull().references(() => users.id),
  planId: text("plan_id").notNull().references(() => plans.id),
  poolId: text("pool_id").references(() => resourcePools.id),
  nodeId: text("node_id").references(() => nodes.id),
  eggId: text("egg_id").references(() => eggs.id),
  category: serverCategory("category").notNull(),
  backend: nodeBackend("backend").notNull(),
  status: serverStatus("status").notNull().default("PROVISIONING"),
  pteroServerId: integer("ptero_server_id").unique(),
  pteroIdentifier: text("ptero_identifier").unique(),
  lxcName: text("lxc_name").unique(),
  lxcIp: text("lxc_ip"),
  /** LXC(VPS): 호스트 포트 블록 시작 (start ~ start+count-1 → 컨테이너 같은 포트, TCP · UDP) */
  portStart: integer("port_start"),
  portCount: integer("port_count"),
  /** LXC(VPS): 남는 공인 IP 가 있으면 준다 */
  dedicatedIp: text("dedicated_ip"),
  sshUser: text("ssh_user"),
  extraMemoryMb: integer("extra_memory_mb").notNull().default(0),
  extraDiskMb: integer("extra_disk_mb").notNull().default(0),
  extraCpuPercent: integer("extra_cpu_percent").notNull().default(0),
  extraExpiresAt: ts("extra_expires_at"),
  expiresAt: ts("expires_at").notNull(),
  maintenance: boolean("maintenance").notNull().default(false),
  maintenanceMsg: text("maintenance_msg"),
  statusSlug: text("status_slug").unique(),
  statusPublic: boolean("status_public").notNull().default(false),
  discordInvite: text("discord_invite"),
  staticMode: boolean("static_mode").notNull().default(false),
  autoRestartCrash: boolean("auto_restart_crash").notNull().default(false),
  /** 서버가 멈추면 AI 가 로그를 읽고 이유를 메일로 알려 준다 */
  crashExplain: boolean("crash_explain").notNull().default(true),
  /** 워크스페이스(팀 · 기업)에 넣은 서버: 워크스페이스 멤버가 역할대로 관리한다 */
  workspaceId: text("workspace_id"),
  healthcheckType: text("healthcheck_type"),
  healthcheckTarget: text("healthcheck_target"),
  healthcheckAutoRestart: boolean("healthcheck_auto_restart").notNull().default(false),
  healthFailCount: integer("health_fail_count").notNull().default(0),
  lastHealthAt: ts("last_health_at"),
  lastHealthOk: boolean("last_health_ok"),
  mcLoader: text("mc_loader"),
  /** Bedrock 접속(Geyser): PENDING 설치 대기 → INSTALLED 첫 실행 대기 → ON, 실패면 FAILED, 안 쓰면 null */
  bedrock: text("bedrock"),
  /** 마인크래프트 EULA 에 주인이 동의한 때. 동의해야 서버를 켤 수 있다 (eula.txt 를 대신 써 준다) */
  mcEulaAt: timestamp("mc_eula_at", { withTimezone: true }),
  /** 매일 자동 백업 (기본 켜짐). 시각이 비어 있으면 서버마다 새벽 3~6시 중 하나로 나눈다 (한국 시간) */
  autoBackup: boolean("auto_backup").notNull().default(true),
  autoBackupHour: integer("auto_backup_hour"),
  /** 자동 백업을 몇 개까지 남길지. 오래된 자동 백업부터 지운다 (직접 만든 것 · 잠근 것은 안 지운다) */
  autoBackupKeep: integer("auto_backup_keep").notNull().default(3),
  autoBackupAt: timestamp("auto_backup_at", { withTimezone: true }),
  autoBackupError: text("auto_backup_error"),
  /** 마크 부가 기능 상태: 실시간 지도 · 화이트리스트 신청 링크 */
  features: jsonb("features").$type<ServerFeatures>().notNull().default({}),
  botMode: text("bot_mode"), // 텔레그램: POLLING | WEBHOOK
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (tb) => [index("servers_owner_idx").on(tb.ownerId), index("servers_expires_idx").on(tb.expiresAt)]);

export const serverMembers = pgTable("server_members", {
  id: id(),
  serverId: text("server_id").notNull().references(() => servers.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  role: memberRole("role").notNull(),
  createdAt: createdAt(),
}, (tb) => [uniqueIndex("member_unique").on(tb.serverId, tb.userId)]);

export const serverInvites = pgTable("server_invites", {
  id: id(),
  serverId: text("server_id").notNull().references(() => servers.id, { onDelete: "cascade" }),
  email: text("email").notNull(),
  role: memberRole("role").notNull(),
  tokenHash: text("token_hash").notNull().unique(),
  expiresAt: ts("expires_at").notNull(),
  createdAt: createdAt(),
});

export const serverTransfers = pgTable("server_transfers", {
  id: id(),
  serverId: text("server_id").notNull().references(() => servers.id, { onDelete: "cascade" }),
  fromUserId: text("from_user_id").notNull(),
  toEmail: text("to_email").notNull(),
  tokenHash: text("token_hash").notNull().unique(),
  expiresAt: ts("expires_at").notNull(),
  acceptedAt: ts("accepted_at"),
  createdAt: createdAt(),
});

export const domains = pgTable("domains", {
  id: id(),
  serverId: text("server_id").notNull().references(() => servers.id, { onDelete: "cascade" }),
  type: domainType("type").notNull(),
  hostname: text("hostname").notNull().unique(),
  cfRecordIds: text("cf_record_ids").array().notNull().default([]),
  cfCustomHostId: text("cf_custom_host_id"),
  sslStatus: text("ssl_status"),
  verified: boolean("verified").notNull().default(false),
  createdAt: createdAt(),
});

export const serverWebhooks = pgTable("server_webhooks", {
  id: id(),
  serverId: text("server_id").notNull().references(() => servers.id, { onDelete: "cascade" }),
  url: text("url").notNull(),
  events: text("events").array().notNull(),
  secret: text("secret").notNull(),
  createdAt: createdAt(),
});

export const activityLogs = pgTable("activity_logs", {
  id: id(),
  serverId: text("server_id").references(() => servers.id, { onDelete: "set null" }),
  userId: text("user_id").references(() => users.id, { onDelete: "set null" }),
  action: text("action").notNull(),
  meta: jsonb("meta"),
  ip: text("ip"),
  createdAt: createdAt(),
}, (tb) => [index("act_server_idx").on(tb.serverId, tb.createdAt), index("act_user_idx").on(tb.userId, tb.createdAt)]);

export const resourceSamples = pgTable("resource_samples", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  serverId: text("server_id").notNull().references(() => servers.id, { onDelete: "cascade" }),
  cpu: real("cpu").notNull(),
  memoryMb: real("memory_mb").notNull(),
  diskMb: real("disk_mb").notNull(),
  netRxKb: real("net_rx_kb").notNull().default(0),
  netTxKb: real("net_tx_kb").notNull().default(0),
  createdAt: createdAt(),
}, (tb) => [index("res_server_idx").on(tb.serverId, tb.createdAt)]);

export const uptimeChecks = pgTable("uptime_checks", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  serverId: text("server_id").notNull().references(() => servers.id, { onDelete: "cascade" }),
  ok: boolean("ok").notNull(),
  latencyMs: integer("latency_ms"),
  createdAt: createdAt(),
}, (tb) => [index("uptime_server_idx").on(tb.serverId, tb.createdAt)]);

export const envGroups = pgTable("env_groups", {
  id: id(),
  ownerId: text("owner_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  vars: jsonb("vars").$type<Record<string, string>>().notNull(),
  createdAt: createdAt(),
});

export const envGroupLinks = pgTable("env_group_links", {
  envGroupId: text("env_group_id").notNull().references(() => envGroups.id, { onDelete: "cascade" }),
  serverId: text("server_id").notNull().references(() => servers.id, { onDelete: "cascade" }),
}, (tb) => [primaryKey({ columns: [tb.envGroupId, tb.serverId] })]);

export const communityPresets = pgTable("community_presets", {
  id: id(),
  authorId: text("author_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  description: text("description").notNull(),
  category: serverCategory("category").notNull(),
  eggId: text("egg_id").references(() => eggs.id),
  dockerImage: text("docker_image"),
  startup: text("startup"),
  environment: jsonb("environment").$type<Record<string, string>>(),
  thumbnail: text("thumbnail"),
  approved: boolean("approved").notNull().default(false),
  uses: integer("uses").notNull().default(0),
  createdAt: createdAt(),
});

export const presetReports = pgTable("preset_reports", {
  id: id(),
  presetId: text("preset_id").notNull().references(() => communityPresets.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  reason: text("reason").notNull(),
  resolved: boolean("resolved").notNull().default(false),
  createdAt: createdAt(),
});

export const gitConfigs = pgTable("git_configs", {
  serverId: text("server_id").primaryKey().references(() => servers.id, { onDelete: "cascade" }),
  repo: text("repo").notNull(),
  branch: text("branch").notNull(),
  buildCommand: text("build_command"),
  deployPath: text("deploy_path").notNull().default("/"),
  autoDeploy: boolean("auto_deploy").notNull().default(true),
  webhookSecret: text("webhook_secret").notNull(),
  createdAt: createdAt(),
});

export const deployments = pgTable("deployments", {
  id: id(),
  serverId: text("server_id").notNull().references(() => servers.id, { onDelete: "cascade" }),
  commitSha: text("commit_sha").notNull(),
  commitMsg: text("commit_msg"),
  trigger: text("trigger").notNull(),
  status: deploymentStatus("status").notNull().default("QUEUED"),
  log: text("log").notNull().default(""),
  backupRef: text("backup_ref"),
  startedAt: ts("started_at"),
  finishedAt: ts("finished_at"),
  createdAt: createdAt(),
});

export const lxcBackups = pgTable("lxc_backups", {
  id: id(),
  serverId: text("server_id").notNull().references(() => servers.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  sizeBytes: bigint("size_bytes", { mode: "number" }).notNull().default(0),
  locked: boolean("locked").notNull().default(false),
  status: text("status").notNull().default("CREATING"),
  createdAt: createdAt(),
});

export const sshLoginCodes = pgTable("ssh_login_codes", {
  id: id(),
  codeHash: text("code_hash").notNull().unique(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  serverId: text("server_id").notNull().references(() => servers.id, { onDelete: "cascade" }),
  expiresAt: ts("expires_at").notNull(),
  usedAt: ts("used_at"),
  createdAt: createdAt(),
});

// ───────────────────────── 주문/결제 ─────────────────────────
export const coupons = pgTable("coupons", {
  id: id(),
  code: text("code").notNull().unique(),
  percentOff: integer("percent_off"),
  amountOff: integer("amount_off"),
  maxUses: integer("max_uses"),
  perUser: integer("per_user").notNull().default(1),
  usedCount: integer("used_count").notNull().default(0),
  minAmount: integer("min_amount").notNull().default(0),
  appliesTo: orderType("applies_to").array().notNull().default([]),
  ownerUserId: text("owner_user_id"), // 포인트샵 개인 쿠폰
  expiresAt: ts("expires_at"),
  createdAt: createdAt(),
});

export type OrderPayload = {
  /** 도메인 주문. 여러 개면 domains, domain 은 첫 번째 */
  domain?: string;
  domains?: string[];
  years?: number;
  /** 이미 산 도메인 연장 */
  renewZoneId?: string;
  workspaceId?: string;
  planId?: string;
  serverId?: string;
  serverName?: string;
  eggId?: string;
  presetId?: string;
  nodeId?: string;
  newPlanId?: string;
  days?: number;
  credits?: number;
  points?: number;
  poolId?: string;
  memoryMb?: number;
  diskMb?: number;
  cpuPercent?: number;
  /** 붙은 할인 이름 (크리스마스 특가 10% 등) */
  discountLabel?: string;
  /** 업그레이드를 이미 적용했는지 (다시 이행해도 두 번 하지 않게) */
  applied?: boolean;
};

export const orders = pgTable("orders", {
  id: id(),
  userId: text("user_id").notNull().references(() => users.id),
  type: orderType("type").notNull(),
  status: orderStatus("status").notNull().default("PENDING"),
  method: paymentMethod("method").notNull(),
  amountKrw: integer("amount_krw").notNull(),
  discountKrw: integer("discount_krw").notNull().default(0),
  payload: jsonb("payload").$type<OrderPayload>().notNull(),
  depositorName: text("depositor_name"),
  couponId: text("coupon_id").references(() => coupons.id),
  grobleOrderId: text("groble_order_id").unique(),
  /** 카드 결제(토스페이먼츠) 결제 키. 환불할 때 쓴다 */
  cardPaymentKey: text("card_payment_key").unique(),
  paidAt: ts("paid_at"),
  fulfilledAt: ts("fulfilled_at"),
  expiresAt: ts("expires_at").notNull(),
  adminNote: text("admin_note"),
  failReason: text("fail_reason"),
  createdAt: createdAt(),
}, (tb) => [index("orders_user_idx").on(tb.userId, tb.createdAt), index("orders_status_idx").on(tb.status)]);

// 세금 증빙: 현금영수증 · 세금계산서 신청 (주문 1개에 하나만). 관리자가 홈택스에서 발행하고 승인번호를 넣으면 메일로 보낸다.
export const taxDocKind = pgEnum("tax_doc_kind", ["CASH_RECEIPT", "TAX_INVOICE"]);
export const taxDocStatus = pgEnum("tax_doc_status", ["REQUESTED", "ISSUED", "REJECTED"]);
export type TaxDocInfo = {
  // 현금영수증
  purpose?: "INCOME" | "EXPENSE"; identity?: string;
  // 세금계산서
  bizNo?: string; company?: string; ceo?: string; address?: string; bizType?: string; bizItem?: string; email?: string;
};
export const taxDocs = pgTable("tax_docs", {
  id: id(),
  orderId: text("order_id").notNull().unique().references(() => orders.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  kind: taxDocKind("kind").notNull(),
  status: taxDocStatus("status").notNull().default("REQUESTED"),
  info: jsonb("info").$type<TaxDocInfo>().notNull(),
  approvalNo: text("approval_no"),
  note: text("note"),
  issuedAt: ts("issued_at"),
  createdAt: createdAt(),
}, (tb) => [index("tax_docs_status_idx").on(tb.status, tb.createdAt)]);

export const bankAccounts = pgTable("bank_accounts", {
  id: id(),
  bankName: text("bank_name").notNull(),
  accountNo: text("account_no").notNull(),
  holder: text("holder").notNull(),
  active: boolean("active").notNull().default(true),
  createdAt: createdAt(),
});

export const bankDeposits = pgTable("bank_deposits", {
  id: id(),
  externalId: text("external_id").notNull().unique(),
  depositorName: text("depositor_name").notNull(),
  amountKrw: integer("amount_krw").notNull(),
  depositedAt: ts("deposited_at").notNull(),
  orderId: text("order_id").unique().references(() => orders.id),
  raw: jsonb("raw").notNull(),
  createdAt: createdAt(),
});

export const cryptoWallets = pgTable("crypto_wallets", {
  id: id(),
  asset: cryptoAsset("asset").notNull().unique(),
  address: text("address").notNull(),
  active: boolean("active").notNull().default(true),
});

export const cryptoPayments = pgTable("crypto_payments", {
  id: id(),
  orderId: text("order_id").notNull().unique().references(() => orders.id),
  asset: cryptoAsset("asset").notNull(),
  address: text("address").notNull(),
  amountCrypto: numeric("amount_crypto", { precision: 30, scale: 10 }).notNull(),
  rateKrw: numeric("rate_krw", { precision: 30, scale: 4 }).notNull(),
  status: cryptoStatus("status").notNull().default("AWAITING"),
  txHash: text("tx_hash").unique(),
  receivedAmount: numeric("received_amount", { precision: 30, scale: 10 }),
  confirmations: integer("confirmations").notNull().default(0),
  expiresAt: ts("expires_at").notNull(),
  createdAt: createdAt(),
});

export const couponUses = pgTable("coupon_uses", {
  id: id(),
  couponId: text("coupon_id").notNull().references(() => coupons.id),
  userId: text("user_id").notNull().references(() => users.id),
  orderId: text("order_id"),
  createdAt: createdAt(),
});

export const preorders = pgTable("preorders", {
  id: id(),
  userId: text("user_id").notNull().references(() => users.id),
  orderId: text("order_id").notNull().unique().references(() => orders.id),
  planId: text("plan_id").notNull(),
  status: preorderStatus("status").notNull().default("WAITING"),
  createdAt: createdAt(),
  fulfilledAt: ts("fulfilled_at"),
});

// ───────────────────────── 포인트/프로모션 ─────────────────────────
export const pointLogs = pgTable("point_logs", {
  id: id(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  delta: integer("delta").notNull(),
  reason: text("reason").notNull(),
  refId: text("ref_id"),
  createdAt: createdAt(),
}, (tb) => [index("points_user_idx").on(tb.userId, tb.createdAt), index("points_ref_idx").on(tb.reason, tb.refId)]);

export const surveys = pgTable("surveys", {
  id: id(),
  title: text("title").notNull(),
  question: text("question").notNull(),
  options: text("options").array().notNull(),
  multi: boolean("multi").notNull().default(false),
  channelId: text("channel_id"),
  messageId: text("message_id"),
  closesAt: ts("closes_at"),
  active: boolean("active").notNull().default(true),
  createdAt: createdAt(),
});

export const surveyResponses = pgTable("survey_responses", {
  id: id(),
  surveyId: text("survey_id").notNull().references(() => surveys.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  choices: integer("choices").array().notNull(),
  text: text("text"),
  createdAt: createdAt(),
}, (tb) => [uniqueIndex("survey_resp_unique").on(tb.surveyId, tb.userId)]);

export const discordRewardKeys = pgTable("discord_reward_keys", {
  key: text("key").primaryKey(),
  createdAt: createdAt(),
});

// ───────────────────────── 지원 ─────────────────────────
export const supportTickets = pgTable("support_tickets", {
  id: id(),
  userId: text("user_id").notNull().references(() => users.id),
  subject: text("subject").notNull(),
  status: ticketStatus("status").notNull().default("OPEN"),
  serverId: text("server_id"),
  discordChannelId: text("discord_channel_id"),
  claimedBy: text("claimed_by"),
  /** 고객지원 채팅: AI 가 답하는 중(AI) / 상담원 연결됨(HUMAN). 일반 티켓은 null */
  chatMode: text("chat_mode"),
  /** 분류: tech | billing | refund | outage | transfer | upgrade | delete | other */
  category: text("category"),
  /** 우선순위: urgent | high | normal | low */
  priority: text("priority"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/** 디스코드 활동 점수 (결제 포인트와 따로). 채팅 · 출석 · 초대로 쌓고 할인 쿠폰으로 바꾼다 */
export const discordActivity = pgTable("discord_activity", {
  discordId: text("discord_id").primaryKey(),
  score: integer("score").notNull().default(0),
  total: integer("total").notNull().default(0),
  invites: integer("invites").notNull().default(0),
  streak: integer("streak").notNull().default(0),
  lastAttend: text("last_attend"),
  lastChatAt: ts("last_chat_at"),
  day: text("day"),
  dayChat: integer("day_chat").notNull().default(0),
  invitedBy: text("invited_by"),
  updatedAt: updatedAt(),
});

export const supportMessages = pgTable("support_messages", {
  id: id(),
  ticketId: text("ticket_id").notNull().references(() => supportTickets.id, { onDelete: "cascade" }),
  authorId: text("author_id").notNull().references(() => users.id),
  isStaff: boolean("is_staff").notNull().default(false),
  /** AI 상담 답변 (authorId 는 문의한 사용자) */
  isAi: boolean("is_ai").notNull().default(false),
  body: text("body").notNull(),
  createdAt: createdAt(),
});

// ───────────────────────── AI ─────────────────────────
export const aiChats = pgTable("ai_chats", {
  id: id(),
  serverId: text("server_id").notNull().references(() => servers.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  model: text("model").notNull(),
  messages: jsonb("messages").$type<unknown[]>().notNull().default([]),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const aiActions = pgTable("ai_actions", {
  id: id(),
  serverId: text("server_id").notNull().references(() => servers.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  chatId: text("chat_id"),
  tool: text("tool").notNull(),
  input: jsonb("input").notNull(),
  risk: text("risk").notNull(),
  status: aiActionStatus("status").notNull(),
  output: jsonb("output"),
  createdAt: createdAt(),
  decidedAt: ts("decided_at"),
});

export const pluginBuildJobs = pgTable("plugin_build_jobs", {
  id: id(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  serverId: text("server_id").notNull().references(() => servers.id, { onDelete: "cascade" }),
  prompt: text("prompt").notNull(),
  status: text("status").notNull().default("QUEUED"),
  source: jsonb("source").$type<Record<string, string>>(),
  log: text("log").notNull().default(""),
  jarPath: text("jar_path"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

// ───────────────────────── 관리자/사이트 ─────────────────────────
export const adminRoleAssignments = pgTable("admin_role_assignments", {
  id: id(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  area: text("area").notNull(),
}, (tb) => [uniqueIndex("admin_role_unique").on(tb.userId, tb.area)]);

export const announcements = pgTable("announcements", {
  id: id(),
  message: text("message").notNull(),
  level: text("level").notNull().default("info"),
  active: boolean("active").notNull().default(true),
  startsAt: ts("starts_at").notNull().defaultNow(),
  endsAt: ts("ends_at"),
  createdAt: createdAt(),
});

export type NoticeBar = { /** 비우면 제목 */ text: string; days: number | null; from: string; until: string | null };
export const blogPosts = pgTable("blog_posts", {
  id: id(),
  slug: text("slug").notNull().unique(),
  title: text("title").notNull(),
  excerpt: text("excerpt").notNull(),
  content: text("content").notNull(),
  /** blog: 블로그(/blog) · notice: 공지사항(/notice) */
  kind: text("kind").$type<"blog" | "notice">().notNull().default("blog"),
  /** 대표 그림 이름(/img/<이름>.webp) 또는 올린 사진 주소. 비우면 제목에 맞게 고른다 */
  cover: text("cover"),
  /** 공지 목록 맨 위에 고정 */
  pinned: boolean("pinned").notNull().default(false),
  /** 대시보드와 홈에 한 줄로 보일 문구. null 이면 안 보인다 */
  bar: jsonb("bar").$type<NoticeBar>(),
  /** true 여도 publishedAt 이 아직이면 예약이다 */
  published: boolean("published").notNull().default(false),
  publishedAt: ts("published_at"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/** 글에 넣은 사진 (관리자가 올린 것, webp 로 줄여서 base64) */
export const postImages = pgTable("post_images", {
  id: id(), mime: text("mime").notNull(), data: text("data").notNull(), createdBy: text("created_by"), createdAt: createdAt(),
});

export const events = pgTable("events", {
  id: id(),
  title: text("title").notNull(),
  description: text("description").notNull(),
  startsAt: ts("starts_at").notNull(),
  endsAt: ts("ends_at").notNull(),
  active: boolean("active").notNull().default(true),
  createdAt: createdAt(),
});

export const siteSettings = pgTable("site_settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
});

export const systemLogs = pgTable("system_logs", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  level: text("level").notNull(),
  source: text("source").notNull(),
  message: text("message").notNull(),
  meta: jsonb("meta"),
  createdAt: createdAt(),
}, (tb) => [index("syslog_created_idx").on(tb.createdAt)]);

export const pendingGrants = pgTable("pending_grants", {
  id: id(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(), // POINTS | AI_CREDIT | EXTRA_RESOURCE | SERVER_DAYS
  payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
  reason: text("reason").notNull(),
  status: text("status").notNull().default("PENDING"),
  requestedBy: text("requested_by").notNull(),
  decidedBy: text("decided_by"),
  createdAt: createdAt(),
});

export const linktreeLinks = pgTable("linktree_links", {
  id: id(),
  label: text("label").notNull(),
  url: text("url").notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
});

/** 사용자가 봇을 자기 디스코드 서버에 초대해 Aude 서버를 연결한 기록 */
export const discordGuildLinks = pgTable("discord_guild_links", {
  id: id(),
  guildId: text("guild_id").notNull(),
  guildName: text("guild_name"),
  serverId: text("server_id").notNull().references(() => servers.id, { onDelete: "cascade" }),
  /** 상태 패널을 올린 채널 · 메시지 (자동 갱신) */
  channelId: text("channel_id"),
  messageId: text("message_id"),
  /** 인게임 채팅과 이어 줄 채널 */
  chatChannelId: text("chat_channel_id"),
  /** 이 역할이 있는 사람만 마크 OP (연동된 마크 닉네임 기준) */
  opRoleId: text("op_role_id"),
  addedBy: text("added_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: createdAt(),
}, (tb) => [uniqueIndex("dgl_guild_server_uq").on(tb.guildId, tb.serverId), index("dgl_guild_idx").on(tb.guildId)]);

export const discordConfig = pgTable("discord_config", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});

export const userMessages = pgTable("user_messages", {
  id: id(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  body: text("body").notNull(),
  readAt: ts("read_at"),
  createdAt: createdAt(),
});

export const modLogs = pgTable("mod_logs", {
  id: id(),
  guildId: text("guild_id").notNull(),
  targetId: text("target_id").notNull(),
  moderatorId: text("moderator_id"), // null = AI/자동
  action: text("action").notNull(),
  reason: text("reason"),
  createdAt: createdAt(),
});

// ───────────────────────── relations ─────────────────────────
export const usersRelations = relations(users, ({ many }) => ({
  servers: many(servers),
  orders: many(orders),
}));

export const serversRelations = relations(servers, ({ one, many }) => ({
  owner: one(users, { fields: [servers.ownerId], references: [users.id] }),
  plan: one(plans, { fields: [servers.planId], references: [plans.id] }),
  node: one(nodes, { fields: [servers.nodeId], references: [nodes.id] }),
  egg: one(eggs, { fields: [servers.eggId], references: [eggs.id] }),
  members: many(serverMembers),
  domains: many(domains),
}));

export const serverMembersRelations = relations(serverMembers, ({ one }) => ({
  server: one(servers, { fields: [serverMembers.serverId], references: [servers.id] }),
  user: one(users, { fields: [serverMembers.userId], references: [users.id] }),
}));

export const domainsRelations = relations(domains, ({ one }) => ({
  server: one(servers, { fields: [domains.serverId], references: [servers.id] }),
}));

export const plansRelations = relations(plans, ({ one }) => ({
  egg: one(eggs, { fields: [plans.eggId], references: [eggs.id] }),
}));

export const ordersRelations = relations(orders, ({ one }) => ({
  user: one(users, { fields: [orders.userId], references: [users.id] }),
  coupon: one(coupons, { fields: [orders.couponId], references: [coupons.id] }),
  crypto: one(cryptoPayments, { fields: [orders.id], references: [cryptoPayments.orderId] }),
}));

export const cryptoPaymentsRelations = relations(cryptoPayments, ({ one }) => ({
  order: one(orders, { fields: [cryptoPayments.orderId], references: [orders.id] }),
}));

export const supportTicketsRelations = relations(supportTickets, ({ one, many }) => ({
  user: one(users, { fields: [supportTickets.userId], references: [users.id] }),
  messages: many(supportMessages),
}));

export const supportMessagesRelations = relations(supportMessages, ({ one }) => ({
  ticket: one(supportTickets, { fields: [supportMessages.ticketId], references: [supportTickets.id] }),
  author: one(users, { fields: [supportMessages.authorId], references: [users.id] }),
}));

// ───────────────────────── 웹사이트 호스팅 ─────────────────────────
export const sites = pgTable("sites", {
  id: id(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  spa: boolean("spa").notNull().default(false),
  fileCount: integer("file_count").notNull().default(0),
  sizeBytes: bigint("size_bytes", { mode: "number" }).notNull().default(0),
  deployedAt: ts("deployed_at"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (x) => [index("sites_user_idx").on(x.userId)]);

export const siteDomains = pgTable("site_domains", {
  id: id(),
  siteId: text("site_id").notNull().references(() => sites.id, { onDelete: "cascade" }),
  type: domainType("type").notNull(),
  hostname: text("hostname").notNull().unique(),
  verified: boolean("verified").notNull().default(false),
  createdAt: createdAt(),
});

export const sitesRelations = relations(sites, ({ many }) => ({
  domains: many(siteDomains),
}));
export const siteDomainsRelations = relations(siteDomains, ({ one }) => ({
  site: one(sites, { fields: [siteDomains.siteId], references: [sites.id] }),
}));

// ───────── Audefend: 모든 호스팅 서비스 통합 보안 ─────────
/** 서비스마다 자동으로 정하는 보호 방식 */
export const shieldMode = pgEnum("shield_mode", ["CLOUDFLARE", "GATEWAY", "AGENT", "PRIVATE"]);
export type ShieldSettings = {
  /** 게이트웨이(TCP/UDP): IP 하나가 동시에 맺을 수 있는 연결 수 */
  connPerIp: number;
  /** IP 하나가 1초에 새로 맺을 수 있는 연결 수 */
  newConnPerSec: number;
  /** UDP: IP 하나가 1초에 보낼 수 있는 패킷 수 */
  udpPps: number;
  /** 웹: IP 하나가 1분에 보낼 수 있는 요청 수 */
  webRpm: number;
  /** 막을 나라 (ISO 2글자) */
  blockCountries: string[];
  /** 이 나라만 허용 (비우면 전부) */
  allowCountries: string[];
  /** 공격 모드: 한도를 크게 줄이고 새 IP 는 더 엄격하게 */
  underAttack: boolean;
  /** 자동 차단 (한도를 계속 넘는 IP 를 잠깐 막기) */
  autoBan: boolean;
  autoBanMinutes: number;
  /** 공격이 감지되면 공격 모드를 알아서 켠다 (없으면 켜짐) */
  autoAttack?: boolean;
  /** 자동으로 켜진 공격 모드가 끝나는 때 (ISO) */
  autoAttackUntil?: string | null;
};
export const shieldPolicies = pgTable("shield_policies", {
  serverId: text("server_id").primaryKey().references(() => servers.id, { onDelete: "cascade" }),
  mode: shieldMode("mode").notNull(),
  /** web · api · game · tcp · udp · ssh · bot · db */
  profile: text("profile").notNull(),
  settings: jsonb("settings").$type<ShieldSettings>().notNull(),
  gatewayId: text("gateway_id"),
  /** 게이트웨이에서 여는 포트: 공개 포트 → 집 서버 목적지 */
  ports: jsonb("ports").$type<{ proto: "tcp" | "udp" | "both"; publicPort: number; target: string; targetPort: number; game?: "java" | "bedrock" }[]>().notNull().default([]),
  updatedAt: updatedAt(),
});
export const shieldGateways = pgTable("shield_gateways", {
  id: id(),
  name: text("name").notNull(),
  region: text("region"),
  publicIp: text("public_ip").notNull(),
  /** 에이전트가 부를 때 쓰는 토큰 (해시) */
  tokenHash: text("token_hash").notNull(),
  /** gateway: TCP/UDP 게이트웨이 · web: 집 서버의 웹 보호 프록시 */
  role: text("role").notNull().default("gateway"),
  enabled: boolean("enabled").notNull().default(true),
  lastSeenAt: ts("last_seen_at"),
  /** 마지막 보고: pps · bps · 연결 수 · CPU · 메모리 */
  stats: jsonb("stats").$type<{ ppsIn: number; ppsOut: number; bpsIn: number; bpsOut: number; conns: number; cpu: number; memPct: number; bans: number; version?: string }>(),
  createdAt: createdAt(),
});
export const shieldIpRules = pgTable("shield_ip_rules", {
  id: id(),
  /** 비우면 모든 서비스에 */
  serverId: text("server_id").references(() => servers.id, { onDelete: "cascade" }),
  cidr: text("cidr").notNull(),
  action: text("action").notNull(), // allow | block
  reason: text("reason"),
  source: text("source").notNull().default("manual"), // manual | auto
  expiresAt: ts("expires_at"),
  createdAt: createdAt(),
}, (tb) => [index("shield_ip_server_idx").on(tb.serverId)]);
export const shieldEvents = pgTable("shield_events", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  serverId: text("server_id").references(() => servers.id, { onDelete: "cascade" }),
  gatewayId: text("gateway_id"),
  /** blocked · banned · flood · attack_start · attack_end · scan · failover · rate_limited */
  kind: text("kind").notNull(),
  ip: text("ip"),
  count: integer("count").notNull().default(1),
  detail: jsonb("detail"),
  createdAt: createdAt(),
}, (tb) => [index("shield_ev_server_idx").on(tb.serverId, tb.createdAt), index("shield_ev_time_idx").on(tb.createdAt)]);

/** 내 PC 서버 열기 (터널): 사용자 PC 의 서버를 우리 중계 서버 주소로 연다 */
export const tunnels = pgTable("tunnels", {
  id: id(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  /** java (마인크래프트 자바, TCP) · bedrock (UDP) · tcp (그 밖) */
  kind: text("kind").notNull(),
  localPort: integer("local_port").notNull(),
  publicPort: integer("public_port").notNull().unique(),
  tokenHash: text("token_hash").notNull().unique(),
  subdomain: text("subdomain").unique(),
  cfRecordIds: jsonb("cf_record_ids").$type<string[]>(),
  lastSeenAt: ts("last_seen_at"),
  bytesTotal: bigint("bytes_total", { mode: "number" }).notNull().default(0),
  /** 프로: 막은 IP */
  blockedIps: jsonb("blocked_ips").$type<string[]>().notNull().default([]),
  createdAt: createdAt(),
}, (tb) => [index("tunnels_user_idx").on(tb.userId)]);

/** 프로: 누가 언제 들어왔는지 (7일 보관) */
export const tunnelJoins = pgTable("tunnel_joins", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  tunnelId: text("tunnel_id").notNull().references(() => tunnels.id, { onDelete: "cascade" }),
  ip: text("ip").notNull(),
  blocked: boolean("blocked").notNull().default(false),
  createdAt: createdAt(),
}, (tb) => [index("tunnel_joins_idx").on(tb.tunnelId, tb.createdAt)]);

/** 이용 후기: 실제 이용자만 쓸 수 있고, 관리자가 숨길 수 있다 */
export const reviews = pgTable("reviews", {
  id: id(),
  userId: text("user_id").notNull().unique().references(() => users.id, { onDelete: "cascade" }),
  rating: integer("rating").notNull(),
  body: text("body").notNull(),
  /** 무엇을 쓰는지 (마인크래프트 · 봇 · Link 등) */
  label: text("label"),
  hidden: boolean("hidden").notNull().default(false),
  /** 관리자가 확인해야 공개된다 (고치면 다시 확인) */
  approved: boolean("approved").notNull().default(false),
  /** 고객 사례로 홈 · 후기 페이지 위쪽에 크게 */
  featured: boolean("featured").notNull().default(false),
  /** 고객 사례용 긴 이야기 (어떻게 쓰고 있는지) */
  story: text("story"),
  createdAt: createdAt(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** 친구 초대: 초대받은 회원이 휴대폰 인증 후 첫 서버를 만들면 둘 다 할인 쿠폰 */
export const referrals = pgTable("referrals", {
  id: id(),
  inviterId: text("inviter_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  inviteeId: text("invitee_id").notNull().unique().references(() => users.id, { onDelete: "cascade" }),
  /** JOINED 가입만 함 → REWARDED 쿠폰 지급 → CAPPED 이번 달 한도라 지급 안 함 */
  status: text("status").notNull().default("JOINED"),
  inviterCoupon: text("inviter_coupon"),
  inviteeCoupon: text("invitee_coupon"),
  rewardedAt: ts("rewarded_at"),
  createdAt: createdAt(),
}, (tb) => [index("referrals_inviter_idx").on(tb.inviterId)]);

/** 이벤트 보상 (후기 · 서버 자랑 · 디스코드 참여): 사람마다 종류별로 한 번만 */
export const eventRewards = pgTable("event_rewards", {
  id: id(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  /** review | showcase | discord */
  kind: text("kind").notNull(),
  couponCode: text("coupon_code"),
  createdAt: createdAt(),
}, (tb) => [uniqueIndex("event_rewards_user_kind").on(tb.userId, tb.kind)]);

/** 패스키 (지문 · 얼굴 · 기기 잠금으로 로그인) */
export const passkeys = pgTable("passkeys", {
  id: id(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  /** base64url */
  credentialId: text("credential_id").notNull(),
  /** base64url 공개키 */
  publicKey: text("public_key").notNull(),
  counter: integer("counter").notNull().default(0),
  transports: jsonb("transports").$type<string[]>(),
  name: text("name").notNull(),
  lastUsedAt: ts("last_used_at"),
  createdAt: createdAt(),
}, (tb) => [uniqueIndex("passkeys_credential").on(tb.credentialId), index("passkeys_user").on(tb.userId)]);

// ───────────── 워크스페이스 (팀 · 기업) ─────────────
export type WorkspaceRole = "OWNER" | "ADMIN" | "MEMBER" | "BILLING" | "VIEWER";
export const workspaces = pgTable("workspaces", {
  id: id(),
  name: text("name").notNull(),
  slug: text("slug").notNull(),
  ownerId: text("owner_id").notNull().references(() => users.id),
  /** TEAM | ENTERPRISE */
  plan: text("plan").notNull().default("TEAM"),
  /** 가입하면 하나씩 생기는 개인용. 혼자만 쓰고, 이 안의 서버와 도메인은 workspace_id 가 비어 있다 */
  personal: boolean("personal").notNull().default(false),
  /** 켜면 이 회사 이메일 도메인 사람은 SSO 로만 로그인 */
  ssoEnforced: boolean("sso_enforced").notNull().default(false),
  /** 비어 있으면 제한 없음. 있으면 이 IP(대역)에서만 워크스페이스 서버를 관리 */
  ipAllowlist: text("ip_allowlist").array().notNull().default([]),
  /** 멤버 모두 2단계 인증(또는 패스키 · 인증서)을 써야 관리 가능 */
  require2fa: boolean("require_2fa").notNull().default(false),
  /** 기업: 로그인 뒤 이 시간이 지나면 다시 로그인 (비면 제한 없음) */
  sessionMaxHours: integer("session_max_hours"),
  /** 기업: 이만큼 쓰지 않으면 로그아웃 (비면 제한 없음) */
  sessionIdleMinutes: integer("session_idle_minutes"),
  /** 기업 무료 체험이 끝나는 때. 지나면 TEAM 으로 돌아간다 */
  trialEndsAt: ts("trial_ends_at"),
  /** 체험은 워크스페이스마다 한 번 */
  trialUsedAt: ts("trial_used_at"),
  /** 기업: 중요한 변경을 소유자 · 관리자에게 메일로 */
  securityAlerts: boolean("security_alerts").notNull().default(true),
  createdAt: createdAt(),
}, (tb) => [uniqueIndex("workspaces_slug").on(tb.slug)]);

export const workspaceMembers = pgTable("workspace_members", {
  id: id(),
  workspaceId: text("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  role: text("role").$type<WorkspaceRole>().notNull().default("MEMBER"),
  createdAt: createdAt(),
}, (tb) => [uniqueIndex("workspace_members_unique").on(tb.workspaceId, tb.userId), index("workspace_members_user").on(tb.userId)]);

export const workspaceInvites = pgTable("workspace_invites", {
  id: id(),
  workspaceId: text("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
  email: text("email").notNull(),
  role: text("role").$type<WorkspaceRole>().notNull().default("MEMBER"),
  tokenHash: text("token_hash").notNull(),
  invitedBy: text("invited_by"),
  expiresAt: ts("expires_at").notNull(),
  acceptedAt: ts("accepted_at"),
  createdAt: createdAt(),
}, (tb) => [uniqueIndex("workspace_invites_token").on(tb.tokenHash)]);

export const workspaceAudit = pgTable("workspace_audit", {
  id: id(),
  workspaceId: text("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
  actorId: text("actor_id"),
  action: text("action").notNull(),
  target: text("target"),
  meta: jsonb("meta").$type<Record<string, unknown>>(),
  ip: text("ip"),
  createdAt: createdAt(),
}, (tb) => [index("workspace_audit_ws").on(tb.workspaceId, tb.createdAt)]);

/** 회사 SSO (OpenID Connect: Google Workspace · Microsoft Entra ID · Okta 등) */
export const workspaceSso = pgTable("workspace_sso", {
  workspaceId: text("workspace_id").primaryKey().references(() => workspaces.id, { onDelete: "cascade" }),
  /** oidc | saml */
  protocol: text("protocol").$type<"oidc" | "saml">().notNull().default("oidc"),
  /** OIDC: Issuer 주소. SAML: IdP Entity ID */
  issuer: text("issuer").notNull(),
  clientId: text("client_id"),
  /** 암호화해서 저장 */
  clientSecret: text("client_secret"),
  /** SAML: IdP 로그인 주소 (HTTP-Redirect) */
  samlEntryPoint: text("saml_entry_point"),
  /** SAML: IdP 서명 인증서 (PEM 본문) */
  samlCert: text("saml_cert"),
  /** 처음 들어온 직원의 역할 */
  defaultRole: text("default_role").$type<WorkspaceRole>().notNull().default("MEMBER"),
  /** 회사 그룹 이름 → 역할. 로그인할 때마다 맞춘다 */
  groupRoles: jsonb("group_roles").$type<Record<string, WorkspaceRole>>().notNull().default({}),
  /** 회사 이메일 도메인 (예: company.co.kr). DNS TXT 로 소유 확인 */
  emailDomain: text("email_domain").notNull(),
  verifyToken: text("verify_token").notNull(),
  domainVerifiedAt: ts("domain_verified_at"),
  enabled: boolean("enabled").notNull().default(false),
  /** 회사 도메인 이메일을 확인한 사람은 로그인하면 자동으로 멤버가 된다 */
  autoJoin: boolean("auto_join").notNull().default(false),
  createdAt: createdAt(),
}, (tb) => [uniqueIndex("workspace_sso_domain").on(tb.emailDomain)]);

/** SCIM 2.0: 회사 계정 시스템(Okta · Entra ID 등)이 멤버를 자동으로 넣고 빼는 토큰 */
export const workspaceScim = pgTable("workspace_scim", {
  workspaceId: text("workspace_id").primaryKey().references(() => workspaces.id, { onDelete: "cascade" }),
  tokenHash: text("token_hash").notNull(),
  lastUsedAt: ts("last_used_at"),
  createdAt: createdAt(),
}, (tb) => [uniqueIndex("workspace_scim_token").on(tb.tokenHash)]);

/** SCIM 으로 들어온 사람. 꺼지면(active=false) 멤버에서 빠지고 이 줄은 남는다 */
export const workspaceScimUsers = pgTable("workspace_scim_users", {
  id: id(),
  workspaceId: text("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  externalId: text("external_id"),
  active: boolean("active").notNull().default(true),
  updatedAt: ts("updated_at").notNull().defaultNow(),
  createdAt: createdAt(),
}, (tb) => [uniqueIndex("workspace_scim_users_ws_user").on(tb.workspaceId, tb.userId)]);

/** 인증서 로그인: 브라우저에 설치한 클라이언트 인증서(지문 SHA-256) */
export const userCerts = pgTable("user_certs", {
  id: id(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  fingerprint: text("fingerprint").notNull(),
  name: text("name").notNull(),
  lastUsedAt: ts("last_used_at"),
  createdAt: createdAt(),
}, (tb) => [uniqueIndex("user_certs_fp").on(tb.fingerprint)]);

// ───────────── 도메인 (DNS 는 Cloudflare) ─────────────
export const dnsZones = pgTable("dns_zones", {
  id: id(),
  ownerId: text("owner_id").notNull().references(() => users.id),
  workspaceId: text("workspace_id"),
  name: text("name").notNull(),
  cfZoneId: text("cf_zone_id"),
  /** PENDING(네임서버 바꾸기 전) | ACTIVE | REGISTERING(구매 처리 중) | FAILED */
  status: text("status").notNull().default("PENDING"),
  nameServers: text("name_servers").array().notNull().default([]),
  purchased: boolean("purchased").notNull().default(false),
  /** 주인인지 확인한 때. 산 도메인은 없어도 된다 */
  verifiedAt: ts("verified_at"),
  expiresAt: ts("expires_at"),
  autoRenew: boolean("auto_renew").notNull().default(false),
  /** 방화벽 · 속도 제한 · 리디렉션 · 상태 확인 설정 (이걸로 Cloudflare 규칙을 만든다) */
  extras: jsonb("extras").$type<ZoneExtras>().notNull().default({}),
  createdAt: createdAt(),
}, (tb) => [uniqueIndex("dns_zones_name").on(tb.name)]);
export type ZoneExtras = {
  firewall?: { blockIps?: string[]; allowIps?: string[]; blockCountries?: string[]; challengeCountries?: string[]; blockPaths?: string[] };
  rateLimit?: { on: boolean; path: string; requests: number; action: "block" | "managed_challenge"; /** 로봇에게만 */ bots?: boolean };
  /** 막은 로봇 (crawlers.ts 의 id) */
  crawlers?: string[];
  redirects?: { from: string; to: string; code: 301 | 302 }[];
  monitor?: { on: boolean; path?: string; lastOk?: boolean; lastAt?: string; lastMs?: number; lastStatus?: number; downSince?: string };
  /** 캐시(ttl 0 은 캐시하지 않기) · 응답 헤더 · 주소 바꾸기 */
  rules?: { cache?: { path: string; ttl: number }[]; headers?: { name: string; value: string }[]; secure?: boolean; rewrites?: { from: string; to: string }[]; /** 검색에 나오지 않게 할 경로 */ noindex?: string[]; /** 이름마다 이을 서버 포트 */ ports?: { host: string; port: number }[] };
  /** 예비 서버. active 면 지금 예비 서버로 가고 있다. count 는 바꿔야 할 결과가 이어진 횟수 */
  failover?: { primary: string; backup: string; active: boolean; count: number };
  /** 이상하면 메일로 알리기. seen 은 이미 알고 있는 비슷한 도메인 */
  watch?: { seen: string[]; at?: string; lookAt?: string };
  /** 등록 업체의 도메인 번호 */
  registrarId?: number;
  /** 이 도메인을 산 주문 */
  orderId?: string;
  /** 관리 잠금: 켜져 있으면 설정을 바꿀 수 없다 */
  protect?: boolean;
  /** 이전 잠금 (없으면 켜진 것으로 본다) */
  transferLock?: boolean;
  whoisPrivacy?: boolean;
  /** 다른 곳의 네임서버를 쓸 때 */
  customNs?: string[];
  dnssec?: "on";
  /** DS 를 지운 때. 이틀 뒤 서명도 끈다 */
  dnssecOffAt?: string;
};

/** 내 도메인으로 메일 보내기 (DKIM 서명) */
export const mailDomains = pgTable("mail_domains", {
  zoneId: text("zone_id").primaryKey().references(() => dnsZones.id, { onDelete: "cascade" }),
  dkimSelector: text("dkim_selector").notNull(),
  /** 암호화해서 저장 */
  dkimPrivate: text("dkim_private").notNull(),
  dkimPublic: text("dkim_public").notNull(),
  sendEnabled: boolean("send_enabled").notNull().default(false),
  createdAt: createdAt(),
});

export const mailBoxes = pgTable("mail_boxes", {
  id: id(), zoneId: text("zone_id").notNull().references(() => dnsZones.id, { onDelete: "cascade" }),
  /** "*" 은 나머지 주소 모두 */
  local: text("local").notNull(), name: text("name").notNull(), signature: text("signature").notNull().default(""), autoReply: text("auto_reply"), ruleId: text("rule_id"), createdAt: createdAt(),
}, (tb) => [uniqueIndex("mail_boxes_addr").on(tb.zoneId, tb.local)]);
export const mailMessages = pgTable("mail_messages", {
  id: id(), boxId: text("box_id").notNull().references(() => mailBoxes.id, { onDelete: "cascade" }), folder: text("folder").$type<"inbox" | "sent" | "spam" | "trash">().notNull().default("inbox"),
  fromAddr: text("from_addr").notNull(), fromName: text("from_name"), toAddr: text("to_addr").notNull(), cc: text("cc"), replyTo: text("reply_to"), subject: text("subject").notNull(), text: text("text").notNull(), html: text("html"), messageId: text("message_id"), refs: text("refs"),
  files: jsonb("files").$type<{ id: string; name: string; type: string; size: number; cid?: string }[]>().notNull().default([]), size: integer("size").notNull().default(0), read: boolean("read").notNull().default(false), star: boolean("star").notNull().default(false), trashedAt: ts("trashed_at"), createdAt: createdAt(),
}, (tb) => [index("mail_messages_list").on(tb.boxId, tb.folder, tb.createdAt)]);

export const mailSends = pgTable("mail_sends", {
  id: id(),
  zoneId: text("zone_id").notNull().references(() => dnsZones.id, { onDelete: "cascade" }),
  userId: text("user_id"),
  fromAddr: text("from_addr").notNull(),
  toAddr: text("to_addr").notNull(),
  subject: text("subject").notNull(),
  createdAt: createdAt(),
}, (tb) => [index("mail_sends_zone").on(tb.zoneId, tb.createdAt)]);

// ───────────── 070 전화로 서버 관리 ─────────────
/** 문자 관리용 휴대폰 번호. 번호마다 070 으로 인증 문자를 보내 등록하고, 번호마다 할 수 있는 일과 서버를 따로 정한다 */
export type PhonePerms = { view: boolean; power: boolean; console: boolean; backup: boolean };
export const phoneLines = pgTable("phone_lines", {
  id: id(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  /** 보내는 번호 해시. 인증 전에는 null. 같은 번호는 한 계정에만 */
  phoneHash: text("phone_hash"),
  phoneLast4: text("phone_last4"),
  /** sms | telegram. 텔레그램은 chat_id 로 사람을 알아본다 */
  channel: text("channel").$type<"sms" | "telegram">().notNull().default("sms"),
  chatId: text("chat_id"),
  label: text("label").notNull(),
  /** 인증 문자에 넣을 코드 해시 (등록 중일 때만) */
  verifyHash: text("verify_hash"),
  verifyUntil: ts("verify_until"),
  verifiedAt: ts("verified_at"),
  enabled: boolean("enabled").notNull().default(true),
  perms: jsonb("perms").$type<PhonePerms>().notNull(),
  /** null 이면 내가 다룰 수 있는 모든 서버 */
  serverIds: jsonb("server_ids").$type<string[] | null>(),
  /** 바꾸는 명령은 "예" 로 한 번 더 답해야 실행 */
  confirm: boolean("confirm").notNull().default(true),
  /** 서버 이름을 빼고 보냈을 때 쓸 서버 */
  defaultServerId: text("default_server_id"),
  /** 확인을 기다리는 명령 하나 */
  pending: jsonb("pending").$type<{ codeHash?: string; until: number; action: string; serverId: string; arg?: string; tries: number } | null>(),
  lastUsedAt: ts("last_used_at"),
  createdAt: createdAt(),
}, (tb) => [uniqueIndex("phone_lines_phone").on(tb.phoneHash), index("phone_lines_user").on(tb.userId)]);

export const phoneCalls = pgTable("phone_calls", {
  id: id(),
  userId: text("user_id"),
  callId: text("call_id"),
  action: text("action").notNull(),
  serverId: text("server_id"),
  result: text("result").notNull(),
  lineId: text("line_id"),
  /** 보낸 명령 (숫자는 가린 것) */
  detail: text("detail"),
  createdAt: createdAt(),
}, (tb) => [index("phone_calls_user").on(tb.userId, tb.createdAt)]);

// ───────────── 로그인 수단 ─────────────
/** 2단계 인증 앱을 잃어버렸을 때 쓰는 한 번짜리 코드 */
export const userBackupCodes = pgTable("user_backup_codes", {
  id: id(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  codeHash: text("code_hash").notNull(),
  usedAt: ts("used_at"),
  createdAt: createdAt(),
}, (tb) => [index("backup_codes_user").on(tb.userId)]);

export const emailChanges = pgTable("email_changes", {
  tokenHash: text("token_hash").primaryKey(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  newEmail: text("new_email").notNull(),
  expiresAt: ts("expires_at").notNull(),
  createdAt: createdAt(),
});

/** QR 로그인: PC 가 만들고, 로그인한 휴대폰이 허락한다 */
export const qrLogins = pgTable("qr_logins", {
  id: id(),
  pollHash: text("poll_hash").notNull(),
  /** 두 화면이 같은지 사람이 확인하는 두 자리 숫자 */
  number: text("number").notNull(),
  ip: text("ip"),
  userAgent: text("user_agent"),
  /** PENDING | APPROVED | DENIED | USED */
  status: text("status").notNull().default("PENDING"),
  userId: text("user_id").references(() => users.id, { onDelete: "cascade" }),
  expiresAt: ts("expires_at").notNull(),
  createdAt: createdAt(),
});

// ───────────── 기업 ─────────────
export const businessInquiries = pgTable("business_inquiries", {
  id: id(),
  userId: text("user_id").references(() => users.id, { onDelete: "set null" }),
  company: text("company").notNull(),
  name: text("name").notNull(),
  email: text("email").notNull(),
  phone: text("phone"),
  message: text("message").notNull(),
  handledAt: ts("handled_at"),
  createdAt: createdAt(),
});

/** 감사 기록을 회사 시스템으로 바로 보내는 웹훅 */
export const workspaceWebhooks = pgTable("workspace_webhooks", {
  id: id(),
  workspaceId: text("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
  url: text("url").notNull(),
  secret: text("secret").notNull(),
  lastStatus: integer("last_status"),
  lastAt: ts("last_at"),
  createdAt: createdAt(),
});

/** 감사 기록 웹훅 보내기. 실패하면 늘어나는 간격으로 다시 보낸다 */
export const workspaceHookDeliveries = pgTable("workspace_hook_deliveries", {
  id: id(),
  hookId: text("hook_id").notNull().references(() => workspaceWebhooks.id, { onDelete: "cascade" }),
  eventId: text("event_id").notNull(),
  body: text("body").notNull(),
  attempts: integer("attempts").notNull().default(0),
  nextAt: ts("next_at").notNull().defaultNow(),
  lastStatus: integer("last_status"),
  deliveredAt: ts("delivered_at"),
  failedAt: ts("failed_at"),
  createdAt: createdAt(),
}, (tb) => [index("hook_deliveries_hook").on(tb.hookId, tb.createdAt)]);

// ───────────── Audest Identity (OpenID Connect 제공자) ─────────────
export type IdentityAccess = "MEMBERS" | "ASSIGNED" | "ANYONE";
export const identityApps = pgTable("identity_apps", {
  id: id(),
  workspaceId: text("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  logoUrl: text("logo_url"),
  brandColor: text("brand_color"),
  clientId: text("client_id").notNull(),
  /** 없으면 공개 앱 (브라우저 · 모바일): PKCE 필수 */
  secretHash: text("secret_hash"),
  redirectUris: text("redirect_uris").array().notNull().default([]),
  logoutUris: text("logout_uris").array().notNull().default([]),
  backchannelUri: text("backchannel_uri"),
  scopes: text("scopes").array().notNull().default(["openid", "profile", "email"]),
  accessMode: text("access_mode").$type<IdentityAccess>().notNull().default("MEMBERS"),
  accessTtl: integer("access_ttl").notNull().default(3600),
  refreshTtl: integer("refresh_ttl").notNull().default(2592000),
  /** 시험용: 개발자 PC 의 http 돌아갈 주소를 쓸 수 있다 */
  sandbox: boolean("sandbox").notNull().default(true),
  enabled: boolean("enabled").notNull().default(true),
  createdAt: createdAt(),
}, (tb) => [uniqueIndex("identity_apps_client").on(tb.clientId), index("identity_apps_ws").on(tb.workspaceId)]);

export const identityAppUsers = pgTable("identity_app_users", {
  id: id(),
  appId: text("app_id").notNull().references(() => identityApps.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  role: text("role").notNull().default("user"),
  blocked: boolean("blocked").notNull().default(false),
  createdAt: createdAt(),
}, (tb) => [uniqueIndex("identity_app_users_unique").on(tb.appId, tb.userId)]);

export const identityConsents = pgTable("identity_consents", {
  id: id(),
  appId: text("app_id").notNull().references(() => identityApps.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  scopes: text("scopes").array().notNull(),
  createdAt: createdAt(),
}, (tb) => [uniqueIndex("identity_consents_unique").on(tb.appId, tb.userId)]);

/** 앱에 로그인한 것 하나. Audest 로그인(session)이 끝나면 함께 끝난다 (offline_access 만 예외) */
export const identityGrants = pgTable("identity_grants", {
  id: id(),
  appId: text("app_id").notNull().references(() => identityApps.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  sessionId: text("session_id").notNull(),
  scopes: text("scopes").array().notNull(),
  authTime: ts("auth_time").notNull(),
  revokedAt: ts("revoked_at"),
  lastUsedAt: ts("last_used_at"),
  createdAt: createdAt(),
}, (tb) => [index("identity_grants_session").on(tb.sessionId), index("identity_grants_user").on(tb.userId, tb.appId)]);

/** 코드 · 액세스 · 리프레시 토큰 (해시만 저장) */
export const identityTokens = pgTable("identity_tokens", {
  tokenHash: text("token_hash").primaryKey(),
  grantId: text("grant_id").notNull().references(() => identityGrants.id, { onDelete: "cascade" }),
  /** code | access | refresh */
  kind: text("kind").notNull(),
  redirectUri: text("redirect_uri"),
  nonce: text("nonce"),
  codeChallenge: text("code_challenge"),
  usedAt: ts("used_at"),
  expiresAt: ts("expires_at").notNull(),
  createdAt: createdAt(),
}, (tb) => [index("identity_tokens_grant").on(tb.grantId), index("identity_tokens_exp").on(tb.expiresAt)]);

export const identityKeys = pgTable("identity_keys", {
  kid: text("kid").primaryKey(),
  /** 암호화해서 저장 */
  privateKey: text("private_key").notNull(),
  publicJwk: jsonb("public_jwk").$type<Record<string, unknown>>().notNull(),
  createdAt: createdAt(),
});

export const identityEvents = pgTable("identity_events", {
  id: id(),
  appId: text("app_id").notNull().references(() => identityApps.id, { onDelete: "cascade" }),
  userId: text("user_id"),
  /** login | token | refresh | userinfo | logout | denied */
  type: text("type").notNull(),
  detail: text("detail"),
  ip: text("ip"),
  createdAt: createdAt(),
}, (tb) => [index("identity_events_app").on(tb.appId, tb.createdAt)]);

// ───────────── Audest Storage (S3 호환) ─────────────
const fileMeta = { type: text("type").notNull(), meta: jsonb("meta").$type<Record<string, string>>().notNull().default({}), headers: jsonb("headers").$type<Record<string, string>>().notNull().default({}) };
export const storageKeys = pgTable("storage_keys", {
  id: id(), userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }), name: text("name").notNull(), accessKey: text("access_key").notNull(),
  /** 서명을 확인하려면 원래 값이 있어야 해서 암호화해 둔다 */
  secret: text("secret").notNull(), readOnly: boolean("read_only").notNull().default(false), buckets: text("buckets").array().notNull().default([]), lastUsedAt: ts("last_used_at"), createdAt: createdAt(),
  /** 비어 있으면 만든 사람의 개인 워크스페이스 */
  workspaceId: text("workspace_id").references(() => workspaces.id, { onDelete: "cascade" }),
}, (tb) => [uniqueIndex("storage_keys_access").on(tb.accessKey), index("storage_keys_user").on(tb.userId), index("storage_keys_ws").on(tb.workspaceId)]);
export const storageBuckets = pgTable("storage_buckets", {
  id: id(), userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }), name: text("name").notNull(), public: boolean("public").notNull().default(false),
  cors: jsonb("cors").$type<{ origins: string[]; methods: string[] }[]>().notNull().default([]), expireDays: integer("expire_days"), createdAt: createdAt(),
  /** 비어 있으면 만든 사람의 개인 워크스페이스. 있으면 그 워크스페이스 멤버가 함께 쓰고, 요금은 워크스페이스 주인의 포인트로 낸다 */
  workspaceId: text("workspace_id").references(() => workspaces.id, { onDelete: "cascade" }),
}, (tb) => [uniqueIndex("storage_buckets_name").on(tb.name), index("storage_buckets_user").on(tb.userId), index("storage_buckets_ws").on(tb.workspaceId)]);
/** 이름 순서는 S3 처럼 바이트 순서 (마이그레이션에서 COLLATE "C" 로 색인을 만든다) */
export const storageObjects = pgTable("storage_objects", { id: id(), bucketId: text("bucket_id").notNull().references(() => storageBuckets.id, { onDelete: "cascade" }), key: text("key").notNull(), size: bigint("size", { mode: "number" }).notNull(), etag: text("etag").notNull(), ...fileMeta, createdAt: createdAt() });
export const storageUploads = pgTable("storage_uploads", { id: id(), bucketId: text("bucket_id").notNull().references(() => storageBuckets.id, { onDelete: "cascade" }), key: text("key").notNull(), ...fileMeta, createdAt: createdAt() }, (tb) => [index("storage_uploads_bucket").on(tb.bucketId)]);
export const storageParts = pgTable("storage_parts", { id: id(), uploadId: text("upload_id").notNull().references(() => storageUploads.id, { onDelete: "cascade" }), n: integer("n").notNull(), size: bigint("size", { mode: "number" }).notNull(), etag: text("etag").notNull(), createdAt: createdAt() }, (tb) => [uniqueIndex("storage_parts_n").on(tb.uploadId, tb.n)]);
/** 저장 요금: 쌓인 값(owed)과 마지막으로 잰 때. 무료 용량을 한 번이라도 넘긴 사람만 있다 */
/** 저장 요금 장부. scope 는 워크스페이스 ID (개인용은 사용자 ID) */
export const storageAccounts = pgTable("storage_accounts", { scope: text("scope").primaryKey(), owed: doublePrecision("owed").notNull().default(0), measuredAt: ts("measured_at").notNull().defaultNow(), paidAt: ts("paid_at").notNull().defaultNow(), unpaidSince: ts("unpaid_since") });
/** 저장소의 파일을 손님 도메인으로 여는 사이트 */
export const bucketSites = pgTable("bucket_sites", { id: id(), /** 무료 주소로 연 사이트는 비어 있다 */ zoneId: text("zone_id").references(() => dnsZones.id, { onDelete: "cascade" }), /** 무료 웹호스팅 (FREE_SITE_BASE 아래 주소) */ free: boolean("free").notNull().default(false), bucketId: text("bucket_id").notNull().references(() => storageBuckets.id, { onDelete: "cascade" }), hostname: text("hostname").notNull(), /** 이 폴더만 연다 ("" 또는 "site/") */ prefix: text("prefix").notNull().default(""), spa: boolean("spa").notNull().default(false), recordId: text("record_id"), createdAt: createdAt() }, (tb) => [uniqueIndex("bucket_sites_host").on(tb.hostname), index("bucket_sites_bucket").on(tb.bucketId)]);
/** 소유 확인을 기다리는 도메인. token 은 사람마다 다르고 확인하면 지워진다 */
export const domainClaims = pgTable("domain_claims", { id: id(), userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }), workspaceId: text("workspace_id").references(() => workspaces.id, { onDelete: "cascade" }), name: text("name").notNull(), token: text("token").notNull(), emailHash: text("email_hash"), emailTo: text("email_to"), emailExpiresAt: ts("email_expires_at"), expiresAt: ts("expires_at").notNull(), createdAt: createdAt() }, (tb) => [uniqueIndex("domain_claims_user_name").on(tb.userId, tb.name)]);
/** DNS 백업. 바꾸기 전과 하루에 한 번 남기고, 도메인마다 최근 30개만 둔다 */
export const dnsSnapshots = pgTable("dns_snapshots", { id: id(), zoneId: text("zone_id").notNull().references(() => dnsZones.id, { onDelete: "cascade" }), hash: text("hash").notNull(), records: json("records").$type<SnapRecord[]>().notNull(), createdAt: createdAt() }, (tb) => [index("dns_snapshots_zone").on(tb.zoneId, tb.createdAt)]);
export type SnapRecord = { type: string; name: string; content: string; ttl: number; proxied?: boolean; priority?: number; data?: Record<string, unknown>; comment?: string };

// ───────────────────────── IPv6 ─────────────────────────
/** 받은 IPv6 대역과 나눈 대역. purpose: block(통째로 받은 대역) · servers(서버 주소) · docker(컨테이너 망) · tunnels(어디서나 연결) */
export const ip6Prefixes = pgTable("ip6_prefixes", {
  id: id(),
  cidr: text("cidr").notNull().unique(),
  parentId: text("parent_id"),
  nodeId: text("node_id").references(() => nodes.id, { onDelete: "set null" }),
  purpose: text("purpose").notNull().default("block"),
  /** BGP 로 알린다 (통째 대역만. 엣지가 있으면 엣지가, 없으면 노드가) */
  announce: boolean("announce").notNull().default(false),
  /** 통째 대역을 인터넷에 알리는 엣지 (집 서버 → 엣지 → 인터넷) */
  edgeId: text("edge_id"),
  label: text("label"),
  createdAt: createdAt(),
}, (tb) => [index("ip6_prefixes_node").on(tb.nodeId)]);

/**
 * IPv6 엣지: BGP 를 받는 VPS. 통째 대역을 인터넷에 알리고, 집 서버(노드)들과 WireGuard 로 이어져
 * 노드에 맡긴 대역을 그 노드로 보낸다. 집 서버는 공인 IPv6 이 없어도 되고, 나가는 IPv6 도 엣지를 거친다.
 */
export const ip6Edges = pgTable("ip6_edges", {
  id: id(),
  name: text("name").notNull(),
  /** 에이전트 서명 키 */
  secret: text("secret").notNull(),
  /** 노드가 붙을 주소 (공인 IPv4 또는 IPv6) */
  host: text("host").notNull(),
  port: integer("port").notNull().default(51821),
  publicKey: text("public_key"),
  lastSeenAt: ts("last_seen_at"),
  createdAt: createdAt(),
});

export type Ip6Rule = { action: "allow" | "deny"; proto: "tcp" | "udp" | "any"; ports: string; from: string; note?: string };

/** 하나씩 나눠 준 IPv6 주소. 서버에 붙거나(serverId) 사용자 것(ownerId)이다 */
export const ip6Addresses = pgTable("ip6_addresses", {
  id: id(),
  prefixId: text("prefix_id").notNull().references(() => ip6Prefixes.id, { onDelete: "cascade" }),
  address: text("address").notNull().unique(),
  ownerId: text("owner_id").references(() => users.id, { onDelete: "cascade" }),
  serverId: text("server_id"),
  /** main(서버마다 하나, 나가는 주소) · extra(더 받은 주소) · api(API 로 받은 주소) */
  kind: text("kind").notNull().default("main"),
  label: text("label"),
  ptr: text("ptr"),
  ptrRecordId: text("ptr_record_id"),
  aaaaRecordId: text("aaaa_record_id"),
  rules: json("rules").$type<Ip6Rule[]>().notNull().default([]),
  /** 들어오는 연결을 서버 포트만 열어 둔다 */
  openServerPorts: boolean("open_server_ports").notNull().default(true),
  rxBytes: bigint("rx_bytes", { mode: "number" }).notNull().default(0),
  txBytes: bigint("tx_bytes", { mode: "number" }).notNull().default(0),
  conns: integer("conns").notNull().default(0),
  lastSeenAt: ts("last_seen_at"),
  createdAt: createdAt(),
}, (tb) => [index("ip6_addresses_server").on(tb.serverId), index("ip6_addresses_owner").on(tb.ownerId)]);

/** 시간마다 쌓는 주소별 트래픽 */
export const ip6Usage = pgTable("ip6_usage", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  addressId: text("address_id").notNull(),
  hour: ts("hour").notNull(),
  rx: bigint("rx", { mode: "number" }).notNull().default(0),
  tx: bigint("tx", { mode: "number" }).notNull().default(0),
  conns: integer("conns").notNull().default(0),
}, (tb) => [uniqueIndex("ip6_usage_addr_hour").on(tb.addressId, tb.hour)]);

/** 설정과 할당 백업. ownerId 가 없으면 전체(관리자) 백업 */
export const ip6Backups = pgTable("ip6_backups", {
  id: id(),
  ownerId: text("owner_id").references(() => users.id, { onDelete: "cascade" }),
  data: json("data").$type<Record<string, unknown>>().notNull(),
  createdAt: createdAt(),
}, (tb) => [index("ip6_backups_owner").on(tb.ownerId, tb.createdAt)]);

/** 동적 DNS: 집처럼 IP 가 바뀌는 곳의 주소를 토큰 하나로 맞춘다 (손님 도메인의 이름 하나) */
export const ddnsHosts = pgTable("ddns_hosts", {
  id: id(),
  zoneId: text("zone_id").notNull().references(() => dnsZones.id, { onDelete: "cascade" }),
  hostname: text("hostname").notNull().unique(),
  tokenHash: text("token_hash").notNull().unique(),
  recordA: text("record_a"),
  recordAaaa: text("record_aaaa"),
  lastIp4: text("last_ip4"),
  lastIp6: text("last_ip6"),
  lastAt: timestamp("last_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (tb) => [index("ddns_hosts_zone").on(tb.zoneId)]);

/** 관리자가 보내는 안내 (알림함 · 이메일 · 문자 · 디스코드 공지 · 사이트 배너). 사람마다 가는 것은 워커가 조금씩 나눠 보낸다 */
export type BroadcastAudience = { kind: "all" | "servers" | "paid" | "emails"; emails?: string[]; /** servers 일 때: 이 노드 · 이 종류의 서버가 있는 회원만 */ nodeId?: string; category?: string };
export type BroadcastBanner = { level: "info" | "warning" | "danger"; days: number };
/** 메일 모양: 위쪽 그림(없으면 null)과 버튼 */
export type BroadcastLook = { art?: string | null; button?: { label: string; url: string } | null };
export type BroadcastChannel = "inbox" | "email" | "sms" | "discord" | "banner";
export const broadcasts = pgTable("broadcasts", {
  id: id(), createdBy: text("created_by"), title: text("title").notNull(), body: text("body").notNull(),
  channels: text("channels").array().$type<BroadcastChannel[]>().notNull().default([]),
  audience: jsonb("audience").$type<BroadcastAudience>().notNull(),
  /** 광고 · 이벤트: 받기를 끈 사람에게는 안 보내고 제목 앞에 (광고) 를 붙인다 */
  ad: boolean("ad").notNull().default(false),
  /** SENDING | DONE | CANCELED */
  status: text("status").$type<"SENDING" | "DONE" | "CANCELED">().notNull().default("SENDING"),
  /** 마지막으로 보낸 회원 ID (이어 보내기) */
  cursor: text("cursor"), banner: jsonb("banner").$type<BroadcastBanner>(), look: jsonb("look").$type<BroadcastLook>(), total: integer("total").notNull().default(0), done: integer("done").notNull().default(0),
  /** 채널마다 보낸 수 · 건너뛴 수 · 실패 수 */
  counts: jsonb("counts").$type<Record<string, number>>().notNull().default({}),
  /** 이 시각까지는 한 곳(웹 또는 워커)만 보낸다. 두 곳이 같은 사람에게 두 번 보내지 않게 */
  leaseUntil: ts("lease_until"),
  /** 예약 발송: 이 시각이 지나야 보낸다 */
  sendAt: ts("send_at"),
  createdAt: createdAt(), finishedAt: ts("finished_at"),
}, (tb) => [index("broadcasts_status").on(tb.status)]);

/** 회사 주소(support@ 등)로 온 메일. 관리자 화면의 받은 메일함 */
export const adminMails = pgTable("admin_mails", {
  id: id(), folder: text("folder").$type<"inbox" | "archive" | "spam">().notNull().default("inbox"),
  fromAddr: text("from_addr").notNull(), fromName: text("from_name"), toAddr: text("to_addr").notNull(), subject: text("subject").notNull(),
  text: text("text").notNull().default(""), messageId: text("message_id"),
  /** 보낸 주소가 회원이면 그 회원 */
  userId: text("user_id"), read: boolean("read").notNull().default(false), repliedAt: ts("replied_at"), createdAt: createdAt(),
}, (tb) => [index("admin_mails_list").on(tb.folder, tb.createdAt), uniqueIndex("admin_mails_mid").on(tb.messageId)]);

/** 다른 곳(Storage Box)에 올린 우리 백업. 워커가 매일 한 번, 관리자가 누르면 바로 */
export type BackupStep = { name: string; ok: boolean; ms: number; bytes?: number; detail?: string };
export const backupRuns = pgTable("backup_runs", {
  id: id(), trigger: text("trigger").$type<"auto" | "manual">().notNull().default("auto"),
  status: text("status").$type<"QUEUED" | "RUNNING" | "OK" | "FAIL">().notNull().default("QUEUED"),
  steps: jsonb("steps").$type<BackupStep[]>().notNull().default([]), bytes: bigint("bytes", { mode: "number" }).notNull().default(0),
  error: text("error"), requestedBy: text("requested_by"), createdAt: createdAt(), startedAt: ts("started_at"), finishedAt: ts("finished_at"),
}, (tb) => [index("backup_runs_created").on(tb.createdAt)]);
