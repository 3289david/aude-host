// 마인크래프트 서버 종류: 프로그램 이름 대신 "무엇을 할 수 있는지"로 고르게 한다

type E = { id: string; name: string; variant: string | null };
export type McKey = "paper" | "purpur" | "folia" | "spigot" | "fabric" | "forge" | "neoforge" | "quilt" | "vanilla" | "bedrock" | "velocity" | "modpack";

// neoforge 는 forge 를, vanilla bedrock 은 vanilla 를 품고 있어서 순서가 중요하다
const KEYS: McKey[] = ["neoforge", "modpack", "bedrock", "purpur", "folia", "paper", "spigot", "fabric", "quilt", "forge", "velocity", "vanilla"];
export const mcKey = (e: E): McKey | null => {
  const v = (e.variant ?? "").toLowerCase(), n = e.name.toLowerCase();
  // 이름이 더 정확하다 (Vanilla Bedrock 의 종류가 vanilla 로 적혀 있기도 하다)
  return KEYS.find((k) => n.includes(k)) ?? KEYS.find((k) => v.includes(k)) ?? null;
};

const NAME: Record<McKey, [title: string, program: string, sub: string]> = {
  paper: ["플러그인 서버", "Paper", "야생, 미니게임, 땅 보호 등을 플러그인으로 꾸며요."],
  fabric: ["Fabric", "Fabric", "가볍고 새 버전이 빨리 나와요."],
  neoforge: ["NeoForge", "NeoForge", "새 버전의 큰 모드가 많아요."],
  forge: ["Forge", "Forge", "예전 버전의 큰 모드가 많아요."],
  quilt: ["Quilt", "Quilt", "Fabric 모드도 쓸 수 있어요."],
  vanilla: ["기본 서버", "바닐라", "아무것도 더하지 않은 원래 마인크래프트예요."],
  bedrock: ["베드락 서버", "베드락", "휴대폰, 콘솔, 윈도우 에디션으로 들어와요."],
  purpur: ["Purpur", "Purpur", "플러그인 서버에 바꿀 수 있는 설정이 더 많아요."],
  folia: ["Folia", "Folia", "사람이 아주 많은 플러그인 서버에 맞아요."],
  spigot: ["Spigot", "Spigot", "예전부터 쓰던 플러그인 서버예요."],
  velocity: ["Velocity", "Velocity", "마크 서버 여러 개를 하나로 이어요. 혼자서는 게임을 할 수 없어요."],
  modpack: ["모드팩", "모드팩", "여러 모드를 한꺼번에 설치해요."],
};
export const MODS: McKey[] = ["fabric", "neoforge", "forge", "quilt"];
const MAIN: McKey[] = ["paper", "vanilla", "bedrock"];

export type McPick<T> = { egg: T; key: McKey | null; title: string; program: string; sub: string };
const pick = <T extends E>(egg: T): McPick<T> => { const key = mcKey(egg), n = key && NAME[key]; return { egg, key, title: n?.[0] ?? egg.name, program: n?.[1] ?? egg.name, sub: n?.[2] ?? "" }; };
/** 요약 줄에 쓰는 이름: "플러그인 서버 (Paper)" */
export const mcName = (e: E): string => { const p = pick(e), mod = p.key && MODS.includes(p.key); return mod ? `모드 서버 (${p.program})` : p.title === p.program ? p.program : `${p.title} (${p.program})`; };

/** 크게 보여 줄 것 · 모드 서버 안에서 고를 것 · 접어 둘 것. 처음에는 플러그인 서버가 골라져 있다 */
export function mcGroups<T extends E>(eggs: T[]) {
  const all = eggs.map(pick), at = (list: McKey[]) => list.flatMap((k) => all.filter((x) => x.key === k));
  const main = at(MAIN), mods = at(MODS);
  const rest = all.filter((x) => !main.includes(x) && !mods.includes(x)).sort((a, b) => Number(a.key === "velocity") - Number(b.key === "velocity"));
  return { main, mods, rest, first: main[0]?.egg ?? mods[0]?.egg ?? rest[0]?.egg };
}
