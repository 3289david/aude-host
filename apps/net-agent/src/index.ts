// Audest IPv6 노드 에이전트 (aude-net)
// 1분마다 패널에서 이 노드의 IPv6 설정을 받아 맞추고, 주소별 트래픽을 보고한다.
//  - 라우팅: 맡은 대역은 unreachable 로 두고(받지 않은 주소로 오는 패킷은 버림), 연결마다 /64 를 WireGuard 로 보낸다
//  - nftables: 서버 주소 ↔ 컨테이너 주소 (DNAT · SNAT), 주소별 방화벽, 트래픽 세기
//  - LXC: 주소를 컨테이너에 바로 붙인다 (routed NIC)
//  - BGP: BIRD 로 대역을 알린다 (BGP_* 설정이 있을 때)
// 설정 파일: /etc/aude/net.env  (설치: scripts/node/install-net-agent.sh)
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createHmac } from "node:crypto";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { renderNft, renderBird, renderWgPeers, publishedPorts, type Desired, type Bound, type Env } from "./render";

const run = promisify(execFile);
const E = process.env;
const PANEL = (E.PANEL_URL ?? "").replace(/\/$/, "");
const NODE_ID = E.NODE_ID ?? "";
const SECRET = E.AGENT_SECRET ?? "";
const STATE_DIR = E.STATE_DIR ?? "/var/lib/aude";
const BIRD_FILE = E.BIRD_FILE ?? "/etc/bird/aude.conf";
const WG_KEY = E.WG_KEY_FILE ?? "/etc/aude/wg.key";
const INTERVAL = Number(E.INTERVAL_SEC ?? 60) * 1000;
if (!PANEL || !NODE_ID || SECRET.length < 32) { console.error("PANEL_URL, NODE_ID, AGENT_SECRET(32자 이상)을 /etc/aude/net.env 에 넣어 주세요."); process.exit(1); }

const env: Env = {
  wan: E.WAN_IF ?? "eth0",
  wgIf: E.WG_IF ?? "aude-wg",
  wgPort: Number(E.WG_PORT ?? 51820),
  bgp: E.BGP_LOCAL_AS ? { localAs: E.BGP_LOCAL_AS, neighbor: E.BGP_NEIGHBOR ?? "", peerAs: E.BGP_PEER_AS ?? "", password: E.BGP_PASSWORD ?? "", multihop: Number(E.BGP_MULTIHOP ?? 2), source: E.BGP_SOURCE ?? "" } : null,
};

const sh = async (cmd: string, args: string[], input?: string) => {
  const p = run(cmd, args, { maxBuffer: 64 * 1024 * 1024 });
  if (input !== undefined) { p.child.stdin?.write(input); p.child.stdin?.end(); }
  return (await p).stdout;
};
const quiet = (cmd: string, args: string[]) => sh(cmd, args).catch(() => "");

function sign(method: string, path: string, body: string) {
  const ts = String(Math.floor(Date.now() / 1000));
  return { "x-aude-node": NODE_ID, "x-aude-ts": ts, "x-aude-sig": createHmac("sha256", SECRET).update(`${ts}.${method}.${path}.${body}`).digest("hex") };
}

async function panel<T>(method: "GET" | "POST", path: string, data?: unknown): Promise<T> {
  const body = data === undefined ? "" : JSON.stringify(data);
  const res = await fetch(`${PANEL}${path}`, { method, headers: { ...sign(method, path, body), "content-type": "application/json" }, body: body || undefined, signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`panel ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return res.json() as Promise<T>;
}

// ── 컨테이너 찾기 ──
type Inspect = { Id: string; Name: string; NetworkSettings: { Networks: Record<string, { GlobalIPv6Address: string }>; Ports: Record<string, { HostPort: string }[] | null> | null } };

async function dockerFind(ident: string): Promise<Inspect | null> {
  if (!/^[a-z0-9-]{4,64}$/.test(ident)) return null;
  const id = (await quiet("docker", ["ps", "-q", "--filter", `name=${ident}`])).split("\n")[0]?.trim();
  if (!id) return null;
  const [x] = JSON.parse(await sh("docker", ["inspect", id])) as Inspect[];
  return x ?? null;
}

async function lxcBind(name: string, addrs: string[]) {
  if (!/^aude-[a-z0-9]{1,40}$/.test(name)) return;
  const want = addrs.join(",");
  const cur = (await quiet("incus", ["config", "device", "get", name, "aude6", "ipv6.address"])).trim();
  if (cur === want) return;
  if (!want) { await quiet("incus", ["config", "device", "remove", name, "aude6"]); return; }
  if (cur) await sh("incus", ["config", "device", "set", name, "aude6", `ipv6.address=${want}`]);
  else await sh("incus", ["config", "device", "add", name, "aude6", "nic", "nictype=routed", `ipv6.address=${want}`]);
}

// ── 라우팅 ──
async function syncRoutes(d: Desired) {
  const want = new Map<string, string[]>();
  for (const p of [...d.local, ...d.tunnels.pool]) want.set(p, ["unreachable", p]);
  for (const p of d.tunnels.peers) want.set(p.cidr, [p.cidr, "dev", env.wgIf]);
  const prevFile = `${STATE_DIR}/routes.json`;
  const prev: string[] = JSON.parse(await readFile(prevFile, "utf8").catch(() => "[]"));
  for (const r of prev) if (!want.has(r)) await quiet("ip", ["-6", "route", "del", r]);
  for (const args of want.values()) await sh("ip", ["-6", "route", "replace", ...args]).catch((e) => console.error("route", args.join(" "), String(e)));
  await writeFile(prevFile, JSON.stringify([...want.keys()]));
}

// ── WireGuard ──
async function wgPublicKey(): Promise<string | null> {
  if (!(await readFile(WG_KEY, "utf8").catch(() => ""))) {
    const k = (await sh("wg", ["genkey"])).trim();
    await writeFile(WG_KEY, k + "\n", { mode: 0o600 });
  }
  return (await sh("wg", ["pubkey"], await readFile(WG_KEY, "utf8"))).trim() || null;
}

async function syncWg(d: Desired) {
  if (!d.tunnels.pool.length) return;
  if (!(await quiet("ip", ["link", "show", env.wgIf]))) await sh("ip", ["link", "add", env.wgIf, "type", "wireguard"]);
  const conf = `[Interface]\nPrivateKey = ${(await readFile(WG_KEY, "utf8")).trim()}\nListenPort = ${env.wgPort}\n\n${renderWgPeers(d)}`;
  const f = `${STATE_DIR}/wg.conf`;
  await writeFile(f, conf, { mode: 0o600 });
  await sh("wg", ["syncconf", env.wgIf, f]);
  await sh("ip", ["link", "set", env.wgIf, "up"]);
}

// ── 맞추기 ──
// 매번 다시 계산하고, 바뀐 것만 적용한다 (컨테이너가 다시 켜지면 안쪽 주소가 바뀌기 때문)
let lastNft = "";
let bound: Bound[] = [];

async function apply(d: Desired) {
  await quiet("sysctl", ["-qw", "net.ipv6.conf.all.forwarding=1"]);
  const next: Bound[] = [];
  const lxc = new Map<string, string[]>();
  for (const x of d.addresses) {
    if (!x.container) continue;
    if (x.backend === "LXC") {
      lxc.set(x.container, [...(lxc.get(x.container) ?? []), x.address]);
      next.push({ address: x.address, inner: null, main: x.main, ports: [], openServerPorts: false, rules: x.openServerPorts && !x.rules.length ? [{ action: "allow", proto: "any", ports: "any", from: "any" }] : x.rules });
      continue;
    }
    const c = await dockerFind(x.container);
    const inner = c ? Object.values(c.NetworkSettings.Networks).map((n) => n.GlobalIPv6Address).find(Boolean) : null;
    if (!c || !inner) continue; // 꺼져 있거나 도커 망에 IPv6 가 없다. 다음 차례에 다시 본다
    next.push({ address: x.address, inner, main: x.main, ports: publishedPorts(c.NetworkSettings.Ports), openServerPorts: x.openServerPorts, rules: x.rules });
  }
  for (const [name, addrs] of lxc) await lxcBind(name, addrs).catch((e) => console.error("lxc", name, String(e)));

  await syncRoutes(d);
  await syncWg(d).catch((e) => console.error("wg", String(e)));
  const nft = renderNft(env, d, next);
  if (nft !== lastNft) { await sh("nft", ["-f", "-"], nft); lastNft = nft; last.clear(); }
  bound = next;

  const bird = renderBird(env, d);
  if (bird) {
    const cur = await readFile(BIRD_FILE, "utf8").catch(() => "");
    if (cur !== bird) { await writeFile(BIRD_FILE, bird, { mode: 0o600 }); await sh("birdc", ["configure"]).catch((e) => console.error("bird", String(e))); }
  }
}

// ── 트래픽 ──
const last = new Map<string, { rx: number; tx: number }>();
const lastWg = new Map<string, { rx: number; tx: number }>();

async function counters() {
  const out: { address: string; rx: number; tx: number; conns: number }[] = [];
  const j = JSON.parse((await quiet("nft", ["-j", "list", "counters", "table", "ip6", "aude6"])) || "{\"nftables\":[]}") as { nftables: { counter?: { name: string; bytes: number } }[] };
  const by = new Map(j.nftables.filter((x) => x.counter).map((x) => [x.counter!.name, x.counter!.bytes]));
  const ct = await readFile("/proc/net/nf_conntrack", "utf8").catch(() => "");
  bound.forEach((b, n) => {
    const rx = by.get(`a${n}_rx`) ?? 0, tx = by.get(`a${n}_tx`) ?? 0;
    const p = last.get(b.address);
    // nft 를 다시 맞추면 카운터가 0부터 다시 시작한다 (그때 last 를 비운다)
    const drx = p && rx >= p.rx ? rx - p.rx : rx, dtx = p && tx >= p.tx ? tx - p.tx : tx;
    last.set(b.address, { rx, tx });
    const needle = b.inner ?? b.address;
    const conns = ct ? ct.split("\n").filter((l) => l.includes(needle)).length : 0;
    out.push({ address: b.address, rx: drx, tx: dtx, conns });
  });
  const tunnels: { publicKey: string; rx: number; tx: number; handshakeAt?: number }[] = [];
  for (const line of (await quiet("wg", ["show", env.wgIf, "dump"])).split("\n").slice(1)) {
    const f = line.split("\t");
    if (f.length < 8) continue;
    const key = f[0]!, rx = Number(f[5]), tx = Number(f[6]), hs = Number(f[4]);
    const p = lastWg.get(key);
    lastWg.set(key, { rx, tx });
    tunnels.push({ publicKey: key, rx: p && rx >= p.rx ? rx - p.rx : rx, tx: p && tx >= p.tx ? tx - p.tx : tx, ...(hs ? { handshakeAt: hs } : {}) });
  }
  return { addresses: out, tunnels };
}

async function tick() {
  let d: Desired;
  try {
    d = await panel<Desired>("GET", "/api/node/ipv6");
    await writeFile(`${STATE_DIR}/desired.json`, JSON.stringify(d));
  } catch (e) {
    console.error("설정 받기 실패, 저장해 둔 설정을 씀:", String(e));
    d = JSON.parse(await readFile(`${STATE_DIR}/desired.json`, "utf8").catch(() => "null"));
    if (!d) return;
  }
  await apply(d).catch((e) => console.error("적용 실패", String(e)));
  const pub = d.tunnels.pool.length ? await wgPublicKey().catch(() => null) : null;
  const host = E.WG_ENDPOINT_HOST;
  await panel("POST", "/api/node/ipv6", { ...(await counters()), ...(pub ? { wgPublicKey: pub } : {}), ...(pub && host ? { wgEndpoint: `${host.includes(":") && !host.startsWith("[") ? `[${host}]` : host}:${env.wgPort}` } : {}) })
    .catch((e) => console.error("보고 실패", String(e)));
}

await mkdir(STATE_DIR, { recursive: true });
for (;;) {
  await tick().catch((e) => console.error(e));
  await new Promise((r) => setTimeout(r, INTERVAL));
}
