// 게이트웨이 상태: 초당 패킷 · 대역폭 · 연결 수 · CPU · 메모리 (/proc 만 읽음)
import { readFile } from "node:fs/promises";

let prev: { at: number; rxB: number; txB: number; rxP: number; txP: number; idle: number; total: number } | null = null;

async function iface(name?: string) {
  if (name) return name;
  const route = await readFile("/proc/net/route", "utf8").catch(() => "");
  return route.split("\n").slice(1).map((l) => l.split(/\s+/)).find((c) => c[1] === "00000000")?.[0] ?? "eth0";
}

export async function sampleStats(want?: string) {
  const dev = await iface(want);
  const net = await readFile("/proc/net/dev", "utf8").catch(() => "");
  const row = net.split("\n").find((l) => l.trim().startsWith(`${dev}:`));
  const c = row ? row.split(":")[1]!.trim().split(/\s+/).map(Number) : [];
  const rxB = c[0] ?? 0, rxP = c[1] ?? 0, txB = c[8] ?? 0, txP = c[9] ?? 0;
  const cpuLine = (await readFile("/proc/stat", "utf8").catch(() => "cpu 0 0 0 0")).split("\n")[0]!.split(/\s+/).slice(1).map(Number);
  const idle = (cpuLine[3] ?? 0) + (cpuLine[4] ?? 0), total = cpuLine.reduce((a, b) => a + (b || 0), 0);
  const mem = await readFile("/proc/meminfo", "utf8").catch(() => "");
  const kb = (k: string) => Number(new RegExp(`^${k}:\\s+(\\d+)`, "m").exec(mem)?.[1] ?? 0);
  const conns = Number((await readFile("/proc/sys/net/netfilter/nf_conntrack_count", "utf8").catch(() => "0")).trim()) || 0;
  const now = Date.now();
  const p = prev;
  prev = { at: now, rxB, txB, rxP, txP, idle, total };
  const sec = p ? Math.max(1, (now - p.at) / 1000) : 1;
  return {
    ppsIn: p ? Math.round((rxP - p.rxP) / sec) : 0,
    ppsOut: p ? Math.round((txP - p.txP) / sec) : 0,
    bpsIn: p ? Math.round(((rxB - p.rxB) * 8) / sec) : 0,
    bpsOut: p ? Math.round(((txB - p.txB) * 8) / sec) : 0,
    conns,
    cpu: p && total > p.total ? Math.round((1 - (idle - p.idle) / (total - p.total)) * 100) : 0,
    memPct: kb("MemTotal") ? Math.round((1 - kb("MemAvailable") / kb("MemTotal")) * 100) : 0,
  };
}
