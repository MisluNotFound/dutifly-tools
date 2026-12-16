import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseCsv } from "../src/lib/files";
import { audit, defaults, reconcile } from "../src/tools/three-way-match/engine";
import { payable, report, status } from "../src/tools/three-way-match/reports";
import { autoMap, mapped, type Slot } from "../src/tools/three-way-match/schema";

const fixture = "scenarios/alder-trace-ap-run-2026-12-08/";
const load = (slot: Slot, name: string) => {
  const sheet = parseCsv(name, readFileSync(fixture + name, "utf8"));
  return mapped(slot, sheet, autoMap(slot, sheet.headers));
};

test("Alder Trace: original exports reproduce the 13-voucher check run", () => {
  const po = load("po", "01_Purchase Orders.csv");
  const receipts = load("receipts", "02_Receipts.csv");
  const lines = load("bills", "03_Vendor Invoices.csv");
  assert.deepEqual([po.length, receipts.length, lines.length], [17, 18, 16]);
  for (const rules of [defaults, { ...defaults, price: "strict" as const }]) {
    const { bills, receiptWarnings, unbilledReceipts } = reconcile(po, receipts, lines, rules);
    assert.deepEqual(receiptWarnings, []);
    assert.deepEqual(unbilledReceipts, [{ po: "PO-2611-145", sku: "KT-3500", quantity: 200000n }]);
    assert.equal(bills.length, 13);
    const summary = Object.fromEntries(bills.map((b) => [
      b.voucher, [status(b), b.issues.map((i) => i.code), b.risk],
    ]));
    assert.deepEqual(summary, {
      "AP-26-1621": ["Already paid", [], 0n],
      "AP-26-1668": ["Auto-matched", [], 0n],
      "AP-26-1671": ["Hold / Dispute", ["E03"], 15000n],
      "AP-26-1673": ["Hold / Dispute", ["E06"], 0n],
      "AP-26-1683": ["Hold / Dispute", ["E06"], 344000n],
      "AP-26-1676": ["Hold / Dispute", ["E01"], 48160n],
      "AP-26-1678": ["Hold / Dispute", ["E01"], 12600n],
      "AP-26-1680": ["Hold / Dispute", ["E05"], 5000n],
      "AP-26-1686": ["Needs review", ["E04"], 0n],
      "AP-26-1690": ["Hold / Dispute", ["E01"], 259200n],
      "AP-26-1693": ["Hold / Dispute", ["PO_LINE"], 0n],
      "AP-26-1695": ["Auto-matched", [], 0n],
      "AP-26-1697": ["Auto-matched", [], 0n],
    });
    assert.equal(bills.reduce((sum, b) => sum + b.risk, 0n), 683960n);
    const paid = bills.find((b) => b.paid)!;
    assert.equal(payable(paid, { state: "approved" }), false);
    const approved = report(bills, { [paid.id]: { state: "approved" } }, true);
    const disputes = report(bills, {}, false);
    assert.deepEqual([...new Set(approved.slice(1).map((r) => r[11]))], ["AP-26-1668", "AP-26-1695", "AP-26-1697"]);
    assert.equal(disputes.length - 1, 9);
    assert.ok(disputes.some((r) => r.includes("AP-26-1673")));
    assert.ok(disputes.some((r) => r.includes("AP-26-1683")));
    assert.ok(!disputes.some((r) => r.includes("AP-26-1621")));
  }
});

const base = { po_number: "PO-100", vendor_name: "Vendor", sku: "PUMP" };
const order = { ...base, ordered_qty: "10", unit_price: "4", po_line: "10" };
const bill = {
  ...base, invoice_number: "INV-1", invoice_date: "2026-12-01",
  billed_qty: "10", unit_price: "4", po_line: "0010", voucher_number: "V-01",
};

test("a receipt for a different PO line cannot cover the referenced line", () => {
  const [result] = audit(
    [order, { ...order, po_line: "20" }],
    [{ ...base, po_line: "20", received_qty: "10" }],
    [bill],
  );
  assert.equal(result.risk, 4000n);
  assert.match(result.issues[0].message, /only 0 received for PUMP on PO line 0010/);
});

test("a same-number paid voucher is authoritative and still consumes receipt quantities", () => {
  const [openCopy, paid, later] = audit([order], [{ ...base, received_qty: "10" }], [
    bill,
    { ...bill, voucher_number: "V-02", payment_status: "Paid", invoice_date: "2026-12-02" },
    { ...bill, voucher_number: "V-03", invoice_number: "INV-2", billed_qty: "1", invoice_date: "2026-12-03" },
  ]);
  assert.deepEqual(openCopy.issues.map((i) => i.code), ["E06"]);
  assert.equal(openCopy.risk, 4000n);
  assert.equal(status(paid), "Already paid");
  assert.deepEqual(later.issues.map((i) => i.code), ["E01"]);
  assert.equal(later.risk, 400n);
});
