/** 프로필 사진. 없으면 이름 첫 글자 */
export function Avatar({ name, src, size = 40 }: { name: string; src?: string | null; size?: number }) {
  const style = { width: size, height: size, fontSize: size * 0.42 };
  // eslint-disable-next-line @next/next/no-img-element
  if (src) return <img loading="lazy" decoding="async" src={src} alt="" style={style} referrerPolicy="no-referrer" className="shrink-0 rounded-full object-cover ring-1 ring-white/10" />;
  return <span style={style} className="grid shrink-0 place-items-center rounded-full bg-gradient-to-br from-accent to-[#c4b2ff] font-extrabold text-[#05060a]">{name.slice(0, 1)}</span>;
}
