import { poolPrices, POOL_LIMITS } from "@aude/core/pools";
import { route } from "@/lib/http";

export const GET = route(async () => ({ prices: poolPrices(), limits: POOL_LIMITS }));
