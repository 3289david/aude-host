import { z } from "zod";
import { pteroClient } from "@aude/core/pterodactyl";
import { logActivity } from "@aude/core/activity";
import { route, requireServer, body, bad } from "@/lib/http";

const cronPart = z.string().regex(/^[\d*/,\-]{1,40}$/);

export const GET = route<{ id: string }>(async (_req, { id }) => {
  const a = await requireServer(id, "schedules");
  if (a.server.backend !== "PTERODACTYL") throw bad("예약 작업은 게임/봇/앱 서버에서 지원합니다. VPS 는 crontab 을 사용하세요.");
  const list = await pteroClient.listSchedules(a.server.pteroIdentifier!);
  return list.map((s) => ({ ...s, tasks: s.relationships?.tasks?.data.map((d) => d.attributes) ?? [] }));
});

export const POST = route<{ id: string }>(async (req, { id }) => {
  const a = await requireServer(id, "schedules");
  if (a.server.backend !== "PTERODACTYL") throw bad("지원하지 않는 서버입니다.");
  const b = await body(req, z.object({ name: z.string().min(1).max(100), minute: cronPart, hour: cronPart, day_of_month: cronPart, month: cronPart, day_of_week: cronPart, is_active: z.boolean().default(true), only_when_online: z.boolean().default(false),
    tasks: z.array(z.object({ action: z.enum(["command", "power", "backup"]), payload: z.string().max(1000), time_offset: z.number().int().min(0).max(900) })).max(5).default([]) }));
  const { tasks, ...sch } = b;
  const s = await pteroClient.createSchedule(a.server.pteroIdentifier!, sch);
  // 만들면서 할 일까지 한 번에 넣는다
  for (const tk of tasks) await pteroClient.createTask(a.server.pteroIdentifier!, s.id, { ...tk, continue_on_failure: true });
  await logActivity({ serverId: id, userId: a.user.id, action: "schedule.create", meta: { name: b.name } });
  return s;
});
