// 사업자 정보 (모든 페이지 하단, 고객지원, 거래명세서 · 세금 증빙에서 사용)
export const COMPANY = {
  name: "버내호스팅",
  ceo: "엄단우",
  bizNo: "426-07-03528",
  sms: "070-8970-6766",
  fax: "0504-417-2275",
  discord: "https://discord.gg/EvVKHUSDhv",
  // 사업자등록증 그대로 (삼성세무서, 일반과세자). 사이트 하단 · 거래명세서에 표시
  address: process.env.COMPANY_ADDRESS || "서울특별시 강남구 영동대로 22, 814동 3403호(일원동, 디에이치자이개포)",
  bizType: process.env.COMPANY_BIZ_TYPE || "정보통신업",
  bizItem: process.env.COMPANY_BIZ_ITEM || "오디오물 제공 서비스업, 호스팅 및 관련 서비스업",
};
export const COMPANY_LINE = `상호 ${COMPANY.name} · 대표 ${COMPANY.ceo} · 사업자등록번호 ${COMPANY.bizNo} · 주소 ${COMPANY.address} · 문자 상담 ${COMPANY.sms} · 팩스 ${COMPANY.fax}`;
