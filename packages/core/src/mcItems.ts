// 마크 자동 세팅 · 추천 플러그인 목록. 다른 파일을 가져오지 않는다 (서로 물고 있는 파일들이 읽는 순서와 상관없이 쓰게)
/** 처음부터 넣어 두는 것. 설치 화면에서 하나씩 끌 수 있다. port: 포트를 하나 더 쓴다 */
export const AUTO_ITEMS: { id: string; name: string; why: string; port?: boolean; jar?: RegExp }[] = [
  { id: "geyser", name: "베드락 접속", why: "휴대폰 · 콘솔에서도 들어와요", jar: /^(Geyser-Spigot|floodgate-spigot).*\.jar$/i },
  { id: "bluemap", name: "BlueMap", why: "실시간 3D 지도", port: true, jar: /^bluemap.*\.jar$/i },
  { id: "simple-voice-chat", name: "Simple Voice Chat", why: "게임 안 음성 채팅", port: true, jar: /^voicechat.*\.jar$/i },
  { id: "spark", name: "spark", why: "렉 원인 찾기", jar: /^spark.*\.jar$/i },
  { id: "korean", name: "한국어", why: "서버 안내 문구를 한국어로" },
];

export type Starter = { slug: string; name: string; why: string; /** 같이 있어야 하는 것 */ needs?: string[]; /** 다른 것에 딸려서만 설치 */ hidden?: boolean; /** 이미 깔린 파일 이름 */ jar: RegExp };
export const STARTERS: Starter[] = [
  { slug: "essentialsx", name: "편의 명령어", why: "집 저장(/home), 친구에게 이동(/tpa)", jar: /^EssentialsX(?!Chat|Spawn|Anti|Discord|Geo|Protect|XMPP)/i },
  { slug: "griefprevention", name: "내 땅 보호", why: "남이 내 집을 부수지 못해요", jar: /^GriefPrevention/i },
  { slug: "coreprotect", name: "되돌리기 기록", why: "누가 부쉈는지 보고 되돌려요", jar: /^CoreProtect/i },
  { slug: "axgraves", name: "무덤", why: "죽으면 아이템이 무덤에 남아요", jar: /^AxGraves/i },
  { slug: "treetimber", name: "나무 한 번에 베기", why: "밑동만 캐면 나무가 다 베여요", jar: /^(tree)?timber/i },
  { slug: "veinminer", name: "광물 한 번에 캐기", why: "붙어 있는 광물을 한꺼번에 캐요", jar: /^Vein-?Miner/i },
  { slug: "quickshop-hikari", name: "상자 상점", why: "상자로 물건을 사고팔아요", needs: ["vaultunlocked", "essentialsx"], jar: /^QuickShop/i },
  { slug: "worldedit", name: "건축 도구", why: "넓은 곳을 한 번에 채우고 복사해요", jar: /^worldedit/i },
  { slug: "worldguard", name: "구역 보호", why: "스폰 같은 구역에 규칙을 걸어요", needs: ["worldedit"], jar: /^worldguard/i },
  { slug: "multiverse-core", name: "월드 여러 개", why: "건축 월드 · 야생 월드를 나눠요", jar: /^multiverse-core/i },
  { slug: "viabackwards", name: "여러 버전 접속", why: "버전이 조금 달라도 들어와요", needs: ["viaversion"], jar: /^ViaBackwards/i },
  { slug: "luckperms", name: "등급 · 권한", why: "관리자 · 손님 등급을 나눠요", jar: /^LuckPerms/i },
  { slug: "chunky", name: "땅 미리 만들기", why: "돌아다닐 때 렉이 줄어요", jar: /^Chunky/i },
  { slug: "vaultunlocked", name: "돈 연결", why: "상점과 돈을 이어요", hidden: true, jar: /^Vault/i },
  { slug: "viaversion", name: "새 버전 접속", why: "새 버전에서도 들어와요", hidden: true, jar: /^ViaVersion/i },
];
/** 고르기 귀찮은 사람용 묶음 */
export const STARTER_SETS: { id: string; name: string; why: string; slugs: string[] }[] = [
  { id: "survival", name: "친구랑 야생", why: "집 저장 · 땅 보호 · 무덤", slugs: ["essentialsx", "griefprevention", "coreprotect", "axgraves", "treetimber", "veinminer"] },
  { id: "economy", name: "경제 서버", why: "돈 · 상점 · 땅 보호", slugs: ["essentialsx", "quickshop-hikari", "griefprevention", "coreprotect", "luckperms"] },
  { id: "build", name: "건축 서버", why: "건축 도구 · 구역 보호", slugs: ["worldedit", "worldguard", "multiverse-core", "coreprotect"] },
];
