// 유료 서버 요금제: 서버 하나를 산다. 여러 개 사도 된다.
// 서버 종류(앱)에 따라 고를 수 있는 크기와 가격이 다르다.
// 화면(웹)과 결제 검증이 같은 표를 쓴다. 데이터베이스를 쓰지 않아서 브라우저 쪽 코드에서도 불러올 수 있다.

export type Tier = { id: string; name: string; fit: string; memoryMb: number; diskMb: number; cpuPercent: number; priceKrw: number; best?: boolean };
/** 요금 묶음: 게임(마크 등) · 가벼운 앱(봇 · 웹 · DB) · 가상 컴퓨터 */
export type Group = "game" | "light" | "db" | "vps";

/** 요금제 화면에 보여 줄 묶음 (가상 컴퓨터는 새로 팔지 않고, 예전 서버 연장 가격에만 쓴다) */
export const GROUPS: { id: Group; name: string }[] = [
  { id: "game", name: "마인크래프트" },
  { id: "light", name: "디스코드 봇 · 웹사이트" },
  { id: "db", name: "데이터베이스" },
];

/** 서버 종류 → 요금 묶음 */
export function groupOf(category?: string | null): Group {
  if (!category || category === "MINECRAFT" || category === "GAME") return "game";
  if (category === "GENERAL") return "vps";
  if (category === "DATABASE") return "db";
  return "light";
}

/** 크기별 이름 (모든 묶음 공통) */
const NAMES: [number, string][] = [
  [256, "나노"], [512, "미니"], [1024, "베이직"], [2048, "라이트"], [4096, "스탠다드"], [8192, "플러스"], [16384, "프로"], [32768, "맥스"],
];

/** 묶음마다: 고를 수 있는 크기(GB), 1GB 당 30일 가격, 누구에게 맞는지 */
const TABLE: Record<Group, { perGbKrw: number; best: number; sizes: [number, string][] }> = {
  game: {
    perGbKrw: 1500, best: 4,
    sizes: [
      [1, "혼자 · 2명 정도"], [1.5, "친구 3명 정도"], [2, "친구 5명 정도"], [2.5, "친구 6명 정도"], [3, "친구 8명 정도"], [4, "친구 10명 정도"], [5, "친구 12명 정도"], [6, "친구 15명 정도"],
      [8, "친구 20명 정도"], [10, "모드 서버 · 25명 정도"], [12, "모드 서버 · 30명 정도"], [16, "모드 서버 · 40명 정도"], [20, "커뮤니티 · 50명 정도"],
      [24, "커뮤니티 · 60명 정도"], [28, "커뮤니티 · 70명 정도"], [32, "커뮤니티 · 80명 정도"],
    ],
  },
  light: {
    perGbKrw: 1000, best: 1,
    sizes: [
      [0.25, "아주 가벼운 봇 하나"], [0.5, "가벼운 봇 하나"], [0.75, "봇 하나 · 작은 웹사이트"], [1, "봇 · 작은 웹사이트"], [1.5, "봇 두세 개"], [2, "봇 여러 개 · 웹사이트"], [3, "음악 봇 · 쇼핑몰"],
      [4, "큰 봇 · 앱"], [6, "큰 서비스"], [8, "아주 큰 서비스"], [12, "회사 서비스"], [16, "가장 큰 서비스"],
    ],
  },
  db: {
    perGbKrw: 1000, best: 1,
    sizes: [
      [0.25, "아주 작은 DB 하나"], [0.5, "작은 DB 하나"], [0.75, "봇 하나용 DB"], [1, "봇 · 웹사이트용 DB"], [1.5, "DB 두세 개"], [2, "DB 여러 개"], [3, "많이 쓰는 DB"],
      [4, "큰 DB"], [6, "아주 큰 DB"], [8, "서비스용 DB"], [12, "회사용 DB"], [16, "가장 큰 DB"],
    ],
  },
  vps: {
    perGbKrw: 1500, best: 2,
    sizes: [[1, "작은 리눅스"], [2, "웹 서버 하나"], [4, "프로그램 여러 개"], [8, "큰 작업"], [16, "아주 큰 작업"], [32, "가장 큰 작업"]],
  },
};

const nameOf = (memoryMb: number) => {
  let name = NAMES[0]![1];
  for (const [mb, n] of NAMES) if (memoryMb >= mb) name = n;
  return name;
};

/** 이 서버 종류로 고를 수 있는 요금제 (작은 것부터) */
export function tiersFor(category?: string | null): Tier[] {
  const g = TABLE[groupOf(category)];
  return g.sizes.map(([gb, fit]) => {
    const memoryMb = gb * 1024;
    return {
      id: `${groupOf(category)}-${memoryMb}`, name: nameOf(memoryMb), fit, memoryMb,
      diskMb: memoryMb <= 256 ? 2048 : memoryMb <= 768 ? 5120 : memoryMb <= 1536 ? 10240 : 20480,
      cpuPercent: Math.max(25, Math.round(gb * 100)),
      priceKrw: Math.round((gb * g.perGbKrw) / 10) * 10,
      best: gb === g.best,
    };
  });
}

/** 종류 · 메모리 크기가 딱 맞는 요금제 */
export const tierFor = (category: string | null | undefined, memoryMb: number) => tiersFor(category).find((x) => x.memoryMb === memoryMb);

/** 메모리 크기에 맞는 요금제 이름 (딱 맞는 게 없으면 바로 아래 단계 이름) */
export const tierName = nameOf;
