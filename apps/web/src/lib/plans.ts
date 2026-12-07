/** 유료 서버 요금제: 이름과 "누구에게 맞는지"를 쉬운 말로 */
export const TIERS: { gb: number; name: string; fit: string }[] = [
  { gb: 4, name: "라이트", fit: "친구 10명 정도" },
  { gb: 8, name: "스탠다드", fit: "친구 20명 정도" },
  { gb: 16, name: "프로", fit: "모드 서버 · 40명 정도" },
  { gb: 32, name: "맥스", fit: "커뮤니티 · 80명 정도" },
];

/** 메모리 크기에 맞는 요금제 이름 (딱 맞는 게 없으면 바로 아래 단계 이름) */
export function planName(memoryMb: number) {
  const gb = memoryMb / 1024;
  let name = TIERS[0]!.name;
  for (const x of TIERS) if (gb >= x.gb) name = x.name;
  return name;
}
