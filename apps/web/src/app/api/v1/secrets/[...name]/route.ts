import { readSecret } from "@aude/core/cloud";
import { route } from "@/lib/http";
import { keyUser, run } from "@/lib/cloudHttp";

export const GET = route<{ name: string[] }>(async (req, { name }) => { const u = await keyUser(req, "secrets"); return run(() => readSecret(u, name.join("/"))); });
