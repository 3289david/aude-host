export const Item = ({ name, src, box, img, lazy }: { name: string; src: string; box: string; img: string; lazy?: boolean }) => (
  <figure className="overflow-hidden rounded-3xl border border-line bg-white/[0.03]">
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <div className={`grid place-items-center p-5 ${box}`}><img src={src} alt={name} loading={lazy ? "lazy" : "eager"} className={`max-w-full object-contain ${img}`} /></div>
    <figcaption className="flex items-center justify-between gap-3 px-5 py-4"><b className="min-w-0 break-keep">{name}</b><a href={src} download aria-label={`${name} 받기`} className="shrink-0 rounded-full border border-white/20 px-4 py-2 text-sm font-semibold transition hover:bg-white/10">받기</a></figcaption>
  </figure>
);
