// 가상화폐 결제: 환율 조회, 고유 금액 결제 요청 생성, 체인별 입금 감지
import { db, t, eq, and, inArray } from "@aude/db";
import { markPaid } from "./billing";
import { notify } from "./discord";
import { systemLog } from "./activity";

export type Asset = "USDT_TRC20" | "USDT_SOL" | "BTC" | "LTC" | "TRX" | "SOL";

export const ASSETS: Record<Asset, { label: string; coingecko: string; decimals: number; minConf: number }> = {
  USDT_TRC20: { label: "USDT (TRC20)", coingecko: "tether", decimals: 6, minConf: 1 },
  USDT_SOL: { label: "USDT (Solana)", coingecko: "tether", decimals: 6, minConf: 1 },
  BTC: { label: "Bitcoin", coingecko: "bitcoin", decimals: 8, minConf: 1 },
  LTC: { label: "Litecoin", coingecko: "litecoin", decimals: 8, minConf: 2 },
  TRX: { label: "TRON", coingecko: "tron", decimals: 6, minConf: 1 },
  SOL: { label: "Solana", coingecko: "solana", decimals: 9, minConf: 1 },
};

const USDT_TRC20_CONTRACT = "TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t";
const USDT_SOL_MINT = "Es9vMFrzaCERmJfrF4H2FYD4KQNdPeaP78ovDXGU7j6Y";
const PAYMENT_TTL_MIN = 60;

let rateCache: { at: number; rates: Record<string, number> } | null = null;

/** CoinGecko KRW 시세 (60초 캐시) */
export async function getKrwRates(): Promise<Record<Asset, number>> {
  if (!rateCache || Date.now() - rateCache.at > 60_000) {
    const ids = [...new Set(Object.values(ASSETS).map((a) => a.coingecko))].join(",");
    const res = await fetch(`https://api.coingecko.com/api/v3/simple/price?ids=${ids}&vs_currencies=krw`, {
      headers: process.env.COINGECKO_API_KEY ? { "x-cg-demo-api-key": process.env.COINGECKO_API_KEY } : {},
    });
    if (!res.ok) throw new Error(`환율 조회 실패: ${res.status}`);
    const data = (await res.json()) as Record<string, { krw: number }>;
    rateCache = { at: Date.now(), rates: Object.fromEntries(Object.entries(data).map(([k, v]) => [k, v.krw])) };
  }
  const out = {} as Record<Asset, number>;
  for (const [asset, meta] of Object.entries(ASSETS) as [Asset, (typeof ASSETS)[Asset]][]) {
    const r = rateCache.rates[meta.coingecko];
    if (!r) throw new Error(`${asset} 시세 없음`);
    out[asset] = r;
  }
  return out;
}

/** 주문에 대한 결제 요청 생성. 같은 주소의 대기 결제와 금액이 겹치지 않도록 끝자리를 조정한다. */
export async function createCryptoPayment(orderId: string, asset: Asset) {
  const order = await db.query.orders.findFirst({ where: eq(t.orders.id, orderId) });
  if (!order || order.status !== "PENDING" || order.method !== "CRYPTO") throw new Error("가상화폐 결제 대기 주문이 아닙니다.");
  const wallet = await db.query.cryptoWallets.findFirst({ where: and(eq(t.cryptoWallets.asset, asset), eq(t.cryptoWallets.active, true)) });
  if (!wallet) throw new Error("해당 코인은 현재 결제를 받지 않습니다.");
  const existing = await db.query.cryptoPayments.findFirst({ where: eq(t.cryptoPayments.orderId, orderId) });
  if (existing && existing.status === "AWAITING" && existing.asset === asset && existing.expiresAt > new Date()) return existing;
  if (existing) await db.delete(t.cryptoPayments).where(eq(t.cryptoPayments.id, existing.id));

  const rate = (await getKrwRates())[asset];
  const dec = ASSETS[asset].decimals;
  const precision = Math.min(dec, asset.startsWith("USDT") ? 4 : 6);
  const base = order.amountKrw / rate;
  const awaiting = await db.select({ a: t.cryptoPayments.amountCrypto }).from(t.cryptoPayments)
    .where(and(eq(t.cryptoPayments.asset, asset), eq(t.cryptoPayments.status, "AWAITING")));
  const taken = new Set(awaiting.map((r) => Number(r.a).toFixed(precision)));
  const step = 10 ** -precision;
  let amount = Math.ceil(base / step) * step;
  for (let i = 1; taken.has(amount.toFixed(precision)) && i < 5000; i++) amount = Math.ceil(base / step) * step + i * step;

  const [row] = await db.insert(t.cryptoPayments).values({
    orderId, asset, address: wallet.address,
    amountCrypto: amount.toFixed(precision),
    rateKrw: rate.toFixed(4),
    expiresAt: new Date(Date.now() + PAYMENT_TTL_MIN * 60_000),
  }).returning();
  return row!;
}

type Incoming = { txHash: string; amount: number; time: number; confirmed: boolean };

async function getJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`${url} ${res.status}`);
  return (await res.json()) as T;
}

function tronHeaders(): Record<string, string> {
  return process.env.TRONGRID_API_KEY ? { "TRON-PRO-API-KEY": process.env.TRONGRID_API_KEY } : {};
}

const fetchers: Record<Asset, (address: string, sinceMs: number) => Promise<Incoming[]>> = {
  async USDT_TRC20(address, since) {
    const r = await getJson<{ data: { transaction_id: string; to: string; value: string; block_timestamp: number; token_info: { address: string; decimals: number } }[] }>(
      `https://api.trongrid.io/v1/accounts/${address}/transactions/trc20?only_to=true&limit=50&contract_address=${USDT_TRC20_CONTRACT}&min_timestamp=${since}`,
      { headers: tronHeaders() },
    );
    return r.data.filter((x) => x.to === address).map((x) => ({ txHash: x.transaction_id, amount: Number(x.value) / 10 ** x.token_info.decimals, time: x.block_timestamp, confirmed: true }));
  },
  async TRX(address, since) {
    const r = await getJson<{ data: { txID: string; block_timestamp: number; ret?: { contractRet: string }[]; raw_data: { contract: { type: string; parameter: { value: { amount?: number; to_address?: string } } }[] } }[] }>(
      `https://api.trongrid.io/v1/accounts/${address}/transactions?only_to=true&limit=50&min_timestamp=${since}`,
      { headers: tronHeaders() },
    );
    return r.data
      .filter((x) => x.raw_data.contract[0]?.type === "TransferContract" && x.ret?.[0]?.contractRet === "SUCCESS")
      .map((x) => ({ txHash: x.txID, amount: (x.raw_data.contract[0]!.parameter.value.amount ?? 0) / 1e6, time: x.block_timestamp, confirmed: true }));
  },
  async BTC(address, since) {
    return mempoolLike("https://mempool.space/api", address, since);
  },
  async LTC(address, since) {
    return mempoolLike("https://litecoinspace.org/api", address, since);
  },
  async SOL(address, since) {
    return solanaIncoming(address, since, null);
  },
  async USDT_SOL(address, since) {
    return solanaIncoming(address, since, USDT_SOL_MINT);
  },
};

async function mempoolLike(api: string, address: string, since: number): Promise<Incoming[]> {
  const txs = await getJson<{ txid: string; status: { confirmed: boolean; block_time?: number }; vout: { scriptpubkey_address?: string; value: number }[] }[]>(`${api}/address/${address}/txs`);
  return txs
    .map((tx) => ({
      txHash: tx.txid,
      amount: tx.vout.filter((v) => v.scriptpubkey_address === address).reduce((s, v) => s + v.value, 0) / 1e8,
      time: (tx.status.block_time ?? Date.now() / 1000) * 1000,
      confirmed: tx.status.confirmed,
    }))
    .filter((x) => x.amount > 0 && x.time >= since);
}

async function solRpc<T>(method: string, params: unknown[]): Promise<T> {
  const r = await getJson<{ result: T; error?: { message: string } }>(process.env.SOLANA_RPC_URL ?? "https://api.mainnet-beta.solana.com", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  if (r.error) throw new Error(r.error.message);
  return r.result;
}

type SolTx = {
  meta: { err: unknown; preBalances: number[]; postBalances: number[]; preTokenBalances?: TokBal[]; postTokenBalances?: TokBal[] } | null;
  transaction: { message: { accountKeys: { pubkey: string }[] } };
  blockTime: number | null;
};
type TokBal = { accountIndex: number; mint: string; owner?: string; uiTokenAmount: { uiAmount: number | null } };

async function solanaIncoming(address: string, since: number, mint: string | null): Promise<Incoming[]> {
  // SPL 토큰은 연결 토큰 계정(ATA)으로 들어오지만, getSignaturesForAddress 는 소유자 주소 기준으로도 해당 트랜잭션을 반환한다.
  const sigs = await solRpc<{ signature: string; blockTime: number | null; err: unknown; confirmationStatus: string }[]>("getSignaturesForAddress", [address, { limit: 40 }]);
  const out: Incoming[] = [];
  for (const s of sigs) {
    if (s.err || !s.blockTime || s.blockTime * 1000 < since) continue;
    const tx = await solRpc<SolTx | null>("getTransaction", [s.signature, { encoding: "jsonParsed", maxSupportedTransactionVersion: 0, commitment: "confirmed" }]);
    if (!tx?.meta || tx.meta.err) continue;
    let amount = 0;
    if (mint) {
      const pre = tx.meta.preTokenBalances?.find((b) => b.mint === mint && b.owner === address)?.uiTokenAmount.uiAmount ?? 0;
      const post = tx.meta.postTokenBalances?.find((b) => b.mint === mint && b.owner === address)?.uiTokenAmount.uiAmount ?? 0;
      amount = post - pre;
    } else {
      const idx = tx.transaction.message.accountKeys.findIndex((k) => k.pubkey === address);
      if (idx >= 0) amount = (tx.meta.postBalances[idx]! - tx.meta.preBalances[idx]!) / 1e9;
    }
    if (amount > 0) out.push({ txHash: s.signature, amount, time: s.blockTime * 1000, confirmed: s.confirmationStatus === "finalized" || s.confirmationStatus === "confirmed" });
  }
  return out;
}

/** 워커에서 주기적으로 호출: 대기 결제 감지/확정/만료 */
export async function scanCryptoPayments() {
  const pending = await db.select().from(t.cryptoPayments).where(inArray(t.cryptoPayments.status, ["AWAITING", "DETECTED"]));
  const byAsset = new Map<Asset, typeof pending>();
  for (const p of pending) byAsset.set(p.asset, [...(byAsset.get(p.asset) ?? []), p]);

  for (const [asset, list] of byAsset) {
    const since = Math.min(...list.map((p) => p.createdAt.getTime())) - 60_000;
    let incoming: Incoming[];
    try {
      incoming = await fetchers[asset](list[0]!.address, since);
    } catch (e) {
      await systemLog("warn", "crypto", `${asset} 조회 실패`, { e: String(e) });
      continue;
    }
    const usedHashes = new Set(
      (await db.select({ h: t.cryptoPayments.txHash }).from(t.cryptoPayments).where(inArray(t.cryptoPayments.txHash, incoming.map((i) => i.txHash).concat("__none__")))).map((r) => r.h),
    );
    for (const p of list) {
      const want = Number(p.amountCrypto);
      const tol = 10 ** -Math.min(ASSETS[asset].decimals, 8);
      const tx = incoming.find((i) => !usedHashes.has(i.txHash) && i.time >= p.createdAt.getTime() - 60_000 && Math.abs(i.amount - want) <= tol);
      if (tx) {
        usedHashes.add(tx.txHash);
        if (tx.confirmed) {
          await db.update(t.cryptoPayments).set({ status: "CONFIRMED", txHash: tx.txHash, receivedAmount: tx.amount.toString(), confirmations: 1 }).where(eq(t.cryptoPayments.id, p.id));
          await markPaid(p.orderId, `crypto:${asset}`);
        } else {
          await db.update(t.cryptoPayments).set({ status: "DETECTED", txHash: tx.txHash, receivedAmount: tx.amount.toString() }).where(eq(t.cryptoPayments.id, p.id));
        }
        continue;
      }
      // 금액이 다른 입금이 대기 시간 안에 들어오면 관리자 검수로 넘김
      const near = incoming.find((i) => !usedHashes.has(i.txHash) && i.time >= p.createdAt.getTime() && i.time <= p.expiresAt.getTime() && Math.abs(i.amount - want) / want < 0.05);
      if (near && p.expiresAt < new Date()) {
        usedHashes.add(near.txHash);
        await db.update(t.cryptoPayments).set({ status: "REVIEW", txHash: near.txHash, receivedAmount: near.amount.toString() }).where(eq(t.cryptoPayments.id, p.id));
        await notify("payment", "가상화폐 결제 검수 필요", `${asset} 요청 ${want} / 수신 ${near.amount}`, [{ name: "주문", value: p.orderId }]);
        continue;
      }
      if (p.status === "AWAITING" && p.expiresAt < new Date(Date.now() - 30 * 60_000)) {
        await db.update(t.cryptoPayments).set({ status: "EXPIRED" }).where(eq(t.cryptoPayments.id, p.id));
      }
    }
  }
}

export async function adminApproveCrypto(paymentId: string) {
  const p = await db.query.cryptoPayments.findFirst({ where: eq(t.cryptoPayments.id, paymentId) });
  if (!p) throw new Error("결제 없음");
  await db.update(t.cryptoPayments).set({ status: "CONFIRMED" }).where(eq(t.cryptoPayments.id, paymentId));
  return markPaid(p.orderId, "crypto:manual");
}

export async function adminRejectCrypto(paymentId: string) {
  await db.update(t.cryptoPayments).set({ status: "REJECTED" }).where(eq(t.cryptoPayments.id, paymentId));
}
