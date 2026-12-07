// 유료 서버 요금제: 서버 하나를 산다. 여러 개 사도 된다.
// 화면(웹)과 결제 검증이 같은 표를 쓴다. 데이터베이스를 쓰지 않아서 브라우저 쪽 코드에서도 불러올 수 있다.

export type Tier = { id: string; name: string; fit: string; memoryMb: number; diskMb: number; cpuPercent: number; priceKrw: number; best?: boolean };

/** 30일 가격 (원). 작은 것부터 큰 것까지 */
export const SERVER_TIERS: Tier[] = [
  { id: "mini", name: "미니", fit: "디스코드 봇 하나", memoryMb: 512, diskMb: 5120, cpuPercent: 50, priceKrw: 500 },
  { id: "basic", name: "베이직", fit: "봇 · 작은 웹사이트", memoryMb: 1024, diskMb: 10240, cpuPercent: 100, priceKrw: 1500 },
  { id: "lite", name: "라이트", fit: "친구 5명 정도", memoryMb: 2048, diskMb: 20480, cpuPercent: 200, priceKrw: 3000 },
  { id: "standard", name: "스탠다드", fit: "친구 10명 정도", memoryMb: 4096, diskMb: 20480, cpuPercent: 400, priceKrw: 6000, best: true },
  { id: "plus", name: "플러스", fit: "친구 20명 정도", memoryMb: 8192, diskMb: 20480, cpuPercent: 800, priceKrw: 12000 },
  { id: "pro", name: "프로", fit: "모드 서버 · 40명 정도", memoryMb: 16384, diskMb: 20480, cpuPercent: 1600, priceKrw: 24000 },
  { id: "max", name: "맥스", fit: "커뮤니티 · 80명 정도", memoryMb: 32768, diskMb: 20480, cpuPercent: 3200, priceKrw: 48000 },
];

/** 메모리 크기가 딱 맞는 요금제 */
export const tierByMemory = (memoryMb: number) => SERVER_TIERS.find((x) => x.memoryMb === memoryMb);

/** 메모리 크기에 맞는 요금제 이름 (딱 맞는 게 없으면 바로 아래 단계 이름) */
export function tierName(memoryMb: number) {
  let name = SERVER_TIERS[0]!.name;
  for (const x of SERVER_TIERS) if (memoryMb >= x.memoryMb) name = x.name;
  return name;
}
