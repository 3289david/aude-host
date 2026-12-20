import { NextResponse } from "next/server";

/** 예전 주소: 새 내보내기로 */
export const GET = (req: Request) => NextResponse.redirect(new URL(new URL(req.url).pathname.replace(/\/csv$/, "/export?format=csv"), req.url), 308);
