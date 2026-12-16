import { fixed, fixedSigned, S, dec, abs, roundedDivide } from "../../lib/money";
import { dateValue, dayFirst } from "../../lib/dates";
export type Slot = "po" | "receipts" | "bills";
export const slots: Slot[] = ["po", "receipts", "bills"];
export const titles: Record<Slot, string> = {
  po: "Purchase orders",
  receipts: "Goods receipts",
  bills: "Vendor bills",
};
const aliases: Record<string, string[]> = {
  po_number: [
    "PO Number",
    "PO #",
    "PO_No",
    "Document Number",
    "Order #",
    "PO No",
    "Purchase Order",
    "Created From",
    "Order Ref",
    "PO Ref",
    "Customer PO",
  ],
  vendor_name: ["Vendor", "Vendor Name", "Supplier", "Company Name"],
  po_line: ["PO Line", "PO Line No", "Purchase Order Line", "Order Line"],
  voucher_number: ["AP Voucher No", "AP Voucher Number", "Voucher No", "Voucher Number"],
  payment_status: ["Payment Status", "Bill Payment Status"],
  transaction_type: ["Transaction Type", "Document Type", "Doc Type", "Type"],
  original_invoice: ["Original Vendor Invoice No", "Original Invoice No", "Original Invoice Number", "Applied To Invoice"],
  sku: [
    "SKU",
    "Item",
    "Part Number",
    "Part No",
    "Item No",
    "Part #",
    "Item Code",
    "Product",
  ],
  description: [
    "Description",
    "Memo",
    "Item Description",
    "Line Memo",
    "Line Description",
    "Invoice Description",
  ],
  uom: ["UOM", "Unit of Measure", "Unit"],
  ordered_qty: [
    "Ordered Qty",
    "Qty Ordered",
    "Qty",
    "Quantity",
    "PO Qty",
    "Order Qty",
  ],
  unit_price: [
    "Unit Price",
    "Rate",
    "Unit Cost",
    "Unit Cost USD",
    "PO Price",
    "Agreed Price",
    "Price",
    "Billed Rate",
    "Cost",
  ],
  agreed_freight: [
    "Agreed Freight",
    "Freight Cap",
    "Shipping Allowance",
    "Max Freight",
  ],
  freight_terms: ["Freight Terms", "Shipping Terms", "Freight Allowance Terms"],
  received_qty: [
    "Received Qty",
    "Qty Received",
    "Qty Recv",
    "Quantity Change",
    "Accepted Qty",
    "Net Qty",
    "Quantity",
    "Qty",
  ],
  receipt_id: [
    "Receipt #",
    "Receipt ID",
    "Receipt No",
    "GRN",
    "Packing Slip #",
    "Packing Slip",
    "RCV ID",
    "BOL #",
  ],
  receipt_date: [
    "Receipt Date",
    "Date Received",
    "Date Recv",
    "Transaction Date",
    "Posting Date",
    "Date",
  ],
  receipt_status: ["Posting Status", "Receipt Status", "Status"],
  invoice_number: [
    "Invoice Number",
    "Invoice #",
    "Vendor Invoice No",
    "Vendor Invoice Number",
    "Bill #",
    "Bill Ref",
    "Ref No",
    "Doc #",
  ],
  invoice_date: ["Invoice Date", "Bill Date", "Date"],
  billed_qty: ["Billed Qty", "Qty Billed", "Qty", "Quantity", "Invoiced Qty"],
  line_total: [
    "Line Amount",
    "Line Amount USD",
    "Extended Amount",
    "Line Total",
    "Net Amount",
    "Amount",
    "Total",
  ],
};
export const fields: Record<Slot, string[]> = {
  po: [
    "po_number",
    "po_line",
    "vendor_name",
    "sku",
    "description",
    "uom",
    "ordered_qty",
    "unit_price",
    "agreed_freight",
    "freight_terms",
  ],
  receipts: [
    "po_number",
    "po_line",
    "sku",
    "received_qty",
    "receipt_id",
    "receipt_date",
    "receipt_status",
    "transaction_type",
  ],
  bills: [
    "invoice_number",
    "voucher_number",
    "payment_status",
    "transaction_type",
    "original_invoice",
    "vendor_name",
    "po_number",
    "po_line",
    "sku",
    "description",
    "uom",
    "invoice_date",
    "billed_qty",
    "unit_price",
    "line_total",
  ],
};
export const required: Record<Slot, string[]> = {
  po: ["po_number", "vendor_name", "ordered_qty", "unit_price"],
  receipts: ["po_number", "sku", "received_qty"],
  bills: ["invoice_number", "vendor_name"],
};
export const cleanCell = (s: string) => s.replace(/^[\s\u200B\uFEFF]+|[\s\u200B\uFEFF]+$/g, "");
const key = (s: string) => s.toLowerCase().replace(/[\s.#_\-/()]/g, "");
const knownHeaders = new Set(Object.entries(aliases).flatMap(([f, names]) => [f, ...names]).map(key));
export function headerScore(cells: string[]) {
  const populated = cells.map(cleanCell).filter(Boolean);
  const hits = new Set(populated.map(key).filter((h) => knownHeaders.has(h))).size;
  const numbers = populated.filter((s) => {
    try { fixedSigned(s); return true; } catch { return false; }
  }).length;
  return { hits, score: populated.length + hits * 5 - numbers * 4 };
}
export type MapCols = Record<string, string>;
export const label = (f: string) => aliases[f][0];
export function autoMap(slot: Slot, headers: string[]): MapCols {
  const claimed = new Set<string>();
  return Object.fromEntries(
    fields[slot].map((f) => {
      const names = f === "line_total"
        ? [...aliases[f].slice(0, 5), f, ...aliases[f].slice(5)]
        : [f, ...aliases[f], ...(slot === "po" && f === "po_line" ? ["Line", "Line No"] : [])];
      const header = names.map((a) => headers.find((h) => !claimed.has(h) && key(h) === key(a))).find(Boolean) || "";
      if (header) claimed.add(header);
      return [f, header];
    }),
  );
}
export type Row = Record<string, string>;
export type Sheet = {
  name: string;
  headers: string[];
  rows: string[][];
  numericRows?: string[][];
  rowNumbers?: number[];
};
export function missingColumns(slot: Slot, map: MapCols) {
  const missing = required[slot].filter((f) => !map[f]);
  if (slot === "bills" && !map.line_total)
    missing.push(...["billed_qty", "unit_price"].filter((f) => !map[f]));
  return missing;
}
export function mapped(slot: Slot, sheet: Sheet, map: MapCols): Row[] {
  const missing = missingColumns(slot, map);
  if (missing.length)
    throw Error(`Choose a column for ${missing.map(label).join(", ")}.`);
  const chosen = Object.values(map).filter(Boolean);
  if (new Set(chosen).size !== chosen.length)
    throw Error("Use a different column for each field.");
  const numeric = new Set([
    "ordered_qty",
    "unit_price",
    "agreed_freight",
    "received_qty",
    "billed_qty",
    "line_total",
  ]);
  const signed = new Set(
    slot === "receipts"
      ? ["received_qty"]
      : slot === "bills"
        ? ["billed_qty", "line_total"]
        : [],
  );
  const indexes = fields[slot].map(
    (f) => [f, sheet.headers.indexOf(map[f])] as const,
  );
  const dt = slot === "bills" ? "invoice_date" : slot === "receipts" ? "receipt_date" : "";
  const dtIndex = dt ? sheet.headers.indexOf(map[dt]) : -1;
  const dmy = dtIndex >= 0 && dayFirst(sheet.rows.map((r) => cleanCell(r[dtIndex] || "")));
  const result: Row[] = [];
  let parent: Row | undefined;
  let previousRow = 0;
  const id = slot === "bills" ? "invoice_number" : "po_number";
  for (const [i, cells] of sheet.rows.entries()) {
    const rowNumber = sheet.rowNumbers?.[i] ?? i + 1;
    if (rowNumber !== previousRow + 1) parent = undefined;
    previousRow = rowNumber;
    const r: Row = Object.fromEntries(
      indexes.map(([f, j]) => [
        f,
        cleanCell(numeric.has(f)
          ? (sheet.numericRows?.[i]?.[j] ?? cells[j] ?? "")
          : cells[j] || ""),
      ]),
    );
    const qty = r.ordered_qty || r.received_qty || r.billed_qty;
    const summary = /^(?:grand\s+)?total\b|^sub[\s-]?total\b|^sum\b/i;
    const data = qty || r.line_total || r.unit_price;
    const heading = cells.filter((v) => cleanCell(v)).length === 1 && cleanCell(cells[0] || "");
    if (
      !Object.values(r).some(Boolean) ||
      ((!r.sku || !qty) && cells.some((v) => summary.test(cleanCell(v)))) ||
      (heading && !data && !r.sku && !/^\d/.test(heading))
    ) {
      parent = undefined;
      continue;
    }
    if (slot !== "receipts") {
      const same = (a = "", b = "") => cleanCell(a).toUpperCase() === cleanCell(b).toUpperCase();
      const detail = (r.sku || r.description) && (qty || r.line_total);
      const compatible = parent &&
        (!r.vendor_name || same(r.vendor_name, parent.vendor_name)) &&
        (!r.voucher_number || !parent.voucher_number || same(r.voucher_number, parent.voucher_number));
      if (detail && parent && compatible && (!r[id] || same(r[id], parent[id]))) {
        r[id] ||= parent[id];
        r.vendor_name ||= parent.vendor_name;
        if (slot === "bills") {
          for (const f of ["po_number", "voucher_number", "invoice_date", "payment_status", "transaction_type", "original_invoice"])
            r[f] ||= parent[f];
        }
      }
      parent = r[id] ? r : undefined;
    }
    for (const f of fields[slot]) {
      if (required[slot].includes(f) && !r[f])
        throw Error(`Data row ${rowNumber}: ${label(f)} is blank.`);
      if (r[f] && numeric.has(f))
        try {
          fixed(r[f], signed.has(f));
        } catch {
          throw Error(
            `Data row ${rowNumber}: check ${label(f)} “${r[f]}”. Use a ${signed.has(f) ? "number" : "non-negative number"} with up to 4 decimals.`,
          );
        }
    }
    if (slot === "bills") {
      const q = r.billed_qty ? fixedSigned(r.billed_qty) : undefined;
      const p = r.unit_price ? fixed(r.unit_price) : undefined;
      const amount = r.line_total ? fixedSigned(r.line_total) : undefined;
      if (amount === undefined && (q === undefined || p === undefined))
        throw Error(`Data row ${rowNumber}: provide a line amount or both quantity and unit price.`);
      if (amount !== undefined) {
        if (q === undefined && p === undefined) {
          r.billed_qty = amount < 0n ? "-1" : "1";
          r.unit_price = dec(abs(amount));
        } else if (p === undefined) {
          if (!q && amount) throw Error(`Data row ${rowNumber}: cannot infer unit price from zero quantity.`);
          r.unit_price = q ? dec(roundedDivide(abs(amount) * S, abs(q))) : "0";
        } else if (q === undefined) {
          if (!p && amount) throw Error(`Data row ${rowNumber}: cannot infer quantity from zero unit price.`);
          r.billed_qty = p ? dec(roundedDivide(amount * S, p)) : "0";
        }
      }
    }
    if (dt && r[dt]) {
      const value = dateValue(r[dt], dmy);
      r[dt] = Number.isFinite(value) ? new Date(value).toISOString().slice(0, 10) : "";
    }
    result.push(r);
  }
  if (!result.length) throw Error("No transaction rows found after excluding headings and totals.");
  return result;
}
// Only offer a workbook tab to another slot if its title and all required columns agree.
export function namedWorksheet(slot: Slot, sheets: Sheet[]) {
  const names = {
    po: /^(?:\d+[_ .-]*)?(?:open[_ .-]*)?(?:purchase[_ .-]*orders?|pos?)$/,
    receipts:
      /^(?:\d+[_ .-]*)?(?:(?:warehouse|goods)[_ .-]*)?(?:receipts?|receiving(?:[_ .-]*log)?)$/,
    bills:
      /^(?:\d+[_ .-]*)?(?:(?:pending|vendor|ap)[_ .-]*)*(?:bills?|invoices?)$/,
  };
  const hits = sheets.filter(
    (s) =>
      names[slot].test((s.name.split(" · ").at(-1) || "").toLowerCase()) &&
      !missingColumns(slot, autoMap(slot, s.headers)).length,
  );
  return hits.length === 1 ? hits[0] : undefined;
}
