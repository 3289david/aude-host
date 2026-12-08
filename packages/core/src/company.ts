// 사업자 정보 (모든 페이지 하단, 고객지원, 거래명세서 · 세금 증빙에서 사용)
export const COMPANY = {
  name: "버내호스팅",
  ceo: "엄단우",
  bizNo: "426-07-03528",
  sms: "070-8970-6766",
  fax: "0504-417-2275",
  discord: "https://discord.gg/EvVKHUSDhv",
  // 거래명세서에 찍히는 주소 · 업태 · 종목 (환경변수로 바꿀 수 있음)
  address: process.env.COMPANY_ADDRESS ?? "",
  bizType: process.env.COMPANY_BIZ_TYPE ?? "정보통신업",
  bizItem: process.env.COMPANY_BIZ_ITEM ?? "서버 호스팅",
};
export const COMPANY_LINE = `${COMPANY.name} · 대표 ${COMPANY.ceo} · 사업자등록번호 ${COMPANY.bizNo} · 문자 상담 ${COMPANY.sms} · 팩스 ${COMPANY.fax}`;
