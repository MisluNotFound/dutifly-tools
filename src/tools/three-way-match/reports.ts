import { fixedSigned, dollars, dec } from "../../lib/money";
import { cost, receiptQuantity, receiptState, type Bill } from "./engine";
import type { Row } from "./schema";
export type Decision = { state?: "approved" | "hold"; note?: string };
export type Decisions = Record<string, Decision>;
export const status = (b: Bill, d?: Decision) =>
  b.paid
    ? "Already paid"
    : b.credit
      ? b.creditGap > 0n || b.issues.length ? "Credit needs review" : "Credit to apply"
    : d?.state === "approved"
    ? "Approved variance"
    : d?.state === "hold"
      ? "Hold / Dispute"
      : !b.issues.length
        ? "Auto-matched"
        : b.issues.some((i) => i.critical)
          ? "Hold / Dispute"
          : "Needs review";
export const payable = (b: Bill, d?: Decision) =>
  ["Auto-matched", "Approved variance"].includes(status(b, d));
export function report(bills: Bill[], decisions: Decisions, approved: boolean | "credits", excel = false) {
  if (approved === "credits") return [
    ["Vendor", "Credit Memo", "AP Voucher No.", "PO Number", "Item", "Original Invoice", "Credit Line Amount ($)", "Additional Credit Requested ($)", "Status", "Explanation"],
    ...bills.filter((b) => b.credit && !b.paid).flatMap((b) => b.lines.map((r, i) => [
      b.vendor, b.number, b.voucher, r.po_number, r.sku, r.original_invoice || "",
      dollars(cost(r)),
      i ? "" : dollars(b.creditGap), status(b), b.issues.map((issue) => issue.message).join(" "),
    ])),
  ];
  const head = approved
    ? [
        "Vendor",
        "Bill No",
        "Bill Date",
        "PO Number",
        "Item",
        "Description",
        "Quantity",
        "Rate",
        "Line Amount",
        "Review Status",
        "Audit Note",
      ]
    : [
        "Vendor",
        "Invoice #",
        "Invoice Date",
        "PO #",
        "SKU",
        "Ordered Qty",
        "Received Qty",
        "Billed Qty",
        "PO Price",
        "Billed Price",
        "Exception Type",
        "Invoice At-Risk Amount ($)",
        "Plain-English Explanation",
        "Status",
        "Audit Note",
      ];
  const includeVoucher = bills.some((b) => b.voucher);
  const includePOLine = bills.some((b) => b.lines.some((r) => r.po_line));
  if (includeVoucher) head.push("AP Voucher No.");
  if (includePOLine) head.push("PO Line");
  if (!approved) head.push("Unverified Exposure ($)", "Invoice total");
  const rows: (string | number | null)[][] = [head];
  const amount = (value: bigint) => excel ? Number(dollars(value)) : dollars(value);
  const numeric = (value: string) => Number(dec(fixedSigned(value)));
  const extraColumns = new Map<string, number>();
  for (const b of bills) {
    if (b.paid || b.credit) continue;
    const d = decisions[b.id];
    if (payable(b, d) !== approved) continue;
    if (approved)
      for (const r of b.lines)
        rows.push([
          r.vendor_name,
          r.invoice_number,
          r.invoice_date,
          r.po_number,
          r.sku,
          r.description,
          r.billed_qty,
          r.unit_price,
          dollars(cost(r)),
          status(b, d),
          d?.note || "",
          ...(includeVoucher ? [b.voucher] : []),
          ...(includePOLine ? [r.po_line || ""] : []),
        ]);
    else {
      const vals = (records: Row[], field: string) =>
        records.map((record) => record[field] || "—").join(" · ");
      const lineValue = (records: Row[], field: string) => excel
        ? records.length ? numeric(records[0][field]) : null
        : vals(records, field);
      const posted = b.receipts.filter((receipt) => receiptState(receipt) === "posted").map(receiptQuantity);
      const row = [
        b.vendor,
        b.number,
        b.date,
        [...new Set(b.lines.map((r) => r.po_number))].join(" · "),
        vals(b.lines, "sku"),
        lineValue(b.orders, "ordered_qty"),
        excel ? Number(dec(posted.reduce((sum, qty) => sum + qty, 0n))) : posted.map(dec).join(" · ") || "0",
        lineValue(b.lines, "billed_qty"),
        lineValue(b.orders, "unit_price"),
        lineValue(b.lines, "unit_price"),
        [...new Set(b.issues.map((i) => i.code))].join(" / "),
        amount(b.risk),
        b.issues.map((i) => i.message).join(" "),
        status(b, d),
        d?.note || "",
        ...(includeVoucher ? [b.voucher] : []),
        ...(includePOLine ? [vals(b.lines, "po_line")] : []),
        amount(b.unverified),
        amount(b.total),
      ];
      if (excel) {
        const addLines = (records: Row[], quantity: string, qtyLabel: string, priceLabel: string) => {
          for (let index = 1; index < records.length; index++) {
            const label = `${qtyLabel} ${index + 1}`;
            if (!extraColumns.has(label)) {
              extraColumns.set(label, head.length);
              head.push(label, `${priceLabel} ${index + 1}`);
            }
            const column = extraColumns.get(label)!;
            row[column] = numeric(records[index][quantity]);
            row[column + 1] = numeric(records[index].unit_price);
          }
        };
        addLines(b.orders, "ordered_qty", "Ordered Qty", "PO Price");
        addLines(b.lines, "billed_qty", "Billed Qty", "Billed Price");
      }
      rows.push(row);
    }
  }
  return rows;
}
