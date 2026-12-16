import type { Line } from "./input";
export const clean = (s: string) =>
  s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
export const ref = (l: Line, source = false) => {
  const s = (source ? l.sourceRef : l.ref).trim().toUpperCase();
  return /^(?:0+|[-.]+|N\/?A|NONE|NULL|UNKNOWN|ACH|DEBIT|CREDIT|TRANSFER|CHECK|EFT|DEP|POS|ONLINE|PAYMENT|CARD|DD|ATM|WIRE|CASH|AUTO|DEPOSIT|REFUND|FEE|OTHER|SALE|PURCHASE|DEBIT CARD)$/i.test(
    s,
  )
    ? ""
    : s;
};
export function checkNo(l: Line) {
  const explicit = (l.name + " " + l.memo).match(
    /\b(?:check|cheque|chk)\s*(?:no\.?|#|number)?\s*[:#-]?\s*(\d{2,12})\b/i,
  )?.[1];
  if (explicit) return explicit;
  if (/check|cheque|支票/.test(l.codeType) && /^\d+$/.test(l.code))
    return l.code;
  if (/check|cheque|支票/i.test(l.type + l.refType) && /^\d+$/.test(l.ref))
    return l.ref;
  return "";
}
export function invoice(l: Line) {
  const id = (l.name + " " + l.memo + " " + l.ref + " " + l.code).match(
    /\binv(?:oice)?[\s#:.-]*(\d{3,})\b/i,
  )?.[1];
  return id || (/invoice|发票/.test(l.codeType) ? l.code.toUpperCase() : "");
}
const label = (l: Line) => clean(l.name || l.memo);
export function agrees(a: Line, b: Line) {
  const left = label(a),
    right = label(b);
  if (!left || !right) return false;
  const shorter = left.length <= right.length ? left : right;
  if (
    /^(?:payment|transfer|pos|check|card|debit|credit|deposit|ach|purchase|withdrawal|fee|online|refund|expense|atm|sale|cash|bank fee|direct deposit|card purchase|debit card purchase|转账|付款|存款|取款|收入|支出|手续费|\d+)$/.test(
      shorter,
    )
  )
    return false;
  return (
    left === right ||
    (shorter.length >= 5 &&
      (" " + (left.length > right.length ? left : right) + " ").includes(
        " " + shorter + " ",
      ))
  );
}
const ignored = new Set(
  "pos purchase debit credit visa mastercard ach card check payment pmt deposit transfer online refund recurring atm sale cash withdrawal inc llc plc ltd co company the of for and store location".split(
    " ",
  ),
);
const expand: Record<string, string> = {
  rdg: "ridge",
  mgmt: "management",
  svc: "service",
  svcs: "services",
  hdwr: "hardware",
  plbg: "plumbing",
  n: "north",
  s: "south",
  e: "east",
  w: "west",
  dept: "department",
  sq: "square",
  intl: "international",
  properties: "property",
  mkt: "market",
  assoc: "associates",
  corp: "corporation",
  ctr: "center",
  blvd: "boulevard",
  ave: "avenue",
};
function tokens(l: Line) {
  return label(l)
    .split(" ")
    .filter((t) => !ignored.has(t) && /\p{L}/u.test(t))
    .map((t) => (Object.hasOwn(expand, t) ? expand[t] : t));
}
function fullName(a: Line, b: Line) {
  const left = tokens(a),
    right = tokens(b);
  if (!left.length || !right.length) return false;
  const x = left.join(""),
    y = right.join("");
  const ids = (l: Line) =>
    label(l)
      .match(/\b\d+\b/g)
      ?.join("|");
  if (ids(a) && ids(b) && ids(a) !== ids(b)) return false;
  return y.length >= 7 && x === y && (right.length >= 2 || left.length >= 2);
}
function overlap(a: Line, b: Line) {
  const x = tokens(a),
    y = tokens(b);
  if (!x.length || !y.length) return "";
  const common = [...new Set(x.filter((t) => y.includes(t) && t.length >= 3))];
  if (common.length >= 2) return common.join(" ");
  const initial = (words: string[]) => words.map((w) => w[0]).join("");
  if (y.length >= 3 && x.includes(initial(y))) return initial(y).toUpperCase();
  if (x.length >= 3 && y.includes(initial(x))) return initial(x).toUpperCase();
  for (const word of [...x, ...y]) {
    const other = x.includes(word) ? y : x;
    if (
      word.length >= 6 &&
      (other.join("").includes(word) ||
        other.some((t) => t.length >= 6 && t.startsWith(word)))
    )
      return word;
  }
  return common.find((t) => t.length >= 5) || "";
}
function prefix(id: string) {
  return id.replace(/[\d\s\-_.]+$/g, "");
}
export function disagreement(a: Line, b: Line) {
  const checkA = checkNo(a),
    checkB = checkNo(b);
  if (checkA && checkB && checkA !== checkB) return "Check numbers differ.";
  if (invoice(a) && invoice(b) && invoice(a) !== invoice(b))
    return "Invoice numbers differ.";
  return "";
}
export function classify(
  a: Line,
  b: Line,
): { kind: "conflict" | "matched" | "likely"; why: string } {
  const mismatch = disagreement(a, b);
  const conflict = (why: string) => ({ kind: "conflict" as const, why });
  if (mismatch) return conflict(mismatch);
  const hit = overlap(a, b);
  const shortBrand = clean(b.name);
  if (
    /^[a-z]{4}$/.test(shortBrand) &&
    !ignored.has(shortBrand) &&
    clean(a.name).startsWith(shortBrand + " ") &&
    clean(a.name)
      .split(" ")
      .filter((t) => t === shortBrand).length > 1
  )
    return {
      kind: "likely",
      why: "The merchant appears twice in the statement text. The signed amount is unique in this date range.",
    };
  const same = agrees(a, b);
  const inv = invoice(a);
  if (inv && inv === invoice(b) && (same || hit))
    return {
      kind: "matched",
      why: `Invoice ${inv}, payee and signed amount agree.`,
    };
  if (checkNo(a) && checkNo(a) === checkNo(b))
    return { kind: "matched", why: "Check number and signed amount agree." };
  const left = ref(a),
    right = ref(b);
  const differ = left && right && left !== right;
  if (differ && prefix(left) === prefix(right))
    return conflict(
      "Different references of the same format. Verify the original IDs.",
    );
  if ((same || fullName(a, b)) && !differ)
    return {
      kind: "matched",
      why: "Unique signed amount in range with matching payee text.",
    };
  const batch = batchCodes(a).find((t) => batchCodes(b).includes(t));
  if (batch && hit)
    return {
      kind: "matched",
      why: `Shared transaction code ${batch} and payee text agree.`,
    };
  if (same || hit || sameMerchant(a, b) || (inv && inv === invoice(b)))
    return {
      kind: "likely",
      why: `Unique signed amount · ${Math.abs(a.day - b.day)} days apart · ${same ? "matching payee" : hit ? "name clue: " + hit : inv ? "same invoice " + inv : "matching merchant"}.${differ ? " IDs use different formats." : ""}`,
    };
  return conflict("Amount and date alone cannot identify the transaction.");
}
export function batchCodes(l: Line) {
  const text = [l.name, l.memo, l.ref, l.code].join(" ").toUpperCase();
  const tokens: string[] =
    text.match(/\b[A-Z]{2,12}[-_]?[0-9]{3,}[A-Z0-9]*\b/g) ?? [];
  const explicit = text.match(
    /\b(?:BATCH|PAYOUT|SETTLEMENT)\s*(?:ID|NO)?[ #:-]+([A-Z0-9_-]{3,})\b/,
  )?.[1];
  if (explicit && /\d/.test(explicit)) tokens.push(explicit);
  if (/payout|settlement|batch|批次/.test(l.codeType) && l.code)
    tokens.push(l.code.toUpperCase());
  return [...new Set(tokens.filter((t) => !/^INV[-_]?\d/.test(t)))];
}

// Compare the register's merchant against the START of a card descriptor.
// Preserve the original string for display, and keep location numbers when both sides have them.
function merchantText(s: string) {
  return clean(
    s
      .normalize("NFKD")
      .replace(/\p{M}/gu, "")
      .replace(
        /^\s*(?:(?:sq|tst|pp|paypal|stripe|sp|toast|sumup|clover)\s*[*·:]\s*)+/i,
        "",
      ),
  )
    .replace(
      /^(?:(?:debit card|visa|mastercard|pos|card|purchase|debit|credit|recurring|online) )+/,
      "",
    )
    .split(" ")
    .filter(
      (t) =>
        t &&
        !["inc", "incorporated", "llc", "ltd", "corp", "plc", "co"].includes(t),
    )
    .map((t) => (Object.hasOwn(expand, t) ? expand[t] : t));
}
export function merchantKey(l: Line) {
  return merchantText(l.name)[0] ?? "";
}
export function sameMerchant(a: Line, b: Line) {
  const register = merchantText(b.name);
  if (!register.length || !agrees(b, b)) return false;
  const name = register.join(" ");
  if (
    !/\p{L}/u.test(name) ||
    name.length < 6 ||
    /^(?:autopay|parking|service|charge|bank|online|payment|unknown|restaurant|grocery|market|gas station|hotel|transfer|amazon marketplace)$/.test(
      name,
    )
  )
    return false;
  const bank = merchantText(a.name);
  if (!register.every((w, i) => bank[i] === w)) return false;
  const tail = bank.slice(register.length);
  // A suffix can contain a branch number or a city and state. Do not reduce
  // two distinct businesses to one just because their first word matches.
  return (
    !tail.length ||
    /^\d/.test(tail[0]) ||
    (tail.length <= 5 && /^[a-z]{2}$/.test(tail.at(-1)!))
  );
}
