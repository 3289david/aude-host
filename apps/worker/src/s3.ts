// S3 호환 저장소 서버 (s3.audest.kr). 큰 파일을 오래 주고받아서 다른 작업과 따로 돌린다
import { startS3 } from "@aude/core/s3/server";

const s = startS3();
process.on("unhandledRejection", (e) => console.error("[s3] unhandled", e));
for (const x of ["SIGTERM", "SIGINT"] as const) process.on(x, () => { s.close(); process.exit(0); });
