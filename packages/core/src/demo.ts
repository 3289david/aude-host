// 시연용 데모 (DEMO_MODE=true). audest.kr 에서 그대로 돌고, 맨 위에 데모 띠를 보이고, 실제 결제를 받지 않고, 검색에 나오지 않는다.
export const isDemo = () => process.env.DEMO_MODE === "true";
/** 데모 가입하면 주는 체험 포인트 */
export const DEMO_POINTS = Number(process.env.DEMO_POINTS ?? 20000);
