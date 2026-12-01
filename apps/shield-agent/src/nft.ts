// 게이트웨이 정책 → nftables 규칙 한 덩어리 (nft -f 로 한 번에 바꾼다)
//
//   table inet aude_shield   (막기 · 한도)
//     prerouting -300 (raw)    : 자동 차단(ban) · 전체 차단 · 서비스별 차단 · 나라 차단은 연결 추적 전에 버린다
//     prerouting -150 (filter) : 서비스별 새 연결 속도 · 동시 연결 수 · UDP 패킷 수. 넘으면 *_over 에 적고 버린다
//   table ip aude_nat        (집 서버로 넘기기)
//     prerouting dnat → WireGuard 너머 원본, postrouting masquerade

export type Service = {
  serverId: string; profile: string; private: boolean;
  ports: { proto: "tcp" | "udp" | "both"; publicPort: number; target: string; targetPort: number; game?: string }[];
  connPerIp: number; newConnPerSec: number; udpPps: number; underAttack: boolean;
  autoBan: boolean; autoBanMinutes: number;
  blockCountries: string[]; allowCountries: string[];
  allow: string[]; block: string[];
};
export type GatewayConfig = { emergency: boolean; services: Service[]; globalBlock: string[] };

const v4 = (x: string) => /^\d+\.\d+\.\d+\.\d+(\/\d+)?$/.test(x);
const elems = (list: string[]) => (list.filter(v4).length ? ` elements = { ${[...new Set(list.filter(v4))].join(", ")} }` : "");
const portList = (ps: number[]) => `{ ${[...new Set(ps)].join(", ")} }`;

export function buildRuleset(cfg: GatewayConfig, geo: Record<string, string[]>): string {
  const L: string[] = [];
  L.push("#!/usr/sbin/nft -f", "# Aude Shield 에이전트가 만든 파일 (직접 고치지 마세요)");
  L.push("table inet aude_shield", "delete table inet aude_shield", "table ip aude_nat", "delete table ip aude_nat");

  L.push("table inet aude_shield {");
  L.push("  set ban { type ipv4_addr; flags timeout; size 262144; }");
  L.push(`  set gblock { type ipv4_addr; flags interval;${elems(cfg.globalBlock)} }`);
  const usedPorts = new Set<string>();
  cfg.services.forEach((s, i) => {
    L.push(`  set s${i}_block { type ipv4_addr; flags interval;${elems(s.block)} }`);
    L.push(`  set s${i}_allow { type ipv4_addr; flags interval;${elems(s.allow)} }`);
    const geoBlock = s.blockCountries.flatMap((c) => geo[c.toUpperCase()] ?? []);
    const geoAllow = s.allowCountries.flatMap((c) => geo[c.toUpperCase()] ?? []);
    L.push(`  set s${i}_geoblock { type ipv4_addr; flags interval; auto-merge;${elems(geoBlock)} }`);
    L.push(`  set s${i}_geoallow { type ipv4_addr; flags interval; auto-merge;${elems(geoAllow)} }`);
    L.push(`  set s${i}_over { type ipv4_addr; flags dynamic, timeout; timeout 2m; size 65536; }`);
    L.push(`  set s${i}_new { type ipv4_addr; flags dynamic, timeout; timeout 10s; size 65536; }`);
    L.push(`  set s${i}_conn { type ipv4_addr; flags dynamic; size 65536; }`);
    L.push(`  set s${i}_udp { type ipv4_addr; flags dynamic, timeout; timeout 10s; size 65536; }`);
  });

  // 1) 연결 추적 전: 버릴 것은 일찍 버린다
  L.push("  chain raw {", "    type filter hook prerouting priority -300; policy accept;");
  L.push("    ip saddr @ban counter drop", "    ip saddr @gblock counter drop");
  cfg.services.forEach((s, i) => {
    const tcp = s.ports.filter((p) => p.proto !== "udp").map((p) => p.publicPort).filter((p) => !usedPorts.has(`t${p}`));
    const udp = s.ports.filter((p) => p.proto !== "tcp").map((p) => p.publicPort).filter((p) => !usedPorts.has(`u${p}`));
    tcp.forEach((p) => usedPorts.add(`t${p}`)); udp.forEach((p) => usedPorts.add(`u${p}`));
    const match = [tcp.length && `tcp dport ${portList(tcp)}`, udp.length && `udp dport ${portList(udp)}`].filter(Boolean) as string[];
    for (const m of match) {
      L.push(`    ${m} ip saddr @s${i}_allow accept`);
      if (s.private) { L.push(`    ${m} counter drop`); continue; } // DB 등: 허용 목록만
      L.push(`    ${m} ip saddr @s${i}_block counter drop`);
      if (s.allowCountries.length) L.push(`    ${m} ip saddr != @s${i}_geoallow counter drop`);
      if (s.blockCountries.length) L.push(`    ${m} ip saddr @s${i}_geoblock counter drop`);
    }
  });
  L.push("  }");

  // 2) 한도: 새 연결 속도 · 동시 연결 · UDP 패킷
  L.push("  chain limits {", "    type filter hook prerouting priority -150; policy accept;");
  L.push("    ct state invalid counter drop");
  L.push("    tcp flags & (fin|syn|rst|ack) != syn ct state new counter drop");
  cfg.services.forEach((s, i) => {
    if (s.private) return;
    const tcp = s.ports.filter((p) => p.proto !== "udp").map((p) => p.publicPort);
    const udp = s.ports.filter((p) => p.proto !== "tcp").map((p) => p.publicPort);
    if (tcp.length) {
      const t = `tcp dport ${portList(tcp)}`;
      L.push(`    ${t} ct state new add @s${i}_new { ip saddr limit rate over ${s.newConnPerSec}/second burst ${s.newConnPerSec * 2} packets } add @s${i}_over { ip saddr } counter drop`);
      L.push(`    ${t} ct state new add @s${i}_conn { ip saddr ct count over ${s.connPerIp} } add @s${i}_over { ip saddr } counter drop`);
    }
    if (udp.length) {
      L.push(`    udp dport ${portList(udp)} add @s${i}_udp { ip saddr limit rate over ${s.udpPps}/second burst ${s.udpPps} packets } add @s${i}_over { ip saddr } counter drop`);
    }
  });
  L.push("  }");
  L.push("}");

  // 3) 집 서버로 넘기기
  L.push("table ip aude_nat {");
  L.push("  chain pre {", "    type nat hook prerouting priority -100; policy accept;");
  const seen = new Set<string>();
  const targets = new Set<string>();
  for (const s of cfg.services) for (const p of s.ports) {
    for (const proto of p.proto === "both" ? ["tcp", "udp"] : [p.proto]) {
      const k = `${proto}${p.publicPort}`;
      if (seen.has(k) || !v4(p.target)) continue;
      seen.add(k); targets.add(p.target);
      L.push(`    ${proto} dport ${p.publicPort} dnat to ${p.target}:${p.targetPort}`);
    }
  }
  L.push("  }");
  L.push("  chain post {", "    type nat hook postrouting priority 100; policy accept;");
  for (const ip of targets) L.push(`    ip daddr ${ip} masquerade`);
  L.push("  }");
  L.push("}");
  return L.join("\n") + "\n";
}
