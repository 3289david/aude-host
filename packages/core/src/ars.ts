// 대표번호 ARS (자동 음성 안내). 전화를 받는 사람은 없고, 모든 안내는 음성 합성(TTS)으로 한다.
// 상담원 연결 · 착신 전환은 하지 않아서 운영자의 목소리나 개인 번호가 드러나지 않는다.
// 메뉴: 1 서비스 안내 · 2 결제 · 환불 · 3 장애 · 공지 · 4 문자로 서버 관리 · 5 메시지 남기기 · 9 다시 듣기 · 0 문의 방법
import { db, t, eq } from "@aude/db";
import { notify } from "./discord";

const VOICE = () => process.env.PHONE_VOICE ?? "Polly.Seoyeon";
const esc = (s: string) => s.replace(/[<>&"']/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" })[c]!);
const say = (s: string) => `<Say language="ko-KR" voice="${VOICE()}">${esc(s)}</Say><Pause length="1"/>`;
const xml = (inner: string) => `<?xml version="1.0" encoding="UTF-8"?><Response>${inner}</Response>`;

const MENU = "서비스 안내는 1번, 결제와 환불은 2번, 서비스 장애와 공지는 3번, 문자로 서버를 관리하는 방법은 4번, 메시지를 남기시려면 5번, 문의 방법은 0번, 다시 들으시려면 9번을 눌러 주세요.";

/** url(step) 은 다음 단계 웹훅 주소 (키 포함) */
export async function arsHandle(step: string | null, digit: string | undefined, url: (step: string) => string): Promise<string> {
  const menu = (lead = "") => xml(`<Gather input="dtmf" numDigits="1" timeout="7" action="${esc(url("menu"))}" method="POST">${lead ? say(lead) : ""}${say(MENU)}</Gather>${say("입력이 없어서 전화를 끊을게요. 고마워요.")}<Hangup/>`);
  const back = (text: string) => xml(`${say(text)}<Gather input="dtmf" numDigits="1" timeout="7" action="${esc(url("menu"))}" method="POST">${say("처음으로 돌아가려면 9번, 끝내려면 그냥 끊어 주세요.")}</Gather><Hangup/>`);

  if (!step) return menu("안녕하세요, Audest 입니다. 이 번호는 자동 안내 전용 번호예요.");

  if (step === "menu") {
    switch (digit) {
      case "1": return back("Audest 는 마인크래프트 서버, 디스코드 봇, 웹사이트, 데이터베이스를 24시간 켜 두는 서버 호스팅이에요. 마인크래프트 서버 하나는 무료로 열 수 있고, 유료 서버는 한 달 500원부터예요. 도메인을 사고 관리하는 일과, 서버 공격을 막는 일도 함께 해요. 자세한 내용은 오디스트 점 케이알, audest.kr 에서 볼 수 있어요.");
      case "2": return back("결제는 카드, 무통장 입금, 포인트로 할 수 있어요. 결제 내역과 거래명세서는 대시보드의 계정, 결제 탭에서 볼 수 있어요. 환불과 결제 문의는 대시보드의 고객지원 채팅으로 남겨 주시면 순서대로 답해 드려요.");
      case "3": {
        const list = await db.select({ message: t.announcements.message, level: t.announcements.level }).from(t.announcements).where(eq(t.announcements.active, true)).limit(3).catch(() => []);
        return back(list.length ? `지금 알려 드릴 공지가 ${list.length}개 있어요. ${list.map((a, i) => `${i + 1}. ${a.message}`).join(" ")}` : "지금 알려진 서비스 장애나 공지는 없어요. 서버별 상태는 대시보드에서 볼 수 있어요.");
      }
      case "4": return back("이 번호로 문자를 보내서 서버를 켜고 끌 수 있어요. 먼저 대시보드의 계정, 문자 관리 탭에서 휴대폰 번호와 비밀번호 여섯 자리를 등록해 주세요. 그 뒤 목록, 공백, 비밀번호를 보내면 서버 번호를 알려 드리고, 켜기, 공백, 서버 번호, 공백, 비밀번호를 보내면 서버를 켜요. 도움말이라고 보내면 사용법을 문자로 받을 수 있어요.");
      case "5": return xml(`${say("삐 소리가 나면 1분 안에 메시지를 남겨 주세요. 남기신 메시지는 녹음되고, 답은 문자나 메일로 드려요. 다 남기셨으면 우물 정 버튼을 눌러 주세요.")}<Record maxLength="60" finishOnKey="#" playBeep="true" action="${esc(url("recorded"))}" method="POST"/>${say("녹음이 되지 않았어요. 다음에 다시 걸어 주세요.")}<Hangup/>`);
      case "0": return back("이 번호는 상담원 연결을 하지 않아요. 문의는 대시보드의 고객지원 채팅이나 이 번호로 문자를 보내 주세요. 메시지를 남기시려면 처음으로 돌아가 5번을 눌러 주세요.");
      case "9": return menu();
      default: return menu("없는 번호예요.");
    }
  }
  if (step === "recorded") return xml(`${say("메시지를 잘 받았어요. 확인한 뒤 연락드릴게요. 고마워요.")}<Hangup/>`);
  return menu();
}

/** 남긴 메시지: 관리자 채널로 알린다 (녹음 주소 · 건 번호 끝 4자리만) */
export async function arsRecorded(from: string, recordingUrl: string, seconds: string) {
  const tail = from.replace(/\D/g, "").slice(-4);
  await notify("admin", "ARS 음성 메시지", `끝자리 ${tail || "알 수 없음"} · ${seconds}초\n${recordingUrl}`).catch(() => undefined);
}
