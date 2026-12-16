// Audest Storage 요금. 화면 · 문서 · 계산이 모두 이 값을 쓴다 (브라우저에서도 쓰므로 다른 것을 불러오지 않는다)
export const STORAGE_PRICE = {
  /** 이만큼은 무료 */
  freeGb: 5,
  /** 1GB를 한 달(30일) 두는 값 (원 = 포인트) */
  perGb: 30,
  /** 요금이 이 날수만큼 밀리면 새 파일만 막는다. 이미 둔 파일은 지우지 않고 받을 수도 있다 */
  graceDays: 14,
};
export const GB = 1073741824;
export const MONTH_HOURS = 720;
/** 이 크기를 한 달 두면 얼마인지 */
export const monthlyCost = (bytes: number) => Math.max(0, bytes / GB - STORAGE_PRICE.freeGb) * STORAGE_PRICE.perGb;
