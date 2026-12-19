// 패널 설정 → nftables · BIRD · WireGuard 설정 글. 명령은 실행하지 않아서 시험하기 쉽다.

export type Rule = { action: "allow" | "deny"; proto: "tcp" | "udp" | "any"; ports: string; from: string };
export type Desired = {
  version: string;
  announce: string[];
  /** 엣지로 가는 길 (집 서버 → 엣지 → 인터넷) */
  uplink: { publicKey: string; endpoint: string; edge: string } | null;
  local: string[];
  docker: string | null;
  tunnels: { pool: string[]; peers: { publicKey: string; cidr: string; rules: Rule[] }[] };
  addresses: { address: string; backend: "PTERODACTYL" | "LXC"; container: string | null; main: boolean; openServerPorts: boolean; rules: Rule[] }[];
};

/** 주소마다 실제로 맞춘 대상. inner 는 컨테이너 안 주소 (도커). LXC 는 주소를 컨테이너에 바로 붙여서 inner 가 없다 */
export type Bound = { address: string; inner: string | null; main: boolean; ports: { proto: "tcp" | "udp"; port: number }[]; openServerPorts: boolean; rules: Rule[] };

export type Env = { wan: string; wgIf: string; wgPort: number; bgp: { localAs: string; neighbor: string; peerAs: string; password: string; multihop: number; source: string } | null };

const ADDR_RE = /^[0-9a-f:]+$/;
const CIDR_RE = /^[0-9a-f:]+\/\d{1,3}$/;
const IF_RE = /^[a-zA-Z0-9_.-]{1,15}$/;
const PORTS_RE = /^(any|\d{1,5}(-\d{1,5})?(,\d{1,5}(-\d{1,5})?)*)$/;
const KEY_RE = /^[A-Za-z0-9+/]{43}=$/;

// 패널이 보낸 값을 nft 글에 넣기 전에 한 번 더 검사한다 (설정 글에 다른 명령이 끼어들지 않게)
function a(x: string) { if (!ADDR_RE.test(x)) throw new Error(`bad address ${x}`); return x; }
function c(x: string) { if (!CIDR_RE.test(x)) throw new Error(`bad cidr ${x}`); return x; }
function i(x: string) { if (!IF_RE.test(x)) throw new Error(`bad interface ${x}`); return x; }

function ruleLine(r: Rule): string {
  if (!PORTS_RE.test(r.ports)) throw new Error(`bad ports ${r.ports}`);
  const from = r.from === "any" ? "" : `ip6 saddr ${c(r.from)} `;
  const ports = r.ports === "any" ? "" : `{ ${r.ports.split(",").join(", ")} }`;
  const verdict = r.action === "allow" ? "accept" : "drop";
  if (r.proto === "any") return ports ? `${from}meta l4proto { tcp, udp } th dport ${ports} ${verdict}` : `${from}${verdict}`;
  if (r.proto !== "tcp" && r.proto !== "udp") throw new Error(`bad proto ${r.proto}`);
  return ports ? `${from}${r.proto} dport ${ports} ${verdict}` : `${from}meta l4proto ${r.proto} ${verdict}`;
}

/** nft 이름에 쓸 짧은 번호 */
const nm = (n: number) => `a${n}`;

export function renderNft(env: Env, d: Desired, bound: Bound[]): string {
  const wan = i(env.wan), wg = i(env.wgIf);
  const L: string[] = [];
  L.push("table ip6 aude6");
  L.push("delete table ip6 aude6");
  L.push("table ip6 aude6 {");
  bound.forEach((b, n) => { L.push(`  counter ${nm(n)}_rx {}`, `  counter ${nm(n)}_tx {}`); });

  // 들어오는 주소 → 컨테이너 주소
  L.push("  chain pre {", "    type nat hook prerouting priority dstnat - 10; policy accept;");
  for (const b of bound) if (b.inner) L.push(`    iifname "${wan}" ip6 daddr ${a(b.address)} dnat to ${a(b.inner)}`);
  L.push("  }");

  // 나가는 컨테이너 → 서버의 기본 주소 (도커 기본 위장보다 먼저)
  L.push("  chain post {", "    type nat hook postrouting priority srcnat - 10; policy accept;");
  for (const b of bound) if (b.inner && b.main) L.push(`    oifname "${wan}" ip6 saddr ${a(b.inner)} snat to ${a(b.address)}`);
  L.push("  }");

  L.push("  chain fwd {", "    type filter hook forward priority filter - 10; policy accept;");
  // 트래픽 세기 (새 연결 검사 전에 모든 패킷을 센다)
  //  - 기본 주소 · LXC 주소: 그 컨테이너(주소)로 오가는 전부
  //  - 같은 컨테이너에 더 붙인 주소: 그 주소로 들어온 연결만 (기본 주소와 겹쳐 세지 않게)
  bound.forEach((b, n) => {
    if (b.main || !b.inner) {
      const inside = a(b.inner ?? b.address);
      L.push(`    iifname "${wan}" ip6 daddr ${inside} counter name ${nm(n)}_rx`);
      L.push(`    oifname "${wan}" ip6 saddr ${inside} counter name ${nm(n)}_tx`);
    } else {
      L.push(`    iifname "${wan}" ct direction original ct original ip6 daddr ${a(b.address)} counter name ${nm(n)}_rx`);
      L.push(`    oifname "${wan}" ct direction reply ct original ip6 daddr ${a(b.address)} counter name ${nm(n)}_tx`);
    }
  });
  L.push("    ct state established,related accept", "    ct state invalid drop", "    meta l4proto ipv6-icmp accept");
  // 새 연결은 바꾸기 전 목적지(받은 주소)로 골라서, 주소마다 자기 방화벽을 지난다
  bound.forEach((b, n) => L.push(`    iifname "${wan}" ct original ip6 daddr ${a(b.address)} jump ${nm(n)}_in`));
  d.tunnels.peers.forEach((p, n) => L.push(`    iifname "${wan}" oifname "${wg}" ip6 daddr ${c(p.cidr)} jump t${n}_in`));
  // 주소를 받지 않은 컨테이너 망 · 대역으로 바로 들어오는 연결은 막는다
  if (d.docker) L.push(`    iifname "${wan}" ip6 daddr ${c(d.docker)} drop`);
  for (const p of [...d.local, ...d.tunnels.pool]) L.push(`    iifname "${wan}" ip6 daddr ${c(p)} drop`);
  L.push("  }");

  bound.forEach((b, n) => {
    L.push(`  chain ${nm(n)}_in {`);
    for (const r of b.rules) L.push(`    ${ruleLine(r)}`);
    if (b.openServerPorts) {
      const tcp = [...new Set(b.ports.filter((p) => p.proto === "tcp").map((p) => p.port))];
      const udp = [...new Set(b.ports.filter((p) => p.proto === "udp").map((p) => p.port))];
      if (tcp.length) L.push(`    tcp dport { ${tcp.join(", ")} } accept`);
      if (udp.length) L.push(`    udp dport { ${udp.join(", ")} } accept`);
    }
    L.push("    drop", "  }");
  });
  d.tunnels.peers.forEach((p, n) => {
    L.push(`  chain t${n}_in {`);
    for (const r of p.rules) L.push(`    ${ruleLine(r)}`);
    // 집 컴퓨터는 기본으로 아무도 못 들어오게
    L.push("    drop", "  }");
  });
  L.push("}");
  return L.join("\n") + "\n";
}

/** 엣지가 받는 설정 */
export type EdgeDesired = { version: string; announce: string[]; peers: { node: string; publicKey: string; prefixes: string[] }[] };

export function renderBird(env: Env, d: { announce: string[] }): string | null {
  if (!env.bgp || !d.announce.length) return null;
  const b = env.bgp;
  if (!/^\d+$/.test(b.localAs) || !/^\d+$/.test(b.peerAs)) throw new Error("bad AS");
  if (/["\\\n]/.test(b.password)) throw new Error("bad BGP password");
  return [
    "# aude-net 에이전트가 만드는 파일이에요. 고치지 마세요.",
    "protocol static aude_static {",
    "  ipv6;",
    ...d.announce.map((x) => `  route ${c(x)} unreachable;`),
    "}",
    "protocol bgp aude_up {",
    `  local as ${b.localAs};`,
    `  source address ${a(b.source)};`,
    `  neighbor ${a(b.neighbor)} as ${b.peerAs};`,
    `  multihop ${Math.max(1, Math.min(255, b.multihop))};`,
    ...(b.password ? [`  password "${b.password}";`] : []),
    "  ipv6 { import none; export where proto = \"aude_static\"; };",
    "}",
    "",
  ].join("\n");
}

/** wg syncconf 에 넣을 설정 (개인 키 줄은 실행할 때 붙인다) */
export function renderWgPeers(d: Desired): string {
  const out: string[] = [];
  for (const p of d.tunnels.peers) {
    if (!KEY_RE.test(p.publicKey)) continue;
    out.push("[Peer]", `PublicKey = ${p.publicKey}`, `AllowedIPs = ${c(p.cidr)}`, "");
  }
  return out.join("\n");
}

const ENDPOINT_RE = /^(\[[0-9a-fA-F:]+\]|[a-zA-Z0-9.-]+):\d{2,5}$/;

/** 노드 → 엣지 터널. 집 서버는 공유기 뒤에 있을 수 있어서 노드가 먼저 붙고 25초마다 신호를 보낸다 */
export function renderUplinkWg(privateKey: string, u: NonNullable<Desired["uplink"]>): string {
  if (!KEY_RE.test(u.publicKey)) throw new Error("bad edge key");
  if (!ENDPOINT_RE.test(u.endpoint)) throw new Error(`bad endpoint ${u.endpoint}`);
  return `[Interface]\nPrivateKey = ${privateKey}\n\n[Peer]\nPublicKey = ${u.publicKey}\nEndpoint = ${u.endpoint}\nAllowedIPs = ::/0\nPersistentKeepalive = 25\n`;
}

/** 엣지 → 노드들. 노드마다 맡긴 대역만 받는다 (그 밖의 출발 주소는 WireGuard 가 버린다) */
export function renderEdgeWg(privateKey: string, port: number, d: EdgeDesired): string {
  const out = [`[Interface]`, `PrivateKey = ${privateKey}`, `ListenPort = ${Math.trunc(port)}`, ""];
  for (const p of d.peers) {
    if (!KEY_RE.test(p.publicKey) || !p.prefixes.length) continue;
    out.push("[Peer]", `# ${p.node.replace(/[\r\n]/g, " ").slice(0, 40)}`, `PublicKey = ${p.publicKey}`, `AllowedIPs = ${p.prefixes.map(c).join(", ")}`, "");
  }
  return out.join("\n");
}

/** 엣지 방화벽: 인터넷 ⇄ 노드 대역만 넘기고, 터널 MTU 에 맞춰 TCP 크기를 줄인다 */
export function renderEdgeNft(env: Env, upIf: string, d: EdgeDesired): string {
  const wan = i(env.wan), up = i(upIf);
  const nets = [...new Set(d.peers.flatMap((p) => p.prefixes))].map(c);
  const set = nets.length ? `{ ${nets.join(", ")} }` : null;
  const L = ["table ip6 aude6edge", "delete table ip6 aude6edge", "table ip6 aude6edge {",
    "  chain fwd {", "    type filter hook forward priority filter - 10; policy accept;",
    `    oifname "${up}" tcp flags syn tcp option maxseg size set rt mtu`,
    `    iifname "${up}" tcp flags syn tcp option maxseg size set rt mtu`,
    "    ct state established,related accept", "    ct state invalid drop", "    meta l4proto ipv6-icmp accept"];
  if (set) L.push(`    iifname "${wan}" oifname "${up}" ip6 daddr ${set} accept`, `    iifname "${up}" oifname "${wan}" ip6 saddr ${set} accept`);
  L.push(`    iifname "${up}" drop`, `    oifname "${up}" drop`, "  }", "}");
  return L.join("\n") + "\n";
}

/** docker inspect 의 Ports 값 → 열린 포트 */
export function publishedPorts(ports: Record<string, { HostPort: string }[] | null> | null | undefined): { proto: "tcp" | "udp"; port: number }[] {
  const out: { proto: "tcp" | "udp"; port: number }[] = [];
  for (const [k, v] of Object.entries(ports ?? {})) {
    const [port, proto] = k.split("/");
    if (!v || (proto !== "tcp" && proto !== "udp")) continue;
    out.push({ proto, port: Number(port) });
  }
  return out;
}
