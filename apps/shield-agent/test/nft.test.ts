import { test } from "node:test";
import assert from "node:assert/strict";
import { buildRuleset } from "../src/nft";

const svc = (over: Partial<Parameters<typeof buildRuleset>[0]["services"][number]> = {}) => ({
  serverId: "s1", profile: "game", private: false,
  ports: [{ proto: "both" as const, publicPort: 25565, target: "10.66.0.1", targetPort: 25565, game: "java" }],
  connPerIp: 8, newConnPerSec: 4, udpPps: 600, underAttack: false, autoBan: true, autoBanMinutes: 30,
  blockCountries: [], allowCountries: [], allow: [], block: ["1.2.3.4"], ...over,
});

test("게임 포트: 차단 · 한도 · DNAT 규칙이 들어간다", () => {
  const out = buildRuleset({ emergency: false, services: [svc()], globalBlock: ["9.9.9.0/24"] }, {});
  assert.match(out, /set gblock \{ type ipv4_addr; flags interval; elements = \{ 9\.9\.9\.0\/24 \} \}/);
  assert.match(out, /set s0_block .* elements = \{ 1\.2\.3\.4 \}/);
  assert.match(out, /tcp dport \{ 25565 \} ct state new add @s0_new \{ ip saddr limit rate over 4\/second burst 8 packets \}/);
  assert.match(out, /ct count over 8/);
  assert.match(out, /udp dport \{ 25565 \} add @s0_udp \{ ip saddr limit rate over 600\/second/);
  assert.match(out, /tcp dport 25565 dnat to 10\.66\.0\.1:25565/);
  assert.match(out, /udp dport 25565 dnat to 10\.66\.0\.1:25565/);
  // 출발지는 그대로 (집 서버가 진짜 IP 를 본다)
  assert.doesNotMatch(out, /masquerade/);
});

test("DB(비공개): 허용 목록이 아니면 버린다", () => {
  const out = buildRuleset({ emergency: false, services: [svc({ private: true, allow: ["5.5.5.5"], ports: [{ proto: "tcp", publicPort: 5432, target: "10.66.0.1", targetPort: 5432 }] })], globalBlock: [] }, {});
  assert.match(out, /tcp dport \{ 5432 \} ip saddr @s0_allow accept/);
  assert.match(out, /tcp dport \{ 5432 \} counter drop/);
  assert.doesNotMatch(out, /add @s0_new/);
});

test("나라 차단: 목록 파일이 있으면 세트에 넣는다", () => {
  const out = buildRuleset({ emergency: false, services: [svc({ blockCountries: ["CN"] })], globalBlock: [] }, { CN: ["1.0.1.0/24"] });
  assert.match(out, /set s0_geoblock .* elements = \{ 1\.0\.1\.0\/24 \}/);
  assert.match(out, /ip saddr @s0_geoblock counter drop/);
});

test("원본 주소를 게이트웨이마다 바꿀 수 있다", () => {
  const out = buildRuleset({ emergency: false, services: [svc()], globalBlock: [] }, {}, { origin: "10.66.2.1" });
  assert.match(out, /tcp dport 25565 dnat to 10\.66\.2\.1:25565/);
  assert.doesNotMatch(out, /10\.66\.0\.1/);
});

test("마인크래프트 TCP 는 mc-shield 가 받고, UDP 와 다른 포트는 그대로 넘긴다", () => {
  const ports = [{ proto: "both" as const, publicPort: 30001, target: "10.66.0.1", targetPort: 30001, game: "java" }, { proto: "both" as const, publicPort: 30002, target: "10.66.0.1", targetPort: 30002 }];
  const out = buildRuleset({ emergency: false, services: [svc({ ports })], globalBlock: [] }, {}, { mcLocal: true });
  assert.doesNotMatch(out, /tcp dport 30001 dnat/);
  assert.match(out, /udp dport 30001 dnat to 10\.66\.0\.1:30001/);
  assert.match(out, /tcp dport 30002 dnat to 10\.66\.0\.1:30002/);
  // 한도는 mc-shield 로 가는 포트에도 걸린다
  assert.match(out, /tcp dport \{ 30001, 30002 \} ct state new add @s0_new/);
});

test("IPv6 는 서비스 포트로 받지 않는다", () => {
  const out = buildRuleset({ emergency: false, services: [svc()], globalBlock: [] }, {});
  assert.match(out, /meta nfproto ipv6 tcp dport \{ 25565 \} counter drop/);
  assert.match(out, /meta nfproto ipv6 udp dport \{ 25565 \} counter drop/);
});

test("예전 방식(masquerade)도 켤 수 있다", () => {
  const out = buildRuleset({ emergency: false, services: [svc()], globalBlock: [] }, {}, { masquerade: true });
  assert.match(out, /ip daddr 10\.66\.0\.1 masquerade/);
});

test("시스템 SSH 22: 게이트웨이가 22 를 직접 쓰면 넘기지 않고, 옮겼으면 넘긴다", () => {
  const sys = svc({ serverId: "", profile: "ssh", block: [], ports: [{ proto: "tcp", publicPort: 22, target: "10.66.0.1", targetPort: 22 }, { proto: "tcp", publicPort: 2022, target: "10.66.0.1", targetPort: 2022 }] });
  const cfg = { emergency: false, services: [sys], globalBlock: [] };
  const busy = buildRuleset(cfg, {}, { localTcp: [22] });
  assert.doesNotMatch(busy, /tcp dport 22 dnat/);
  assert.match(busy, /tcp dport 2022 dnat to 10\.66\.0\.1:2022/);
  const moved = buildRuleset(cfg, {}, { localTcp: [2222] });
  assert.match(moved, /tcp dport 22 dnat to 10\.66\.0\.1:22/);
});

test("손님 서버 포트는 게이트웨이 포트와 겹쳐도 그대로 넘긴다", () => {
  const out = buildRuleset({ emergency: false, services: [svc({ ports: [{ proto: "tcp", publicPort: 22, target: "10.66.0.1", targetPort: 22 }] })], globalBlock: [] }, {}, { localTcp: [22] });
  assert.match(out, /tcp dport 22 dnat/);
});
