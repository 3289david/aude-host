"use client";
import { useState } from "react";
import { Copy } from "@/components/ui";

const CODE = {
  JavaScript: `import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";

const s3 = new S3Client({
  endpoint: "https://s3.audest.kr",
  region: "auto",
  forcePathStyle: true,
});

await s3.send(new PutObjectCommand({
  Bucket: "my-files", Key: "hello.txt", Body: "안녕하세요",
}));`,
  Python: `import boto3
from botocore.config import Config

s3 = boto3.client("s3",
    endpoint_url="https://s3.audest.kr",
    region_name="auto",
    config=Config(s3={"addressing_style": "path"}))

s3.upload_file("photo.png", "my-files", "photo.png")`,
  "AWS CLI": `aws configure set endpoint_url https://s3.audest.kr
aws configure set region auto

aws s3 cp photo.png s3://my-files/
aws s3 sync ./public s3://my-files/public`,
  rclone: `[audest]
type = s3
provider = Other
endpoint = https://s3.audest.kr
region = auto
force_path_style = true`,
} as const;
/** 언어를 골라 보는 예제 */
export function Samples() {
  const [on, setOn] = useState<keyof typeof CODE>("JavaScript");
  return (
    <div className="reveal mx-auto mt-10 max-w-3xl overflow-hidden rounded-3xl border border-white/10 bg-[#0b0c14] shadow-[0_40px_100px_-40px_rgba(139,107,255,.55)]">
      <div className="flex items-center justify-between gap-3 border-b border-white/10 px-3 py-2.5">
        <div role="tablist" aria-label="언어" className="no-bar flex gap-1 overflow-x-auto">{(Object.keys(CODE) as (keyof typeof CODE)[]).map((k) => <button key={k} role="tab" aria-selected={on === k} onClick={() => setOn(k)} className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold transition ${on === k ? "bg-white text-[#05060a]" : "text-muted hover:text-white"}`}>{k}</button>)}</div>
        <span className="pr-3"><Copy text={CODE[on]} /></span>
      </div>
      <pre className="min-h-[18.5rem] overflow-x-auto p-6 font-mono text-[13px] leading-relaxed text-white/85">{CODE[on]}</pre>
    </div>
  );
}
