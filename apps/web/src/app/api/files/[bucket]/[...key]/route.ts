import { route, rateLimit } from "@/lib/http";
import { clientIp } from "@/lib/session";
import { sendFile } from "@/lib/cloudHttp";

/** 공개 저장소의 파일 (api.audest.kr/files/저장소/파일) */
export const GET = route<{ bucket: string; key: string[] }>(async (_req, { bucket, key }) => { await rateLimit(`files:${await clientIp()}`, 1200, 60); return sendFile(null, bucket, key.join("/")); });
