export type Perms = Record<"console.read" | "console.write" | "power" | "files.read" | "files.write" | "backups" | "schedules" | "startup" | "network" | "players" | "plugins" | "members" | "settings" | "deploy" | "danger" | "billing" | "ai", boolean>;
export type ServerInfo = {
  id: string; name: string; status: string; category: string; backend: "PTERODACTYL" | "LXC"; role: string; isStaff: boolean;
  poolId: string | null;
  expiresAt: string; createdAt: string; deleteAt: string | null; retentionDays: number;
  limits: { memoryMb: number; diskMb: number; cpuPercent: number; backups: number; allocations: number };
  plan: { id: string; name: string; isFree: boolean; priceKrw: number };
  extra: { memoryMb: number; diskMb: number; cpuPercent: number; expiresAt: string | null };
  egg: { id: string; name: string; variant: string | null; allowCustomImage: boolean } | null;
  node: { name: string; location: string; publicIp: string | null } | null;
  line: string; maintenance: boolean; /** AI 를 지금 쓸 수 있는지 */ aiReady: boolean; maintenanceMsg: string | null; statusSlug: string | null; statusUrl: string | null; statusPublic: boolean; discordInvite: string | null;
  staticMode: boolean; autoRestartCrash: boolean; crashExplain: boolean; aiAuto: boolean;
  healthcheck: { type: string | null; target: string | null; autoRestart: boolean; lastOk: boolean | null; lastAt: string | null };
  mcLoader: string | null; bedrock: string | null; needsEula: boolean; botMode: string | null; lxcIp: string | null; sshUser: string | null;
  permissions: Perms;
};
export type TabProps = { s: ServerInfo; reload: () => Promise<void> };
