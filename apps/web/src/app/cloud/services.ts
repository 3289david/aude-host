/** 콘솔 메뉴와 홈에 나오는 서비스 */
export const SERVICES = [
  { id: "storage", name: "저장소", desc: "파일을 올리고 링크로 나눠요", group: "저장", icon: "box" },
  { id: "data", name: "데이터", desc: "키와 값을 저장해요", group: "저장", icon: "db" },
  { id: "secrets", name: "비밀 보관함", desc: "API 키를 암호화해 보관해요", group: "보안", icon: "lock" },
  { id: "keys", name: "액세스 키", desc: "API에서 쓸 키를 만들어요", group: "보안", icon: "key" },
  { id: "cron", name: "예약 실행", desc: "정한 시간에 주소를 불러요", group: "자동화", icon: "clock" },
  { id: "queue", name: "대기열", desc: "할 일을 쌓고 차례로 처리해요", group: "자동화", icon: "queue" },
  { id: "monitor", name: "상태 확인", desc: "사이트가 멈추면 알려요", group: "관찰", icon: "pulse" },
  { id: "logs", name: "로그", desc: "로그를 모으고 검색해요", group: "관찰", icon: "list" },
] as const;
export type ServiceId = (typeof SERVICES)[number]["id"];
export const size = (b: number) => (b >= 1073741824 ? `${(b / 1073741824).toFixed(2)}GB` : b >= 1048576 ? `${(b / 1048576).toFixed(1)}MB` : b >= 1024 ? `${Math.round(b / 1024)}KB` : `${b}B`);
