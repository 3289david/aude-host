// 대표번호 실시간 통화 서버 (WebSocket). 소리가 끊기지 않게 다른 작업과 따로 돌린다
import { startVoiceServer } from "@aude/core/voiceStream";

if (!process.env.PHONE_WEBHOOK_KEY) { console.error("[voice] PHONE_WEBHOOK_KEY 가 없어서 켤 수 없어요."); process.exit(1); }
const s = startVoiceServer();
process.on("unhandledRejection", (e) => console.error("[voice] unhandled", e));
for (const x of ["SIGTERM", "SIGINT"] as const) process.on(x, () => { s.close(); process.exit(0); });
