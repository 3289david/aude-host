// AI 가 보낸 도구 인자를 스키마대로 확인한다. 스키마에 없는 값(예: action "op")으로 도구가 돌지 않게.
type Schema = { type?: string | string[]; enum?: unknown[]; properties?: Record<string, Schema>; required?: string[]; items?: Schema };

const fits = (type: string, v: unknown) =>
  type === "string" ? typeof v === "string"
    : type === "boolean" ? typeof v === "boolean"
      : type === "integer" ? Number.isInteger(v)
        : type === "number" ? typeof v === "number" && Number.isFinite(v)
          : type === "array" ? Array.isArray(v)
            : type === "object" ? !!v && typeof v === "object" && !Array.isArray(v) : true;

/** 뜻이 분명한 것만 바꿔 준다: "5" → 5, "true" → true, 5 → "5" */
function soften(types: string[], v: unknown): unknown {
  if (types.some((x) => fits(x, v))) return v;
  if (typeof v === "string") {
    if (types.includes("boolean") && /^(true|false)$/i.test(v)) return v.toLowerCase() === "true";
    if ((types.includes("number") || types.includes("integer")) && v.trim() !== "" && Number.isFinite(Number(v))) return Number(v);
  }
  if (types.includes("string") && (typeof v === "number" || typeof v === "boolean")) return String(v);
  return v;
}

function check(s: Schema, raw: unknown, at: string): unknown {
  const types = s.type ? [s.type].flat() : [];
  const v = types.length ? soften(types, raw) : raw;
  if (types.length && !types.some((x) => fits(x, v))) throw new Error(`${at} 값의 종류가 맞지 않아요. (${types.join(" 또는 ")})`);
  if (s.enum && !s.enum.includes(v)) throw new Error(`${at} 는 ${s.enum.slice(0, 20).join(", ")} 중 하나여야 해요.`);
  if (Array.isArray(v)) return s.items ? v.map((x, n) => check(s.items!, x, `${at}[${n}]`)) : v;
  if (s.properties && v && typeof v === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v)) {
      if (x === null || x === undefined) continue;
      if (Object.hasOwn(s.properties, k)) out[k] = check(s.properties[k]!, x, at ? `${at}.${k}` : k); // 스키마에 없는 이름은 버린다
    }
    for (const k of s.required ?? []) if (out[k] === undefined) throw new Error(`${at ? `${at}.` : ""}${k} 가 빠졌어요.`);
    return out;
  }
  return v;
}

export const checkInput = (schema: Record<string, unknown>, input: Record<string, unknown>) => check(schema as Schema, input, "") as Record<string, unknown>;
