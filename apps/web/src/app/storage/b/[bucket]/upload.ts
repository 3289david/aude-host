import { api } from "@/lib/api";

const MB = 1048576, PART = 32 * MB;
/** 서명한 주소로 보내기 (진행률 포함). 끊기면 세 번까지 다시 */
function send(url: string, body: Blob, type: string | null, onProgress: (n: number) => void, signal: AbortSignal): Promise<string> {
  const once = () => new Promise<string>((ok, no) => {
    const x = new XMLHttpRequest(), stop = () => x.abort(); x.open("PUT", url); if (type) x.setRequestHeader("content-type", type);
    x.upload.onprogress = (e) => onProgress(e.loaded); x.onload = () => (x.status === 200 ? ok(x.getResponseHeader("etag") ?? "") : no(new Error(/<Message>([^<]*)/.exec(x.responseText)?.[1] ?? "올리지 못했어요."))); x.onerror = () => no(new Error("연결이 끊겼어요.")); x.onabort = () => no(new DOMException("", "AbortError")); signal.addEventListener("abort", stop, { once: true }); x.send(body);
  });
  return once().catch(async (e) => { for (let i = 1; i < 3 && e.message === "연결이 끊겼어요."; i++) { await new Promise((r) => setTimeout(r, 1000 * i)); try { return await once(); } catch (x) { e = x; } } throw e; });
}
/** 작은 파일은 한 번에, 큰 파일은 나눠서 세 조각을 함께. 조각은 1만 개까지라 아주 큰 파일은 조각도 키운다 */
export async function upload(bucket: string, key: string, f: File, onProgress: (ratio: number) => void, signal: AbortSignal) {
  const act = <T,>(b: Record<string, unknown>) => api<T>("/api/storage", { body: { bucket, key, ...b } }), type = f.type || "application/octet-stream";
  if (f.size <= PART) { const { url } = await act<{ url: string }>({ do: "put" }); await send(url, f, type, (n) => onProgress(f.size ? n / f.size : 1), signal); return; }
  const { uploadId } = await act<{ uploadId: string }>({ do: "start", type }), part = Math.max(PART, Math.ceil(f.size / 10_000 / MB) * MB), total = Math.ceil(f.size / part), done = new Array<number>(total).fill(0), parts: { n: number; etag: string }[] = [], urls: string[] = [];
  try {
    let next = 0; const worker = async () => { for (let i = next++; i < total; i = next++) { if (!urls[i]) { const from = i + 1, r = await act<{ urls: string[] }>({ do: "parts", uploadId, from, to: Math.min(total, from + 99) }); r.urls.forEach((u, j) => { urls[i + j] = u; }); } const etag = await send(urls[i]!, f.slice(i * part, (i + 1) * part), null, (n) => { done[i] = n; onProgress(done.reduce((a, b) => a + b, 0) / f.size); }, signal); parts.push({ n: i + 1, etag }); } };
    await Promise.all([worker(), worker(), worker()]); const { url } = await act<{ url: string }>({ do: "finish", uploadId });
    // 합치는 데 오래 걸릴 수 있어 저장소 서버에 바로 맡긴다
    const r = await fetch(url, { method: "POST", signal, body: `<CompleteMultipartUpload>${parts.sort((a, b) => a.n - b.n).map((p) => `<Part><PartNumber>${p.n}</PartNumber><ETag>${p.etag}</ETag></Part>`).join("")}</CompleteMultipartUpload>` }), t = await r.text();
    if (!r.ok || t.includes("<Error>")) throw new Error(/<Message>([^<]*)/.exec(t)?.[1] ?? "올리지 못했어요.");
  } catch (e) { await act({ do: "abort", uploadId }).catch(() => undefined); throw e; }
}
