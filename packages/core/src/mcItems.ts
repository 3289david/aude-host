// 마크 자동 세팅 · 추천 플러그인 목록. 다른 파일을 가져오지 않는다 (서로 물고 있는 파일들이 읽는 순서와 상관없이 쓰게)
/** 처음부터 넣어 두는 것. 설치 화면에서 하나씩 끌 수 있다. port: 포트를 하나 더 쓴다 */
export const AUTO_ITEMS: { id: string; name: string; why: string; port?: boolean; jar?: RegExp }[] = [
  { id: "geyser", name: "베드락 접속", why: "모바일 · 콘솔에서 접속", jar: /^(Geyser-Spigot|floodgate-spigot).*\.jar$/i },
  { id: "bluemap", name: "BlueMap", why: "실시간 3D 지도", port: true, jar: /^bluemap.*\.jar$/i },
  { id: "simple-voice-chat", name: "Simple Voice Chat", why: "게임 안 음성 채팅", port: true, jar: /^voicechat.*\.jar$/i },
  { id: "spark", name: "spark", why: "성능 분석", jar: /^spark.*\.jar$/i },
  { id: "korean", name: "한국어", why: "서버 안내 문구 한국어 적용" },
];

export type Starter = { slug: string; name: string; why: string; /** 같이 있어야 하는 것 */ needs?: string[]; /** 다른 것에 딸려서만 설치 */ hidden?: boolean; /** 이미 깔린 파일 이름 */ jar: RegExp };
export const STARTERS: Starter[] = [
  { slug: "essentialsx", name: "기본 명령어", why: "/home · /tpa · /msg 등", jar: /^EssentialsX(?!Chat|Spawn|Anti|Discord|Geo|Protect|XMPP)/i },
  { slug: "griefprevention", name: "땅 보호", why: "내 땅을 다른 사람이 부수지 못하게", jar: /^GriefPrevention/i },
  { slug: "coreprotect", name: "블록 기록", why: "누가 부쉈는지 확인하고 복구", jar: /^CoreProtect/i },
  { slug: "axgraves", name: "무덤", why: "죽은 자리에 아이템 보관", jar: /^AxGraves/i },
  { slug: "treetimber", name: "나무 벌목", why: "한 블록만 캐도 나무 전체 벌목", jar: /^(tree)?timber/i },
  { slug: "veinminer", name: "광맥 채굴", why: "이어진 광물을 한 번에 채굴", jar: /^Vein-?Miner/i },
  { slug: "quickshop-hikari", name: "상자 상점", why: "상자로 아이템 거래", needs: ["vaultunlocked", "essentialsx"], jar: /^QuickShop/i },
  { slug: "worldedit", name: "건축 도구", why: "WorldEdit · 넓은 영역 편집", jar: /^worldedit/i },
  { slug: "worldguard", name: "구역 보호", why: "스폰 등 구역별 규칙", needs: ["worldedit"], jar: /^worldguard/i },
  { slug: "multiverse-core", name: "월드 여러 개", why: "월드를 여러 개로 운영", jar: /^multiverse-core/i },
  { slug: "viabackwards", name: "여러 버전 접속", why: "다른 버전에서도 접속", needs: ["viaversion"], jar: /^ViaBackwards/i },
  { slug: "luckperms", name: "등급 · 권한", why: "등급별 명령어 권한", jar: /^LuckPerms/i },
  { slug: "chunky", name: "청크 미리 생성", why: "탐험할 때 렉 감소", jar: /^Chunky/i },
  { slug: "vaultunlocked", name: "돈 연결", why: "상점과 돈을 이어요", hidden: true, jar: /^Vault/i },
  { slug: "viaversion", name: "새 버전 접속", why: "새 버전에서도 들어와요", hidden: true, jar: /^ViaVersion/i },
];
/** 고르기 귀찮은 사람용 묶음 */
export const STARTER_SETS: { id: string; name: string; why: string; slugs: string[] }[] = [
  { id: "survival", name: "야생 서버", why: "기본 명령어 · 땅 보호 · 무덤", slugs: ["essentialsx", "griefprevention", "coreprotect", "axgraves", "treetimber", "veinminer"] },
  { id: "economy", name: "경제 서버", why: "화폐 · 상점 · 땅 보호", slugs: ["essentialsx", "quickshop-hikari", "griefprevention", "coreprotect", "luckperms"] },
  { id: "build", name: "건축 서버", why: "건축 도구 · 구역 보호", slugs: ["worldedit", "worldguard", "multiverse-core", "coreprotect"] },
];
