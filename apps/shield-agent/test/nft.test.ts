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
  assert.match(out, /ip daddr 10\.66\.0\.1 masquerade/);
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
