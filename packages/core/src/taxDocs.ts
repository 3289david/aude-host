// 결제 증빙: 거래명세서(바로 만들어 메일로) · 현금영수증 · 세금계산서(신청 → 관리자가 홈택스에서 발행 → 승인번호와 함께 메일)
import { db, t, eq, and, desc } from "@aude/db";
type TaxDocInfo = t.TaxDocInfo;
import { COMPANY } from "./company";
import { sendMail, escapeHtml as esc, button, facts, callout, small } from "./mail";
import { appUrl } from "./env";
import { logActivity } from "./activity";
import { notify } from "./discord";

type OrderRow = typeof t.orders.$inferSelect;
type UserRow = typeof t.users.$inferSelect;

/** 부가세 포함 가격으로 판다 (일반과세). 간이 · 면세면 VAT_INCLUDED=false 로 공급가액 = 합계 */
const vatIncluded = () => process.env.VAT_INCLUDED !== "false";
export function splitVat(total: number) {
  if (!vatIncluded()) return { supply: total, vat: 0 };
  const supply = Math.round(total / 1.1);
  return { supply, vat: total - supply };
}

const ITEM: Record<string, string> = {
  NEW_SERVER: "서버 이용료 (30일)", RENEWAL: "서버 기간 연장 (30일)", UPGRADE: "서버 사양 변경",
  AI_CREDIT: "AI 사용량", POINT_CHARGE: "포인트 충전", POOL: "서버 이용료 (30일)",
  POOL_RENEWAL: "서버 기간 연장 (30일)", POOL_UPGRADE: "서버 사양 변경", DOMAIN: "도메인 등록",
};
const METHOD: Record<string, string> = { BANK_TRANSFER: "무통장 입금", GROBLE: "카드", CRYPTO: "가상화폐", POINTS: "포인트", FREE: "무료" };

export const itemName = (o: Pick<OrderRow, "type" | "payload">) => `${ITEM[o.type] ?? o.type}${o.payload?.serverName ? ` · ${o.payload.serverName}` : ""}${o.payload?.domain ? ` · ${o.payload.domain}${(o.payload.domains?.length ?? 0) > 1 ? ` 외 ${o.payload.domains!.length - 1}개` : ""} (${o.payload.years ?? 1}년)` : ""}`;
export const methodName = (m: string) => METHOD[m] ?? m;
/** 문서 번호: 날짜 + 주문 앞 8자리 */
export const docNo = (o: Pick<OrderRow, "id" | "paidAt" | "createdAt">) => `AH-${(o.paidAt ?? o.createdAt).toISOString().slice(0, 10).replace(/-/g, "")}-${o.id.slice(0, 8).toUpperCase()}`;
const day = (d: Date) => d.toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul", year: "numeric", month: "long", day: "numeric" });
const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;
const paid = (o: OrderRow) => (o.status === "PAID" || o.status === "FULFILLED") && o.amountKrw > 0;

/** 어떤 증빙을 받을 수 있는지 (카드는 카드 매출전표, 포인트 결제는 충전할 때 이미 증빙) */
export function eligibility(o: OrderRow): { statement: boolean; tax: boolean; reason: string | null } {
  if (!paid(o)) return { statement: false, tax: false, reason: "결제가 끝난 주문만 증빙을 받을 수 있어요." };
  if (o.method === "BANK_TRANSFER") return { statement: true, tax: true, reason: null };
  if (o.method === "GROBLE") return { statement: true, tax: false, reason: "카드 결제는 카드 매출전표가 증빙이에요. 현금영수증 · 세금계산서는 따로 나오지 않아요." };
  if (o.method === "POINTS") return { statement: true, tax: false, reason: "포인트 결제는 포인트를 충전한 주문에서 현금영수증 · 세금계산서를 받을 수 있어요." };
  return { statement: true, tax: false, reason: "이 결제 방법은 현금영수증 · 세금계산서를 낼 수 없어요." };
}

/** 거래명세서 (메일 본문 · 인쇄 화면 공용 HTML 조각). 표 기반이라 메일 앱에서도 깨지지 않는다 */
export function statementHtml(o: OrderRow, u: Pick<UserRow, "name" | "email">): string {
  const { supply, vat } = splitVat(o.amountKrw);
  const listPrice = o.amountKrw + (o.discountKrw ?? 0);
  const td = "padding:8px 10px;border:1px solid #e4e1f0;font-size:13px";
  const th = `${td};background:#f6f4fc;font-weight:600;text-align:left;width:28%`;
  const row = (k: string, v: string) => `<tr><td style="${th}">${k}</td><td style="${td}">${v}</td></tr>`;
  return `<table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin-top:16px">
${row("문서 번호", esc(docNo(o)))}
${row("거래일", esc(day(o.paidAt ?? o.createdAt)))}
</table>
<div style="margin-top:18px;font-weight:600;font-size:14px">공급자</div>
<table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin-top:6px">
${row("상호", esc(COMPANY.name))}
${row("대표자", esc(COMPANY.ceo))}
${row("사업자등록번호", esc(COMPANY.bizNo))}
${COMPANY.address ? row("주소", esc(COMPANY.address)) : ""}
${row("업태 · 종목", esc(`${COMPANY.bizType} · ${COMPANY.bizItem}`))}
</table>
<div style="margin-top:18px;font-weight:600;font-size:14px">공급받는 자</div>
<table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin-top:6px">
${row("이름", esc(u.name))}
${row("이메일", esc(u.email))}
</table>
<div style="margin-top:18px;font-weight:600;font-size:14px">거래 내역</div>
<table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin-top:6px">
<tr><td style="${td};background:#f6f4fc;font-weight:600">품목</td><td style="${td};background:#f6f4fc;font-weight:600;text-align:center">수량</td><td style="${td};background:#f6f4fc;font-weight:600;text-align:right">금액</td></tr>
<tr><td style="${td}">${esc(itemName(o))}</td><td style="${td};text-align:center">1</td><td style="${td};text-align:right">${won(listPrice)}</td></tr>
${o.discountKrw ? `<tr><td style="${td}">${esc(o.payload?.discountLabel ? `할인 (${o.payload.discountLabel})` : "쿠폰 할인")}</td><td style="${td}"></td><td style="${td};text-align:right">-${won(o.discountKrw)}</td></tr>` : ""}
</table>
<table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin-top:10px">
${row("공급가액", won(supply))}
${vat ? row("부가세", won(vat)) : ""}
<tr><td style="${th};font-size:14px">합계</td><td style="${td};font-size:15px;font-weight:700">${won(o.amountKrw)}</td></tr>
${row("결제 방법", esc(methodName(o.method)))}
</table>`;
}

/** 거래명세서를 메일로 (결제가 끝나면 자동, 주문 화면에서 다시 보내기) */
export async function sendStatement(orderId: string, to?: string): Promise<void> {
  const o = await db.query.orders.findFirst({ where: eq(t.orders.id, orderId), with: { user: true } });
  if (!o || !paid(o)) return;
  await sendMail(to ?? o.user.email, `거래명세서 (${docNo(o)})`,
    `${esc(o.user.name)}님, 결제해 주셔서 감사합니다. 거래 내역을 보내 드려요.${statementHtml(o, o.user)}
${small(o.method === "BANK_TRANSFER" ? "현금영수증 · 세금계산서가 필요하면 아래 주문 화면에서 신청하세요." : "인쇄용 명세서는 아래 주문 화면에서 볼 수 있어요.")}${button(appUrl(`/orders/${o.id}`), "주문 보기")}`, { art: "receipt" });
}

// ── 현금영수증 · 세금계산서 ──

const digits = (s: string) => s.replace(/\D/g, "");
/** 사업자등록번호 체크섬 */
export function validBizNo(v: string): boolean {
  const d = digits(v);
  if (d.length !== 10) return false;
  const w = [1, 3, 7, 1, 3, 7, 1, 3, 5];
  let sum = 0;
  for (let i = 0; i < 9; i++) sum += Number(d[i]) * w[i]!;
  sum += Math.floor((Number(d[8]) * 5) / 10);
  return (10 - (sum % 10)) % 10 === Number(d[9]);
}
const fmtBiz = (v: string) => { const d = digits(v); return `${d.slice(0, 3)}-${d.slice(3, 5)}-${d.slice(5)}`; };

/** 세금계산서는 다음 달 10일까지 발행해야 해서, 그 전에만 신청을 받는다 */
function invoiceDeadline(paidAt: Date): Date {
  const k = new Date(paidAt.getTime() + 9 * 3600_000); // 한국 시간 기준 달
  return new Date(Date.UTC(k.getUTCFullYear(), k.getUTCMonth() + 1, 10, 15 - 9, 0, 0)); // 다음 달 10일 15:00 KST
}

export type TaxRequest =
  | { kind: "CASH_RECEIPT"; purpose: "INCOME" | "EXPENSE"; identity: string }
  | { kind: "TAX_INVOICE"; bizNo: string; company: string; ceo: string; address?: string; bizType?: string; bizItem?: string; email: string };

export async function requestTaxDoc(userId: string, orderId: string, r: TaxRequest) {
  const o = await db.query.orders.findFirst({ where: and(eq(t.orders.id, orderId), eq(t.orders.userId, userId)) });
  if (!o) throw new Error("주문을 찾을 수 없어요.");
  const el = eligibility(o);
  if (!el.tax) throw new Error(el.reason ?? "신청할 수 없는 주문이에요.");
  const prev = await db.query.taxDocs.findFirst({ where: eq(t.taxDocs.orderId, o.id) });
  if (prev && prev.status !== "REJECTED") throw new Error(prev.kind === "CASH_RECEIPT" ? "이미 현금영수증을 신청했어요." : "이미 세금계산서를 신청했어요.");

  let info: TaxDocInfo;
  if (r.kind === "CASH_RECEIPT") {
    const id = digits(r.identity);
    if (r.purpose === "INCOME" ? !/^01\d{8,9}$/.test(id) : !validBizNo(id)) throw new Error(r.purpose === "INCOME" ? "휴대폰 번호를 확인해 주세요." : "사업자등록번호를 확인해 주세요.");
    info = { purpose: r.purpose, identity: id };
  } else {
    if (!validBizNo(r.bizNo)) throw new Error("사업자등록번호를 확인해 주세요.");
    if (!r.company.trim() || !r.ceo.trim()) throw new Error("상호와 대표자 이름을 적어 주세요.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(r.email)) throw new Error("받을 이메일을 확인해 주세요.");
    if (Date.now() > invoiceDeadline(o.paidAt ?? o.createdAt).getTime()) throw new Error("세금계산서는 결제한 다음 달 10일까지 신청할 수 있어요.");
    info = { bizNo: digits(r.bizNo), company: r.company.trim(), ceo: r.ceo.trim(), address: r.address?.trim() || undefined, bizType: r.bizType?.trim() || undefined, bizItem: r.bizItem?.trim() || undefined, email: r.email.trim() };
  }
  if (prev) await db.delete(t.taxDocs).where(eq(t.taxDocs.id, prev.id)); // 반려된 건 다시 신청
  const [doc] = await db.insert(t.taxDocs).values({ orderId: o.id, userId, kind: r.kind, info }).returning();
  await logActivity({ userId, action: "taxdoc.request", meta: { orderId: o.id, kind: r.kind } });
  await notify("payment", r.kind === "CASH_RECEIPT" ? "현금영수증 신청" : "세금계산서 신청", `${o.amountKrw.toLocaleString()}원 · ${docNo(o)}`, [{ name: "주문", value: o.id }]).catch(() => undefined);
  return doc!;
}

/** 사용자: 지난번에 넣은 사업자 정보 (다시 적지 않게) */
export async function lastInvoiceInfo(userId: string): Promise<TaxDocInfo | null> {
  const [d] = await db.select({ info: t.taxDocs.info }).from(t.taxDocs).where(and(eq(t.taxDocs.userId, userId), eq(t.taxDocs.kind, "TAX_INVOICE"))).orderBy(desc(t.taxDocs.createdAt)).limit(1);
  return d?.info ?? null;
}

/** 관리자: 홈택스에서 발행한 뒤 승인번호를 넣으면 손님에게 메일 */
export async function issueTaxDoc(docId: string, approvalNo: string) {
  const no = approvalNo.trim();
  if (!no) throw new Error("승인번호를 넣어 주세요.");
  const [d] = await db.update(t.taxDocs).set({ status: "ISSUED", approvalNo: no, issuedAt: new Date(), note: null }).where(eq(t.taxDocs.id, docId)).returning();
  if (!d) throw new Error("신청을 찾을 수 없어요.");
  const o = await db.query.orders.findFirst({ where: eq(t.orders.id, d.orderId), with: { user: true } });
  if (o) {
    const cash = d.kind === "CASH_RECEIPT";
    const { supply, vat } = splitVat(o.amountKrw);
    const to = cash ? o.user.email : d.info.email ?? o.user.email;
    const who = cash
      ? `${d.info.purpose === "INCOME" ? "소득공제용" : "지출증빙용"} · ${d.info.purpose === "INCOME" ? maskPhone(d.info.identity ?? "") : fmtBiz(d.info.identity ?? "")}`
      : `${esc(d.info.company ?? "")} (${fmtBiz(d.info.bizNo ?? "")})`;
    await sendMail(to, cash ? "현금영수증이 발행되었어요" : "세금계산서가 발행되었어요",
      `${cash ? "현금영수증을" : "전자세금계산서를"} 국세청에 발행했어요.
${facts([["승인번호", esc(no)], ["발행 대상", who], ["품목", esc(itemName(o))], ["공급가액", won(supply)], ...(vat ? [["부가세", won(vat)] as [string, string]] : []), ["합계", won(o.amountKrw)]])}
${cash ? "홈택스(hometax.go.kr) → 현금영수증 조회에서도 확인할 수 있어요 (반영까지 1~2일)." : "홈택스(hometax.go.kr) → 전자세금계산서 조회에서도 확인할 수 있어요."}${button(appUrl(`/orders/${o.id}`), "주문 보기")}`, { art: "receipt" }).catch(() => undefined);
  }
  return d;
}

export async function rejectTaxDoc(docId: string, note: string) {
  const [d] = await db.update(t.taxDocs).set({ status: "REJECTED", note: note.trim() || "정보를 확인해 주세요." }).where(eq(t.taxDocs.id, docId)).returning();
  if (!d) throw new Error("신청을 찾을 수 없어요.");
  const u = await db.query.users.findFirst({ where: eq(t.users.id, d.userId) });
  if (u) await sendMail(u.email, d.kind === "CASH_RECEIPT" ? "현금영수증 신청을 다시 확인해 주세요" : "세금계산서 신청을 다시 확인해 주세요",
    `신청하신 정보로는 발행하지 못했어요.${callout(`<b>이유</b><br>${esc(d.note ?? "")}`)}주문 화면에서 정보를 고쳐 다시 신청해 주세요.${button(appUrl(`/orders/${d.orderId}`), "다시 신청하기")}`, { art: "receipt" }).catch(() => undefined);
  return d;
}

const maskPhone = (p: string) => (p.length >= 10 ? `${p.slice(0, 3)}-****-${p.slice(-4)}` : p);
