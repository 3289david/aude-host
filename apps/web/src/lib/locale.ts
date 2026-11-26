import "server-only";
import { cookies } from "next/headers";
import type { Locale } from "./i18n";

export async function getLocale(): Promise<Locale> {
  const v = (await cookies()).get("aude_locale")?.value;
  return v === "en" ? "en" : "ko";
}
