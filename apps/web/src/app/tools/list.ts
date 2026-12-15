/** 누구나 쓰는 도구 목록 (도구 모음 · 각 도구 아래 '다른 도구') */
export const TOOLS = [
  { href: "/tools/mc-status", title: "마크 서버 상태 확인", desc: "주소를 넣으면 서버가 켜져 있는지, 접속자와 버전이 어떤지 볼 수 있어요.", img: "/img/minecraft.webp" },
  { href: "/tools/color", title: "마크 색깔 글자 만들기", desc: "& 색 코드 · 그라데이션 글자를 미리 보면서 만들어 복사.", img: "/img/games.webp" },
  { href: "/tools/calculator", title: "서버 사양 계산기", desc: "인원 · 모드 수로 램이 얼마나 필요한지 바로 계산.", img: "/img/vps.webp" },
  { href: "/tools/embed", title: "디스코드 임베드 만들기", desc: "공지용 임베드를 미리 보면서 만들고 웹훅으로 바로 보내기.", img: "/img/discord-bot.webp" },
  { href: "/tools/dns", title: "도메인 · 포트 확인", desc: "도메인 레코드(A · CNAME · SRV)와 포트가 열렸는지 확인.", img: "/img/sites.webp" },
] as const;
