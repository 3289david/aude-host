/** 도메인마다 늘 같은 색의 첫 글자 */
export function Tile({ name, big }: { name: string; big?: boolean }) {
  let h = 0; for (const c of name) h = (h * 31 + c.charCodeAt(0)) % 360;
  return <span aria-hidden="true" className={`grid shrink-0 place-items-center font-black uppercase text-white ${big ? "h-14 w-14 rounded-2xl text-2xl" : "h-11 w-11 rounded-xl text-lg"}`} style={{ background: `linear-gradient(135deg, hsl(${h} 70% 58%), hsl(${(h + 50) % 360} 65% 38%))` }}>{name[0]}</span>;
}
/** 이름은 희게, 끝(.com)은 색으로 */
export const Name = ({ d, className = "" }: { d: string; className?: string }) => { const i = d.indexOf("."); return <span className={`truncate font-extrabold tracking-tight ${className}`}>{d.slice(0, i)}<span className="text-[#b9a5ff]">{d.slice(i)}</span></span>; };
