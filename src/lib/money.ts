// Quantity and price each have four decimal places. Round only line amounts to cents.
export const S = 10000n;
export function fixed(text: string, signed = false): bigint {
  let raw = text.trim().replace(/[\s\u200B\uFEFF]/g, "").replace(/−/g, "-");
  let negative = false;
  const fail = () => {
    throw Error(
      `Expected a ${signed ? "number" : "non-negative number"} with up to 4 decimal places`,
    );
  };
  if (raw.startsWith("(") && raw.endsWith(")")) {
    negative = true;
    raw = raw.slice(1, -1);
  }
  raw = raw.replace(/^([$€£¥]|USD|CAD|AUD|EUR|GBP|JPY)/i, "")
    .replace(/([$€£¥]|USD|CAD|AUD|EUR|GBP|JPY)$/i, "");
  if (/^[+-]|-$/.test(raw)) {
    if (negative || (/^[+-]/.test(raw) && raw.endsWith("-"))) return fail();
    negative = raw.startsWith("-") || raw.endsWith("-");
    raw = raw.replace(/^[+-]|-$/, "")
      .replace(/^([$€£¥]|USD|CAD|AUD|EUR|GBP|JPY)/i, "");
  }
  if (negative && !signed) return fail();
  const dot = raw.lastIndexOf("."), comma = raw.lastIndexOf(",");
  if (dot >= 0 && comma >= 0 && comma > dot)
    raw = raw.replaceAll(".", "~").replace(",", ".").replaceAll("~", ",");
  else if (dot < 0 && /,\d{2}$/.test(raw))
    raw = raw.replace(",", ".");
  if (!/^(?:(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,4})?|\.\d{1,4})$/.test(raw))
    return fail();
  const [a, b = ""] = raw.replaceAll(",", "").split(".");
  const value = BigInt(a || "0") * S + BigInt(b.padEnd(4, "0"));
  return negative ? -value : value;
}
export const fixedSigned = (text: string) => fixed(text, true);
export function roundedDivide(n: bigint, d: bigint) {
  const negative = (n < 0n) !== (d < 0n);
  const a = n < 0n ? -n : n, b = d < 0n ? -d : d;
  const value = (a + b / 2n) / b;
  return negative ? -value : value;
}
export const abs = (n: bigint) => (n < 0n ? -n : n);
export const cents = (q: bigint, p: bigint) => {
  const product = q * p;
  return product >= 0n
    ? (product + 500000n) / 1000000n
    : -((-product + 500000n) / 1000000n);
};
const decimal = (n: bigint, scale: bigint, places: number, trim = true) => {
  const negative = n < 0n;
  const value = negative ? -n : n;
  const whole = value / scale;
  const fraction = (value % scale).toString().padStart(places, "0");
  const formatted = `${negative ? "-" : ""}${whole}.${fraction}`;
  return trim ? formatted.replace(/\.?0+$/, "") : formatted;
};
export const dec = (n: bigint) => decimal(n, S, 4);
export const dollars = (c: bigint) => decimal(c, 100n, 2, false);
export const usd = (c: bigint) => {
  const negative = c < 0n;
  return `${negative ? "-" : ""}$${dollars(negative ? -c : c).replace(/\B(?=(\d{3})+\.)/g, ",")}`;
};
export const min = (a: bigint, b: bigint) => (a < b ? a : b);
export const max = (a: bigint, b: bigint) => (a > b ? a : b);
