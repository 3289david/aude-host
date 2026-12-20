// 텔레그램 관리 봇 웹훅 · 명령어 목록 등록 (배포 후 한 번)
// npx tsx scripts/telegram-manage-webhook.mts
import { setupTelegramWebhook } from "@aude/core/telegramManage";
console.log(await setupTelegramWebhook());
process.exit();
