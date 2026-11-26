import { PRODUCT_LINES } from "@aude/core/catalog";
import { route } from "@/lib/http";

export const GET = route(async () => PRODUCT_LINES);
