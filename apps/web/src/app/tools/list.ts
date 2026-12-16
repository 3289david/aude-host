/** 누구나 쓰는 도구 목록 (도구 모음 · 각 도구 아래 '다른 도구') */
export const TOOLS = [
  { href: "/tools/mc-status", title: "마크 서버 상태 확인", desc: "서버가 켜져 있는지 확인해요.", img: "/img/minecraft.webp" },
  { href: "/tools/color", title: "마크 색깔 글자 만들기", desc: "색 글자를 보면서 만들어요.", img: "/img/games.webp" },
  { href: "/tools/calculator", title: "서버 사양 계산기", desc: "필요한 램을 계산해요.", img: "/img/vps.webp" },
  { href: "/tools/embed", title: "디스코드 임베드 만들기", desc: "공지를 예쁘게 만들어 보내요.", img: "/img/discord-bot.webp" },
  { href: "/tools/dns", title: "도메인 · 포트 확인", desc: "주소와 포트가 열렸는지 봐요.", img: "/img/sites.webp" },
] as const;
