import { NextResponse, type NextRequest } from "next/server";
import { katWebhookOk } from "@aude/core/kat";
import { markKatVerified } from "@aude/core/phone";

/** 코리아AI텔 웹훅: verification.verified · failed · expired (form-urlencoded, X-Signature) */
export async function POST(req: NextRequest) {
  const form = await req.formData().catch(() => null);
  if (!form) return new NextResponse(null, { status: 400 });
  const params: Record<string, string> = {};
  form.forEach((v, k) => { if (typeof v === "string") params[k] = v; });
  if (!katWebhookOk(params, req.headers.get("x-signature"))) return new NextResponse("forbidden", { status: 403 });
  if (params.Event === "verification.verified" && params.VerificationId) await markKatVerified(params.VerificationId);
  return new NextResponse(null, { status: 204 });
}
