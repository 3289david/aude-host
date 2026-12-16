/** 프로그램마다 붙여 넣을 설정과 예제 */
export const TOOLS = ["AWS CLI", "JavaScript", "Python", "rclone", "Cyberduck"] as const;
export function guide(t: (typeof TOOLS)[number], url: string, ak: string, sk: string, bucket = "my-files") {
  switch (t) {
    case "AWS CLI": return `aws configure set aws_access_key_id ${ak}\naws configure set aws_secret_access_key ${sk}\naws configure set region auto\naws configure set endpoint_url ${url}\n\naws s3 cp photo.png s3://${bucket}/\naws s3 ls s3://${bucket}/`;
    case "JavaScript": return `import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";\n\nconst s3 = new S3Client({\n  endpoint: "${url}",\n  region: "auto",\n  forcePathStyle: true,\n  credentials: { accessKeyId: "${ak}", secretAccessKey: "${sk}" },\n});\n\nawait s3.send(new PutObjectCommand({ Bucket: "${bucket}", Key: "hello.txt", Body: "안녕하세요" }));`;
    case "Python": return `import boto3\nfrom botocore.config import Config\n\ns3 = boto3.client("s3",\n    endpoint_url="${url}",\n    region_name="auto",\n    aws_access_key_id="${ak}",\n    aws_secret_access_key="${sk}",\n    config=Config(s3={"addressing_style": "path"}))\n\ns3.upload_file("photo.png", "${bucket}", "photo.png")`;
    case "rclone": return `[audest]\ntype = s3\nprovider = Other\nendpoint = ${url}\nregion = auto\nforce_path_style = true\naccess_key_id = ${ak}\nsecret_access_key = ${sk}\n\n# rclone copy ./files audest:${bucket}`;
    case "Cyberduck": return `프로토콜   Amazon S3 (path style)\n서버       ${new URL(url).host}\n키 ID      ${ak}\n비밀 키    ${sk}`;
  }
}
