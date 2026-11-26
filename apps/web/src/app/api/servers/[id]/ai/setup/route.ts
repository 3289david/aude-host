import { z } from "zod";
import { aiChatTurn, SERVER_AI_TIER } from "@aude/core/ai";
import { route, requireServer, body, bad } from "@/lib/http";

export const maxDuration = 180;

/**
 * AI 자동 세팅: 목표(+ 미리 올린 파일)를 주면 AI 가 계획→설정 (위험 작업은 승인 대기)
 * files: 브라우저가 먼저 서버에 올린 파일 경로들 (예: plugins/EssentialsX.jar, aude-setup/config.yml)
 */
export const POST = route<{ id: string }>(async (req, { id }) => {
  const a = await requireServer(id, "ai");
  const { goal, files } = await body(req, z.object({ goal: z.string().max(2000).default(""), files: z.array(z.string().max(300)).max(100).default([]) }));
  if (goal.trim().length < 5 && files.length === 0) throw bad("하고 싶은 것을 적거나 파일을 올려 주세요.");
  const installed = files.filter((f) => /^\/?(plugins|mods)\//.test(f));
  const staged = files.filter((f) => !installed.includes(f));
  const message = [
    "새로 만든(또는 재설치한) 서버의 초기 설정을 해 주세요.",
    goal.trim() ? `목표: ${goal.trim()}` : "목표: 올린 파일에 맞게 서버를 설정해 주세요.",
    installed.length ? `사용자가 올려서 이미 설치 폴더에 넣은 플러그인/모드: ${installed.join(", ")}. 서버 버전·로더와 맞는지 확인하고, 필요한 의존 플러그인/모드가 있으면 설치하세요.` : "",
    staged.length ? `사용자가 올린 설정/기타 파일 (aude-setup 폴더): ${staged.join(", ")}. 내용을 읽고 알맞은 위치(설정 파일, 데이터팩이면 world/datapacks 등)로 적용하세요.` : "",
    "먼저 plan_task 로 계획을 보여준 뒤, 서버 상태와 파일을 확인하고 필요한 설정 파일 수정/플러그인 설치를 진행하세요. 끝나면 complete_task 로 요약하세요.",
  ].filter(Boolean).join("\n");
  return aiChatTurn({ serverId: id, userId: a.user.id, role: a.role, tier: SERVER_AI_TIER, message });
});
