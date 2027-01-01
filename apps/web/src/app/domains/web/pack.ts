/** 올릴 파일 모으기: 파일 · 폴더 · zip 을 사이트 맨 위 기준의 경로로 */
export type Item = { path: string; body: Blob };
const MAX_ZIP = 200 * 1048576;
export const MAX_FILE = 90 * 1048576;
const SKIP = /(^|\/)(__MACOSX|\.git|node_modules)(\/|$)|(^|\/)(\.DS_Store|Thumbs\.db)$/;

/** 폴더째 올렸을 때: 모두 한 폴더 안에 있으면 그 폴더를 벗긴다 (index.html 이 맨 위로 오게) */
function peel(items: Item[]): Item[] {
  for (;;) {
    const first = items[0]?.path.split("/")[0];
    if (!first || !items.every((x) => x.path.startsWith(`${first}/`))) return items;
    items = items.map((x) => ({ ...x, path: x.path.slice(first.length + 1) }));
  }
}
async function openZip(f: File): Promise<Item[]> {
  if (f.size > MAX_ZIP) throw new Error("zip 파일은 200MB까지 올릴 수 있어요.");
  const { unzip } = await import("fflate"), data = new Uint8Array(await f.arrayBuffer());
  const out = await new Promise<Record<string, Uint8Array>>((ok, no) => unzip(data, (e, r) => (e ? no(new Error("zip 파일을 열지 못했어요.")) : ok(r))));
  return Object.entries(out).filter(([k]) => !k.endsWith("/")).map(([path, b]) => ({ path: path.replace(/\\/g, "/"), body: new Blob([b as BlobPart]) }));
}
export async function collect(list: { path: string; f: File }[]): Promise<Item[]> {
  const zip = list.length === 1 && /\.zip$/i.test(list[0]!.f.name) ? await openZip(list[0]!.f) : list.map((x) => ({ path: x.path, body: x.f as Blob }));
  const items = zip.filter((x) => !SKIP.test(x.path)), big = items.find((x) => x.body.size > MAX_FILE);
  if (!items.length) throw new Error("올릴 파일이 없어요.");
  if (big) throw new Error(`${big.path} 파일이 너무 커요. 파일 하나는 90MB까지예요.`);
  return peel(items);
}
/** 끌어다 놓은 것에서 폴더 안의 파일까지 */
export async function dropped(items: DataTransferItemList) {
  const out: { path: string; f: File }[] = [];
  const walk = async (e: FileSystemEntry, p: string): Promise<void> => {
    if (e.isFile) { out.push({ f: await new Promise<File>((ok, no) => (e as FileSystemFileEntry).file(ok, no)), path: p + e.name }); return; }
    const r = (e as FileSystemDirectoryEntry).createReader();
    for (;;) { const b = await new Promise<FileSystemEntry[]>((ok, no) => r.readEntries(ok, no)); if (!b.length) break; for (const x of b) await walk(x, `${p}${e.name}/`); }
  };
  for (const e of [...items].map((x) => x.webkitGetAsEntry()).filter((x): x is FileSystemEntry => !!x)) await walk(e, "");
  return out;
}
