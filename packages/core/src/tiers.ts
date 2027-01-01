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

/** 이 서버 종류의 1GB 당 30일 가격 (비싼 종류를 싼 종류 가격으로 산 사양에 만들지 못하게 비교할 때) */
export const perGbOf = (category?: string | null) => TABLE[groupOf(category)].perGbKrw;

/** 요금제 이름: 묶음 안에서 작은 것부터 차례로 하나씩 (같은 이름이 두 번 나오지 않게) */
const LADDER = ["미니", "스몰", "베이직", "라이트", "스탠다드", "플러스", "프로", "프로 플러스", "비즈니스", "울트라", "엔터프라이즈", "맥스", "메가", "기가"];

/** 묶음마다: 고를 수 있는 크기(GB), 1GB 당 30일 가격, 누구에게 맞는지. 가장 싼 요금제는 500원 */
/** 크기 [램 GB, 누구에게 맞는지, 따로 정한 30일 가격(없으면 1GB 당 가격), 저장공간 GB(없으면 20)] */
const TABLE: Record<Group, { perGbKrw: number; best: number; sizes: [number, string, number?, number?][] }> = {
  game: {
    perGbKrw: 1500, best: 4,
    sizes: [
      [1, "혼자 · 2명 정도"], [2, "친구 5명 정도"], [4, "친구 10명 정도"], [6, "친구 15명 정도"],
      [8, "친구 20명 정도"], [12, "모드 서버 · 30명 정도"], [16, "모드 서버 · 40명 정도"], [20, "커뮤니티 · 50명 정도", 40000],
      [24, "커뮤니티 · 60명 정도", 50000], [32, "커뮤니티 · 80명 정도", 70000],
    ],
  },
  // 봇 · 웹은 같은 크기면 마크보다 비싸게 (1GB 당 2,000원). 가장 작은 256MB 가 500원
  light: {
    perGbKrw: 2000, best: 1,
    sizes: [
      [0.25, "가벼운 봇 하나"], [0.5, "봇 하나 · 작은 웹사이트"], [1, "봇 · 웹사이트"], [1.5, "봇 두세 개"], [2, "봇 여러 개 · 웹사이트"],
      [3, "음악 봇 · 쇼핑몰"], [4, "큰 봇 · 앱"], [6, "큰 서비스"], [8, "아주 큰 서비스"],
    ],
  },
  // 관리형 DB: 저장공간이 중요해서 크기마다 저장공간을 크게. 같은 크기면 봇 · 웹보다도 비싸게 (1GB 당 2,500원)
  // DB 는 256MB 로는 잘 안 돌아서 가장 작은 것은 512MB · 저장공간 5GB 로 500원
  db: {
    perGbKrw: 2500, best: 1,
    sizes: [
      [0.5, "작은 봇 · 사이트 DB", 500, 5], [1, "봇 · 웹사이트 DB", 2500, 25], [2, "많이 쓰는 DB", 5000, 50],
      [4, "큰 서비스 DB", 10000, 100], [8, "아주 큰 DB", 20000, 200],
    ],
  },
  vps: {
    perGbKrw: 1500, best: 2,
    sizes: [[1, "작은 리눅스"], [2, "웹 서버 하나"], [4, "프로그램 여러 개"], [8, "큰 작업"], [16, "아주 큰 작업"], [32, "가장 큰 작업"]],
  },
};

/** 이 서버 종류로 고를 수 있는 요금제 (작은 것부터) */
export function tiersFor(category?: string | null): Tier[] {
  const g = TABLE[groupOf(category)];
  return g.sizes.map(([gb, fit, fixed, diskGb], i) => {
    const memoryMb = gb * 1024;
    return {
      id: `${groupOf(category)}-${memoryMb}`, name: LADDER[i] ?? `${gb}GB`, fit, memoryMb,
      // 저장공간: 기본 20GB (80% 넘게 쓰면 바로 늘려 준다). 관리형 DB 는 요금제에 적힌 만큼만
      diskMb: (diskGb ?? 20) * 1024,
      cpuPercent: Math.max(25, Math.round(gb * 100)),
      // 큰 마크 서버(20GB 부터)는 따로 정한 가격으로 크게 올린다
      priceKrw: fixed ?? Math.round((gb * g.perGbKrw) / 10) * 10,
      best: gb === g.best,
    };
  });
}

/** 종류 · 메모리 크기가 딱 맞는 요금제 */
export const tierFor = (category: string | null | undefined, memoryMb: number) => tiersFor(category).find((x) => x.memoryMb === memoryMb);

/** 메모리 크기에 맞는 요금제 이름 (그 종류의 표에서 딱 맞거나 바로 아래 단계) */
export function tierName(memoryMb: number, category?: string | null) {
  // 종류를 모르면 그 크기가 딱 있는 표로 (512MB 는 마크에 없으니 봇 표에서)
  if (!category) category = ["MINECRAFT", "DISCORD_BOT", "DATABASE", "GENERAL"].find((c) => tiersFor(c).some((x) => x.memoryMb === memoryMb)) ?? null;
  const list = tiersFor(category);
  let name = list[0]?.name ?? "";
  for (const x of list) if (memoryMb >= x.memoryMb) name = x.name;
  return name;
}
