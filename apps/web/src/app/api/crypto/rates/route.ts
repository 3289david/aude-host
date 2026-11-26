import { db, t, eq } from "@aude/db";
import { getKrwRates, ASSETS } from "@aude/core/cryptoPay";
import { route } from "@/lib/http";

export const GET = route(async () => {
  const wallets = await db.select({ asset: t.cryptoWallets.asset }).from(t.cryptoWallets).where(eq(t.cryptoWallets.active, true));
  const rates = await getKrwRates();
  return wallets.map((w) => ({ asset: w.asset, label: ASSETS[w.asset].label, krw: rates[w.asset] }));
});
