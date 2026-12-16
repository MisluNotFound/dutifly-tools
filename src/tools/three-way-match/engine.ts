import {
  S,
  fixed,
  fixedSigned,
  cents,
  dec,
  usd,
  min,
  max,
  abs,
  roundedDivide,
  dollars,
} from "../../lib/money";
import { dateValue, dayFirst } from "../../lib/dates";
import type { Row } from "./schema";
export type Rules = {
  price: "default" | "strict" | "1%" | "2%";
  freight: string;
};
export const defaults: Rules = { price: "default", freight: "0" };
export type Issue = {
  code: string;
  message: string;
  risk: bigint;
  critical: boolean;
  sku: string;
};
export type Bill = {
  id: string;
  number: string;
  voucher: string;
  paid: boolean;
  credit: boolean;
  creditGap: bigint;
  unverified: bigint;
  vendor: string;
  date: string;
  lines: Row[];
  total: bigint;
  risk: bigint;
  issues: Issue[];
  orders: Row[];
  receipts: Row[];
};
export type ReceiptWarning = {
  po: string;
  sku: string;
  quantity: bigint;
};
export type UnbilledReceipt = {
  po: string;
  sku: string;
  quantity: bigint;
};
const norm = (s = "") => s.replace(/^[\s\u200B\uFEFF]+|[\s\u200B\uFEFF]+$/g, "").toUpperCase();
const poKey = (s: string) => norm(s)
  .replace(/^(?:PURCHASE\s*ORDER|P\.O\.|PO)[\s#:_-]*(?=\d)/, "")
  .replace(/\s/g, "").replace(/^0+(?=\d+$)/, "");
const looseSku = (s: string) => norm(s).replace(/[-/\s]/g, "");
const itemKey = (o: Order, sku: string) =>
  o.items.has(sku) ? sku : o.skuAliases.get(looseSku(sku)) ?? sku;
const lineKey = (s = "") => norm(s).replace(/^0+(?=\d+$)/, "");
const isPaid = (r: Row) =>
  /^(?:paid|fully paid)$/i.test((r.payment_status || "").trim());
const vendorKey = (s: string) =>
  norm(s)
    .replace(/&/g, " AND ")
    .replace(/[.,]/g, "")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .replace(/(?:\s+(?:INC|INCORPORATED|LLC|LTD|LIMITED|CORP|CORPORATION|CO|COMPANY|GMBH|PLC))+$/, "")
    .trim();
const fingerprint = (s: string) =>
  norm(s)
    .replace(/\s/g, "")
    .replace(/(?:[-_/](?:R|REV|REVISED|COPY|DUP|RESEND)|\/\d+|\(\d+\)|(?<=\d)(?:R|REV|REVISED|COPY|DUP|RESEND))$/, "")
    .replace(/(^|[^\d])0+(?=\d)/g, "$1");
const freightCode = /^(?:FREIGHT|SHIPPING|DELIVERY|HANDLING|SURCHARGE|FUEL)$/;
const physicalUnit = /^(?:EA|EACH|PCS?|BOX(?:ES)?|CASES?|CS|CTN|CARTONS?|BAG|FT|DOZ|TUBE|LB)$/;
const physicalDescription = /\b(?:shipping\s+(?:cartons?|boxes?|bags?|tape|labels?|suppl(?:y|ies)|containers?|tubes?)|delivery\s+(?:hoses?|tubes?|valves?|pumps?)|handling\s+(?:carts?|trays?|bins?))\b/i;
const taxCode = /^(?:SALES\s+TAX|TAX|VAT|GST|HST|PST|USE\s+TAX)(?:\s|$)/i;
const discountCode = /^(?:DISCOUNT|ALLOWANCE)(?:\s|$)/i;
const freightLabel =
  /^(?:(?:prepaid|standard|local|regional|inbound|outbound|ltl|fob|ups|fedex|ground)\s+)*(?:freight|shipping(?:\s*(?:&|and|\/)\s*handling)?|handling|delivery|liftgate)(?:\s+(?:charge|fee|cost|surcharge)s?)?$/i;
const freightCharge =
  /\b(?:freight|shipping|handling|delivery|liftgate|fuel)\s+(?:charges?|fees?|surcharges?|costs?)\b/i;
const classify = (r: Row, qty: string, goodsEvidence?: (sku: string) => boolean) => {
  const code = norm(r.sku);
  const description = (r.description || "").trim();
  if ((code && goodsEvidence?.(code)) || physicalDescription.test(description))
    return "goods";
  if (taxCode.test(code) || (!code && taxCode.test(description))) return "tax";
  if (discountCode.test(code) || (!code && discountCode.test(description))) return "discount";
  if (code) return freightCode.test(code) ? "freight" : "goods";
  if (abs(fixedSigned(qty || "1")) > S || physicalUnit.test(norm(r.uom))) return "goods";
  return freightLabel.test(description) || freightCharge.test(description) ? "freight" : "goods";
};
const billClass = (r: Row, o: Order) =>
  classify(r, r.billed_qty, (sku) => o.items.has(itemKey(o, sku)));
export const receiptState = (r: Row) => {
  if (/void|cancel/i.test(r.transaction_type || "") || /void|cancel|deleted|rejected/i.test(r.receipt_status || "")) return "ignored";
  if (/draft|unposted|pending|\bqc\b|quarantine|hold/i.test(r.receipt_status || "")) return "draft";
  return "posted";
};
export const receiptQuantity = (r: Row) => {
  const q = fixedSigned(r.received_qty);
  return /return|\brtv\b|debit|reversal|reject/i.test(r.transaction_type || "") ? -abs(q) : q;
};
const creditType = (r: Row) => /credit\s*memo|vendor\s*credit|credit\s*note|\bcm\b/i.test(r.transaction_type || "");
function billRows(rows: Row[]) {
  let values = rows;
  if (rows.length > 1 && rows.every((r) => !!r.line_total && fixedSigned(r.line_total) === fixedSigned(rows[0].line_total))) {
    const calculated = rows.map((r) => cents(fixedSigned(r.billed_qty), fixed(r.unit_price)));
    const total = calculated.reduce((s, n) => s + n, 0n);
    if (abs(cost(rows[0]) - total) <= 1n && calculated.some((n) => n !== cost(rows[0])))
      values = rows.map((r, i) => ({ ...r, line_total: dollars(calculated[i]) }));
  }
  return values.map((r) => creditType(r)
    ? { ...r, billed_qty: dec(-abs(fixedSigned(r.billed_qty))),
        line_total: r.line_total ? dec(-abs(fixedSigned(r.line_total))) : "" }
    : r);
}

// Parsed currency text and order totals must use the same scale.
const termAmount = String.raw`\$?\s*((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?)(?!\d|[.,]\d)`;
const freightCap = new RegExp(
  String.raw`\b(?:cap(?:ped\s+at)?|max(?:imum)?|up\s+to|not\s+to\s+exceed)\s*[:=]?\s*${termAmount}`,
  "gi",
);
const freeFreightThreshold = new RegExp(
  String.raw`\b(?:ffa|free(?:\s+freight)?)\s+(?:over|above|from|at\s+least)\s*${termAmount}`,
  "gi",
);
function freightPolicy(
  terms: string,
  value: bigint,
  fallback: bigint | undefined,
) {
  if (fallback !== undefined) return { cap: fallback, unknown: false };
  const thresholds = [...terms.matchAll(freeFreightThreshold)].map((m) =>
    cents(S, fixed(m[1])),
  );
  const threshold = thresholds.find((amount) => value >= amount);
  if (threshold !== undefined)
    return {
      cap: 0n,
      unknown: false,
      freeReason: `PO goods qualify for free freight (threshold ${usd(threshold)}).`,
    };

  if (/\bpick[\s-]*up\b|\bwill[\s-]+call\b|\bcollect\b/i.test(terms))
    return {
      cap: 0n,
      unknown: false,
      freeReason: "PO terms specify customer pickup.",
    };

  const caps = [...terms.matchAll(freightCap)].map((m) => cents(S, fixed(m[1])));
  if (caps.length)
    return { cap: caps.reduce(min), unknown: false };
  if (/\b(?:ppa|prepaid\s*(?:&|and|\+|\/|-)\s*add)\b/i.test(terms))
    return { cap: 0n, unknown: false, uncapped: true };

  if (
    !thresholds.length &&
    (/\b(?:free|ffa)\b/i.test(terms) ||
      /\bprepaid\b(?!\s*(?:&|and|\+|\/|-)\s*add\b)/i.test(terms))
  )
    return {
      cap: 0n,
      unknown: false,
      freeReason: "PO terms specify prepaid or free freight.",
    };

  return { cap: 0n, unknown: !!terms };
}
export const cost = (r: Row) =>
  r.line_total
    ? cents(S, fixedSigned(r.line_total))
    : cents(fixedSigned(r.billed_qty), fixed(r.unit_price));
function group<T>(rows: T[], key: (r: T) => string) {
  const map = new Map<string, T[]>();
  for (const r of rows) {
    const k = key(r);
    if (!map.has(k)) map.set(k, []);
    map.get(k)!.push(r);
  }
  return map;
}
function receiptIndex(rows: Row[]) {
  const index = new Map<
    string,
    {
      rows: Row[];
      net: Map<string, bigint>;
      byLine: Map<string, Map<string, bigint>>;
      drafts: Map<string, bigint>;
      draftLines: Map<string, Map<string, bigint>>;
      unspecified: Set<string>;
    }
  >();
  for (const [po, entries] of group(rows, (r) => poKey(r.po_number))) {
    const net = new Map<string, bigint>();
    const byLine = new Map<string, Map<string, bigint>>();
    const drafts = new Map<string, bigint>();
    const draftLines = new Map<string, Map<string, bigint>>();
    const unspecified = new Set<string>();
    for (const r of entries) {
      const state = receiptState(r);
      if (state === "ignored") continue;
      const sku = norm(r.sku), line = lineKey(r.po_line);
      const qty = receiptQuantity(r);
      const quantityMap = state === "draft" ? drafts : net;
      const lineMap = state === "draft" ? draftLines : byLine;
      quantityMap.set(sku, (quantityMap.get(sku) ?? 0n) + qty);
      if (line) {
        const received = lineMap.get(sku) ?? new Map<string, bigint>();
        received.set(line, (received.get(line) ?? 0n) + qty);
        lineMap.set(sku, received);
      } else if (qty !== 0n && state === "posted") unspecified.add(sku);
    }
    index.set(po, { rows: entries, net, byLine, drafts, draftLines, unspecified });
  }
  return index;
}
type Balance = {
  qty: bigint;
  recv: bigint;
  draft: bigint;
  price: bigint;
  uom: string;
  mixed: boolean;
  billed: bigint;
};
type LineBalance = Balance & { receiptByLine: boolean };
type Item = Balance & {
  unallocated: boolean;
  lines: Map<string, LineBalance>;
  lots: { qty: bigint; price: bigint }[];
};
function fifoValue(item: Item, quantity: bigint, offset = 0n, priceRisk?: (q: bigint, price: bigint) => bigint) {
  let total = 0n;
  for (const lot of item.lots) {
    const skip = min(offset, lot.qty);
    offset -= skip;
    const take = min(quantity, lot.qty - skip);
    total += priceRisk ? priceRisk(take, lot.price) : cents(take, lot.price);
    quantity -= take;
    if (!quantity) break;
  }
  return total;
}
const singleUnit = /^(?:EA|EACH|PC|PCS)$/;
const packUnit = /^(?:BOX(?:ES)?|CASE|CASES|PACK|PK|CTN|DOZ|BAG)$/;
function packConversion(q: bigint, p: bigint, amt: bigint, uom: string, po: Balance) {
  if (q <= 0n || p <= 0n || po.qty <= 0n || po.price <= 0n || p === po.price) return;
  if (abs(amt - cents(po.qty, po.price)) > max(5n, cents(po.qty, po.price) / 200n)) return;
  const forward = packUnit.test(uom) && singleUnit.test(po.uom);
  const reverse = singleUnit.test(uom) && packUnit.test(po.uom);
  if (!forward && !reverse) return;
  const larger = forward ? po.qty : q, smaller = forward ? q : po.qty;
  if (larger % smaller) return;
  const factor = larger / smaller;
  const largePrice = forward ? p : po.price, smallPrice = forward ? po.price : p;
  if (factor < 2n || factor > 1000n || abs(largePrice - smallPrice * factor) * 100n >= smallPrice) return;
  return { qty: po.qty, price: forward ? roundedDivide(p, factor) : p * factor };
}
type Order = {
  rows: Row[];
  gr: Row[];
  items: Map<string, Item>;
  skuAliases: Map<string, string | null>;
  poLines: Map<string, Row[]>;
  vendor: string;
  ambiguous: boolean;
  value: bigint;
  payable: bigint;
  goodsLines: number;
  used: bigint;
  cap: bigint;
  freightTerms: string;
  freightUnknown: boolean;
  freightUncapped: boolean;
  freeFreightReason?: string;
  freight: bigint;
  consolidated: boolean;
};
function indexOrders(pos: Row[], receipts: ReturnType<typeof receiptIndex> | null) {
  const byPo = group(pos, (r) => poKey(r.po_number));
  const orders = new Map<string, Order>();
  for (const [k, rows] of byPo) {
    const ledger = receipts?.get(k);
    const items = new Map<string, Item>();
    const skuAliases = new Map<string, string | null>();
    for (const row of rows) {
      const sku = norm(row.sku);
      const label = looseSku(sku);
      if (skuAliases.has(label) && skuAliases.get(label) !== sku) skuAliases.set(label, null);
      else skuAliases.set(label, sku);
    }
    const canonical = (sku: string) => skuAliases.get(looseSku(sku)) ?? sku;
    const quantities = (map: Map<string, bigint> | undefined) => {
      const out = new Map<string, bigint>();
      for (const [k, n] of map ?? []) {
        const key = canonical(k);
        out.set(key, (out.get(key) ?? 0n) + n);
      }
      return out;
    };
    const lineQuantities = (map: Map<string, Map<string, bigint>> | undefined) => {
      const out = new Map<string, Map<string, bigint>>();
      for (const [sku, lines] of map ?? []) {
        const key = canonical(sku), target = out.get(key) ?? new Map<string, bigint>();
        for (const [line, n] of lines) target.set(line, (target.get(line) ?? 0n) + n);
        out.set(key, target);
      }
      return out;
    };
    const net = quantities(ledger?.net), drafts = quantities(ledger?.drafts);
    const postedLines = lineQuantities(ledger?.byLine), draftLines = lineQuantities(ledger?.draftLines);
    const unspecified = new Set([...(ledger?.unspecified ?? [])].map(canonical));
    const poLines = group(rows.filter((r) => lineKey(r.po_line)), (r) => lineKey(r.po_line));
    let value = 0n,
      goodsLines = 0,
      numericCap: bigint | undefined,
      feeLines: bigint | undefined;
    for (const r of rows) {
      const s = norm(r.sku),
        q = fixed(r.ordered_qty),
        p = fixed(r.unit_price);
      if (r.agreed_freight)
        numericCap = max(numericCap ?? 0n, cents(S, fixed(r.agreed_freight)));
      const kind = classify(r, r.ordered_qty, (sku) => net.has(sku));
      if (kind === "freight") {
        feeLines = (feeLines ?? 0n) + cents(q, p);
        continue;
      }
      if (kind !== "goods") continue;
      goodsLines++;
      value += cents(q, p);
      const prev = items.get(s);
      const itemLines = prev?.lines ?? new Map<string, LineBalance>();
      const line = lineKey(r.po_line);
      if (line) {
        const previous = itemLines.get(line);
        itemLines.set(line, {
          qty: (previous?.qty ?? 0n) + q,
          price: p,
          recv: postedLines.get(s)?.get(line) ?? 0n,
          draft: draftLines.get(s)?.get(line) ?? 0n,
          uom: norm(r.uom),
          billed: 0n,
          receiptByLine: !unspecified.has(s),
          mixed: !!previous && (previous.mixed || previous.price !== p),
        });
      }
      items.set(s, {
        qty: (prev?.qty || 0n) + q,
        price: p,
        recv: net.get(s) ?? 0n,
        draft: drafts.get(s) ?? 0n,
        uom: prev && prev.uom !== norm(r.uom) ? "" : norm(r.uom),
        billed: 0n,
        unallocated: false,
        mixed: !!prev && (prev.mixed || prev.price !== p),
        lines: itemLines,
        lots: prev?.lots ?? [],
      });
      items.get(s)!.lots.push({ qty: q, price: p });
    }
    const payable = receipts
      ? Array.from(items.values()).reduce(
          (a, it) => a + fifoValue(it, max(0n, min(it.qty, it.recv))),
          0n,
        )
      : value;
    const freightTerms = [
      ...new Set(rows.map((r) => r.freight_terms || "").filter(Boolean)),
    ].join("; ");
    const policy = freightPolicy(freightTerms, value, numericCap ?? feeLines);
    orders.set(k, {
      rows,
      gr: ledger?.rows ?? [],
      items,
      skuAliases,
      poLines,
      vendor: vendorKey(rows[0].vendor_name),
      ambiguous: new Set(rows.map((r) => vendorKey(r.vendor_name))).size > 1,
      value,
      payable,
      goodsLines,
      used: 0n,
      freightTerms,
      freightUnknown: policy.unknown,
      freightUncapped: policy.uncapped ?? false,
      freeFreightReason: policy.freeReason,
      freight: 0n,
      cap: policy.cap,
      consolidated: false,
    });
  }
  return orders;
}
export function audit(
  pos: Row[],
  gr: Row[] | null,
  lines: Row[],
  rules: Rules = defaults,
): Bill[] {
  return reconcile(pos, gr, lines, rules).bills;
}
export function reconcile(
  pos: Row[],
  gr: Row[] | null,
  lines: Row[],
  rules: Rules = defaults,
) {
  const receipts = gr ? receiptIndex(gr) : null;
  const receiptWarnings: ReceiptWarning[] = [];
  for (const [po, ledger] of receipts ?? []) {
    for (const [sku, quantity] of ledger.net) {
      if (quantity < 0n)
        receiptWarnings.push({ po: ledger.rows[0].po_number || po, sku, quantity });
    }
  }
  const orders = indexOrders(pos, receipts),
    bills: Bill[] = [];
  const dmy = dayFirst(lines.map((r) => r.invoice_date || ""));
  const date = (s: string) => dateValue(s, dmy);
  const invoicedPOs = new Set<string>();
  for (const row of lines) {
    const po = poKey(row.po_number) || poKey(row.invoice_number);
    if (orders.get(po)?.vendor === vendorKey(row.vendor_name)) invoicedPOs.add(po);
  }
  const unbilledReceipts: UnbilledReceipt[] = [];
  for (const [po, ledger] of receipts ?? []) {
    const order = orders.get(po);
    if (!order || order.ambiguous || invoicedPOs.has(po)) continue;
    for (const [sku, quantity] of ledger.net) {
      if (quantity > 0n && order.items.has(itemKey(order, sku)))
        unbilledReceipts.push({ po: order.rows[0].po_number, sku, quantity });
    }
  }
  for (const [id, rawRows] of group(lines, (r) => {
    const voucher = norm(r.voucher_number);
    return JSON.stringify([vendorKey(r.vendor_name), voucher ? "voucher" : "invoice", voucher || norm(r.invoice_number)]);
  })) {
    const rows = billRows(rawRows);
    const r = rows[0];
    const total = rows.reduce((a, r) => a + cost(r), 0n);
    bills.push({
      id,
      number: r.invoice_number,
      voucher: r.voucher_number || "",
      paid: rows.every(isPaid),
      credit: total < 0n || rows.every(creditType),
      creditGap: 0n,
      unverified: 0n,
      vendor: r.vendor_name,
      date: r.invoice_date || "",
      lines: rows,
      total,
      risk: 0n,
      issues: [],
      orders: [],
      receipts: [],
    });
  }
  // Earlier dated originals consume quantities before later invoices. Stable file order breaks ties.
  const chronological = (b: Bill) => Number.isFinite(date(b.date)) ? date(b.date) : Number.MAX_SAFE_INTEGER;
  bills.sort((a, b) => chronological(a) - chronological(b));
  const duplicateVouchers = new Map<string, { first: Bill; others: Bill[] }>();
  for (const candidates of group(
    bills.filter((b) => b.voucher),
    (b) => JSON.stringify([vendorKey(b.vendor), norm(b.number), b.credit]),
  ).values()) {
    if (candidates.length < 2) continue;
    // Paid history is the reference when possible; consume this invoice only once.
    const first = candidates.find((b) => b.paid) ?? candidates[0];
    const others = candidates.filter((b) => b !== first);
    for (const b of candidates) duplicateVouchers.set(b.id, { first, others });
  }
  const exactInvoice = (b: Bill) =>
    JSON.stringify([vendorKey(b.vendor), b.credit, norm(b.number)]);
  const paidInvoices = new Map(bills.filter((b) => b.paid).map((b) => [exactInvoice(b), b]));
  const normalizedDuplicates = new Map<string, Bill>();
  const exactKey = (b: Bill) => JSON.stringify([vendorKey(b.vendor), b.credit, fingerprint(b.number)]);
  for (const candidates of group(bills, exactKey).values()) {
    const original = candidates.find((b) => b.paid) ??
      candidates.find((b) => norm(b.number).replace(/\s/g, "").replace(/(^|[^\d])0+(?=\d)/g, "$1") === fingerprint(b.number)) ??
      candidates[0];
    for (const b of candidates) if (b !== original) normalizedDuplicates.set(b.id, original);
  }
  const amounts = new Map<string, Bill[]>();
  const booked = new Set<string>();
  const validPO = (k: string, vendor: string) => {
    const o = orders.get(k);
    return o && !o.ambiguous && o.vendor === vendor ? o : undefined;
  };
  const fullyUncovered = (rows: Row[], o: Order) => {
    const quantity = new Map<string, bigint>();
    for (const r of rows) {
      if (billClass(r, o) !== "goods") continue;
      const sku = itemKey(o, norm(r.sku)), item = o.items.get(sku);
      if (!item) continue;
      const q = fixedSigned(r.billed_qty);
      const conv = packConversion(q, fixed(r.unit_price), cost(r), norm(r.uom), item.lines.get(lineKey(r.po_line)) ?? item);
      quantity.set(sku, (quantity.get(sku) ?? 0n) + (conv?.qty ?? q));
    }
    return quantity.size > 0 && [...quantity].every(([sku, q]) => {
      const it = o.items.get(sku)!;
      return q > 0n && max(0n, (gr ? min(it.qty, it.recv) : it.qty) - it.billed) === 0n;
    });
  };
  for (const bill of bills) {
    const vendor = vendorKey(bill.vendor);
    const flag = (
      code: string,
      message: string,
      risk = 0n,
      critical = true,
      sku = "",
    ) => bill.issues.push({ code, message, risk, critical, sku });
    const groups = group(bill.lines, (r) => poKey(r.po_number));
    for (const [k] of groups) {
      const o = orders.get(k || poKey(bill.number));
      if (o) {
        bill.orders.push(...o.rows);
        bill.receipts.push(...o.gr);
      }
    }
    const voucherDuplicate = duplicateVouchers.get(bill.id);
    if (voucherDuplicate) {
      const { first, others } = voucherDuplicate;
      const peers = bill === first ? others : [first, ...others.filter((b) => b !== bill)];
      const risk = bill === first || bill.paid ? 0n : max(0n, bill.total);
      flag("E06", `Supplier invoice ${bill.number} was also entered under ${peers.map((b) => b.voucher).join(", ")}. Verify which voucher to keep.`, risk);
      if (bill !== first) {
        bill.risk = risk;
        continue;
      }
    }
    // A historical payment is authoritative even if the open entry is dated earlier.
    const paidCopy = !bill.paid && !voucherDuplicate && paidInvoices.get(exactInvoice(bill));
    if (paidCopy) {
      bill.risk = max(0n, bill.total);
      flag("E06", `Supplier invoice ${bill.number} was already paid${paidCopy.voucher ? ` under ${paidCopy.voucher}` : ""}. Verify before paying.`, bill.risk);
      continue;
    }
    let duplicate = normalizedDuplicates.get(bill.id);
    const ak = (v: bigint) => JSON.stringify([vendor, bill.credit, v.toString()]);
    if (!duplicate && !bill.paid && !voucherDuplicate && !bill.credit)
      for (const t of [bill.total, bill.total - 1n, bill.total + 1n]) {
        duplicate = amounts.get(ak(t))?.find(
          (other) => {
            const otherPOs = new Set(other.lines.map((r) => poKey(r.po_number)).filter((k) => validPO(k, vendor)));
            const currentPOs = [...groups].filter(([k]) => validPO(k, vendor));
            const nearby = Math.abs(date(bill.date) - date(other.date)) <= 14 * 86400000;
            if (!currentPOs.length && !otherPOs.size) return nearby;
            if (!nearby || !currentPOs.length || !otherPOs.size) return false;
            // Distinct known PO scopes, or distinguishable SKUs, are not duplicates.
            if (currentPOs.some(([k]) => !otherPOs.has(k)) ||
                otherPOs.size !== currentPOs.length) return false;
            return currentPOs.some(([k, rs]) => {
              const o = validPO(k, vendor)!;
              const otherItems = new Set(other.lines.filter((r) => poKey(r.po_number) === k && billClass(r, o) === "goods").map((r) => itemKey(o, norm(r.sku))));
              return rs.some((r) => otherItems.has(itemKey(o, norm(r.sku)))) && fullyUncovered(rs, o);
            });
          },
        );
        if (duplicate) break;
      }
    if (duplicate && !bill.paid && !voucherDuplicate) {
      flag(
        "E06",
        `Possible duplicate of ${duplicate.number}${duplicate.date ? " (" + duplicate.date + ")" : ""}: ${usd(duplicate.total)}. Verify before paying.`,
        max(0n, bill.total),
      );
      bill.risk = max(0n, bill.total);
      continue;
    }
    if (!amounts.has(ak(bill.total))) amounts.set(ak(bill.total), []);
    amounts.get(ak(bill.total))!.push(bill);
    booked.add(bill.id);
    for (const [k, rows] of groups) {
      const o = orders.get(k);
      if (!o || o.ambiguous || o.vendor !== vendor) {
        bill.unverified += max(0n, rows.reduce((s, r) => s + cost(r), 0n));
        flag(
          "E07",
          !o
            ? orders.has(poKey(bill.number))
              ? "Possible OCR swap: PO number appears in the invoice number field."
              : `No matching purchase order for ${rows[0].po_number || "this bill"}.`
            : "Vendor mismatch on PO: the purchase order does not uniquely match this bill's vendor.",
          0n,
          !!o && !o.ambiguous && o.vendor !== vendor,
        );
        continue;
      }
      let goods = 0n,
        groupRisk = 0n;
      let discounts = 0n;
      const merged = rows.some(
        (r) =>
          billClass(r, o) === "goods" &&
          !o.poLines.get(lineKey(r.po_line))?.some((p) => !!norm(p.sku)) &&
          (!norm(r.sku) || (!o.items.has(itemKey(o, norm(r.sku))) && o.items.has(""))),
      );
      for (const r of rows) {
        const rawQty = fixedSigned(r.billed_qty),
          amt = cost(r),
          rawPrice = fixed(r.unit_price),
          line = lineKey(r.po_line),
          referenced = o.poLines.get(line),
          inferred = !norm(r.sku) && referenced?.length === 1 ? norm(referenced[0].sku) : "",
          sku = itemKey(o, norm(r.sku) || inferred);
        let q = amt < 0n ? min(0n, rawQty) : rawQty, p = rawPrice;
        const issue = (c: string, m: string, n = 0n, crit = true) =>
          flag(c, m, n, crit, sku);
        const kind = billClass(inferred ? { ...r, sku: inferred } : r, o);
        if (kind === "tax") continue;
        if (kind === "discount" && amt <= 0n) {
          discounts += amt;
          continue;
        }
        if (kind === "discount")
          issue("E08", `Discount line is a positive charge of ${usd(amt)}. Verify its sign.`, max(0n, amt));
        const validReference = !line || !o.poLines.size ||
          (!!referenced && (!sku || referenced.some((p) => norm(p.sku) === sku)));
        if (!validReference) {
          bill.unverified += max(0n, amt);
          issue(
            "PO_LINE",
            !referenced
              ? `PO line ${r.po_line} does not exist on ${r.po_number}. Verify the PO line reference.`
              : `PO line ${r.po_line} on ${r.po_number} does not match item ${sku}. Verify the PO line reference.`,
          );
          // A bad line reference must not consume a different line's receipts.
          continue;
        }
        const calculated = cents(rawQty, rawPrice);
        const expected = amt < 0n && calculated > 0n ? -calculated : calculated;
        const mathTolerance = max(5n, abs(expected) / 200n);
        if (r.line_total && amt > expected && amt - expected > mathTolerance) {
          const diff = amt > 0n ? amt - expected : 0n;
          issue(
            "E08",
            `Invoice line math error: ${usd(amt)} billed vs ${usd(expected)} from quantity × price.`,
            diff,
          );
          groupRisk += diff;
        }
        if (q > 0n && amt >= 0n && amt < calculated)
          p = roundedDivide(amt * S * 100n, q);
        if (kind === "freight") {
          if (o.freightUncapped) {
            if (amt > 25000n || (amt > 0n && o.value > 0n && amt * 100n > o.value * 15n))
              issue("E05", `Verify freight receipt: ${usd(amt)} charged under prepaid-and-add terms.`, 0n, false);
            continue;
          }
          if (o.freightUnknown) {
            o.freight += amt;
            if (amt > 0n)
              issue(
                "E05",
                `Check the PO freight terms (“${o.freightTerms}”) against the billed ${usd(amt)} charge.`,
                0n,
                false,
              );
            continue;
          }
          const excess = max(0n, amt - max(0n, o.cap - o.freight));
          o.freight += amt;
          const free = cents(S, fixed(rules.freight));
          if (o.freight - o.cap > free && excess > 0n)
            issue(
              "E05",
              `Freight billed ${usd(o.freight)}; PO allows ${usd(o.cap)}.${o.freeFreightReason ? ` ${o.freeFreightReason}` : ""}`,
              excess,
              excess > 2500n,
            );
          continue;
        }
        goods += amt;
        if (!sku || (!o.items.has(sku) && o.items.has(""))) continue;
        const it = o.items.get(sku);
        if (!it) {
          issue("ITEM", `Item ${sku} was not found on this PO.`, max(0n, amt), false);
          groupRisk += max(0n, amt);
          continue;
        }
        const allocation = validReference ? it.lines.get(line) : undefined;
        const priced = allocation ?? it;
        const pack = packConversion(q, p, amt, norm(r.uom), priced);
        if (pack) {
          issue("UOM", `UOM pack-size conversion: ${dec(q)} ${r.uom} @ ${usd(cents(S, p))} matches ${dec(pack.qty)} ${priced.uom} @ ${usd(cents(S, priced.price))}.`, 0n, false);
          ({ qty: q, price: p } = pack);
        }
        const split = it.lines.size > 1;
        if (!line && split) {
          issue(
            "E04",
            `Item ${sku} spans ${it.lines.size} PO lines (${[...it.lines.keys()].join(", ")}), but the bill has no PO line. Verify the allocation.`,
            0n,
            false,
          );
        } else if (allocation && split && (it.unallocated || (gr && !allocation.receiptByLine))) {
          issue("E04", `Some receipts or bills for ${sku} have no PO line. Verify the allocation across PO lines.`, 0n, false);
        }
        const remaining = (limit: bigint, billed: bigint) =>
          max(0n, max(0n, limit) - billed);
        const lineReceipt = allocation && !it.unallocated && allocation.receiptByLine
          ? allocation
          : it;
        const lineOrder = allocation && !it.unallocated ? allocation : it;
        const receiptAvailable = min(
          remaining(it.recv, it.billed),
          remaining(lineReceipt.recv, lineReceipt.billed),
        );
        const orderAvailable = min(
          remaining(it.qty, it.billed),
          remaining(lineOrder.qty, lineOrder.billed),
        );
        const shortage = gr ? max(0n, q - receiptAvailable) : 0n,
          over = max(0n, q - orderAvailable);
        const blocked = max(shortage, over);
        if (shortage > 0n)
          issue(
            "E01",
            `${dec(lineReceipt.billed + q)} billed to date; only ${dec(lineReceipt.recv)} received for ${sku}${lineReceipt !== it ? ` on PO line ${r.po_line}` : ""}.${lineReceipt.draft > 0n ? ` Receipt not posted / Pending QC: ${dec(lineReceipt.draft)} in Draft status.` : ""}`,
            cents(shortage, p),
          );
        if (over > shortage)
          issue(
            "E02",
            `${dec(lineOrder.billed + q)} billed to date; ${dec(lineOrder.qty)} ordered for ${sku}${lineOrder !== it ? ` on PO line ${r.po_line}` : ""}.`,
            cents(over - shortage, p),
          );
        groupRisk += cents(blocked, p);
        const tolerance = (price: bigint) =>
          rules.price === "strict"
            ? 0n
            : rules.price === "default"
              ? max(200n, (price * 5n) / 1000n)
              : (price * BigInt(rules.price === "1%" ? 1 : 2)) / 100n;
        if (it.mixed && !allocation && q > 0n) {
          const risk = fifoValue(it, q - blocked, max(0n, it.billed), (covered, price) =>
            p > price + tolerance(price) ? cents(covered, p - price) : 0n,
          );
          if (risk > 0n) {
            issue("E03", `Billed unit price ${dec(p)} exceeds FIFO PO prices for the covered units of ${sku}.`, risk);
            groupRisk += risk;
          }
          issue("PRICE", "Multiple PO prices for this SKU; FIFO applied. Verify the line allocation.", 0n, false);
        } else if (priced.mixed)
          issue(
            "PRICE",
            "Multiple PO prices for this SKU. Verify the line allocation.",
            0n,
            false,
          );
        else if (q > 0n && amt >= 0n && p > priced.price + tolerance(priced.price)) {
          const risk = cents(q - blocked, p - priced.price);
          groupRisk += risk;
          issue(
            "E03",
            `${priced.price > 0n && p * 10n >= priced.price * 95n && p * 10n <= priced.price * 105n ? "10x Decimal Drift! " : ""}Unit price ${dec(p)} vs PO ${dec(priced.price)} for ${sku}.`,
            risk,
          );
        }
        it.billed += q;
        if (allocation) allocation.billed += q;
        else if (q !== 0n) it.unallocated = true;
      }
      goods += discounts;
      if (merged || o.consolidated) {
        const excess = max(0n, goods - max(0n, o.payable - o.used));
        const tol =
          rules.price === "strict"
            ? 0n
            : rules.price === "default"
              ? max(2n, (o.payable * 5n) / 1000n)
              : (o.payable * BigInt(rules.price === "1%" ? 1 : 2)) / 100n;
        const risk = excess > tol ? max(0n, excess - groupRisk) : 0n;
        const billed = o.used + goods;
        if (goods > 0n)
          flag(
            "E04",
            `Consolidated goods (${o.goodsLines} PO ${o.goodsLines === 1 ? "line" : "lines"}): ${usd(billed)} billed to date vs ${usd(o.payable)} ${gr ? "received" : "ordered"}.${billed === o.payable ? " Goods total matches." : ""} Verify the item breakdown.`,
            risk,
            risk > 0n,
          );
        o.consolidated = true;
      }
      o.used += goods;
    }
    bill.risk = min(
      max(0n, bill.total),
      bill.issues.reduce((s, i) => s + max(0n, i.risk), 0n),
    );
    bill.unverified = min(bill.unverified, max(0n, bill.total - bill.risk));
  }
  const originals = group(bills.filter((b) => !b.credit && booked.has(b.id)), exactInvoice);
  const creditBalances = new Map<Balance, { bill: Bill; sku: string; po: string; original: string; price: bigint }>();
  for (const bill of bills) {
    if (!bill.credit || bill.paid || !booked.has(bill.id)) continue;
    for (const r of bill.lines) {
      if (!r.original_invoice) continue;
      const vendor = vendorKey(bill.vendor), po = poKey(r.po_number);
      const o = validPO(po, vendor), sku = o ? itemKey(o, norm(r.sku)) : norm(r.sku);
      const item = o?.items.get(sku), line = lineKey(r.po_line);
      const original = originals.get(JSON.stringify([vendor, false, norm(r.original_invoice)]));
      const matched = original?.length === 1 ? original[0].lines.filter((p) =>
        poKey(p.po_number) === po && o && itemKey(o, norm(p.sku)) === sku &&
        (!line || !lineKey(p.po_line) || lineKey(p.po_line) === line),
      ) : [];
      if (!matched.length || !item) {
        bill.issues.push({ code: "CREDIT_LINK", message: `Verify credit reference ${r.original_invoice}: no unique original invoice line matches the supplier, PO and item.`, risk: 0n, critical: false, sku });
        continue;
      }
      if (!gr) continue;
      const allocated = item.lines.get(line);
      const balance = allocated?.receiptByLine && !item.unallocated ? allocated : item;
      const paidAmount = matched.reduce((sum, p) => sum + cost(p), 0n);
      const paidQty = matched.reduce((sum, p) => {
        const quantity = fixedSigned(p.billed_qty);
        const pack = packConversion(quantity, fixed(p.unit_price), cost(p), norm(p.uom), allocated ?? item);
        return sum + (pack?.qty ?? quantity);
      }, 0n);
      const price = paidQty > 0n ? roundedDivide(paidAmount * S * 100n, paidQty) : balance.price;
      creditBalances.set(balance, { bill, sku, po: r.po_number, original: r.original_invoice, price });
    }
  }
  for (const [balance, { bill, sku, po, original, price }] of creditBalances) {
    const missing = max(0n, balance.billed - max(0n, balance.recv));
    if (!missing) continue;
    const gap = cents(missing, price);
    bill.creditGap += gap;
    bill.issues.push({ code: "CREDIT_SHORT", message: `${po} / ${sku}: ${dec(balance.billed)} net billed vs ${dec(balance.recv)} net received after credits; request ${usd(gap)} additional credit for ${original}.`, risk: 0n, critical: false, sku });
  }
  return { bills, receiptWarnings, unbilledReceipts };
}
