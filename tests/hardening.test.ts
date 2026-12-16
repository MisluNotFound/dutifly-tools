import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as XLSX from "xlsx";
import { parseCsv, readFile } from "../src/lib/files";
import { fixedSigned } from "../src/lib/money";
import { audit, defaults, reconcile } from "../src/tools/three-way-match/engine";
import { payable, report } from "../src/tools/three-way-match/reports";
import { autoMap, mapped, type Slot } from "../src/tools/three-way-match/schema";

const load = (slot: Slot, text: string) => {
  const sheet = parseCsv("test.csv", text);
  return mapped(slot, sheet, autoMap(slot, sheet.headers));
};
const po = { po_number: "PO-004419", vendor_name: "A & B, Inc.", sku: "0810", ordered_qty: "100", unit_price: "10", uom: "EA" };
const receipt = { po_number: "4419", sku: "0810", received_qty: "100" };
const bill = { po_number: "Purchase Order #4419", vendor_name: "A and B LLC", sku: "0810", invoice_number: "004419", invoice_date: "2026-11-30", billed_qty: "100", unit_price: "10", uom: "EA" };
const strict = { ...defaults, price: "strict" as const };

test("dirty CSV: sniff row five, keep leading zeroes, drop sections/totals and only fill within an invoice", () => {
  const bills = load("bills", [
    "A and B", "Vendor bills", "Period: November", "",
    "Bill Ref,Vendor Name,Customer PO,Item No.,Description,Qty,Rate,Total",
    "A and B",
    "004419,A and B,4419,0810,Part A,1,10,60",
    ",,,0811,Part B,2,10,60",
    ",,,0812,Part C,3,10,60",
    "Total for A and B,,,,,,,60",
    "004420,A and B,,0810,Part A,1,10,10",
    "Grand Total,,,,,,,70",
  ].join("\n"));
  assert.deepEqual(bills.map((r) => [r.invoice_number, r.po_number, r.sku]), [
    ["004419", "4419", "0810"], ["004419", "4419", "0811"], ["004419", "4419", "0812"], ["004420", "", "0810"],
  ]);
  const result = audit([po], null, bills);
  assert.deepEqual(result.map((b) => b.total), [6000n, 1000n]);
  assert.equal(result[1].issues[0].code, "E07");
  assert.throws(() => load("bills", "Bill Ref,Vendor,PO,SKU,Qty,Rate\nA,Vendor,1,ABC,1,10\n\n,Other,,ABC,1,10"), /is blank/);
});

test("leading zeroes, locale amounts, accounting signs and whole-column dates", () => {
  for (const [raw, want] of [
    ["($128.00)", -1280000n], ["10.00-", -100000n], ["+10", 100000n],
    ["USD 1,250.50", 12505000n], ["€ 1.250,50", 12505000n], ["1\u00a0250,50", 12505000n],
  ] as const) assert.equal(fixedSigned(raw), want);
  const rows = load("bills", [
    "Bill Ref;Vendor;Bill Date;Line Amount",
    "004419;A;30/11/2026;1,20",
    "004420;A;03/12/2026;2",
    "004421;A;Nov 30, 2026;3",
    "004422;A;46364;4",
    "004423;A;31/04/2026;5",
  ].join("\n"));
  assert.deepEqual(rows.map((r) => r.invoice_date), ["2026-11-30", "2026-12-03", "2026-11-30", "2026-12-08", ""]);
  assert.equal(rows[0].invoice_number, "004419");
});

test("workbook preamble does not offset formatted IDs or raw numeric rows", async () => {
  const book = XLSX.utils.book_new();
  const tab = XLSX.utils.aoa_to_sheet([
    ["Alder", "AP trial"], [], ["Bill Ref", "Vendor", "SKU", "Qty", "Rate"],
    [4419, "A and B", "0810", 1, 1.2345],
  ]);
  tab.A4.z = "000000";
  tab.E4.z = "0.00";
  XLSX.utils.book_append_sheet(book, tab, "Bills");
  const [sheet] = await readFile(new File([XLSX.write(book, { type: "array", bookType: "xlsx" })], "trial.xlsx"));
  const [row] = mapped("bills", sheet, autoMap("bills", sheet.headers));
  assert.deepEqual([row.invoice_number, row.sku, row.unit_price], ["004419", "0810", "1.2345"]);
});

test("row amounts are preferred and missing bill inputs are inferred", () => {
  const rows = load("bills", [
    "Bill Ref,Vendor,Description,Qty,Rate,Amount,Line Amount,Invoice Total",
    "R,A,Combined,,,,2310,2310",
    "S,A,Part,3,,,30,30",
    "T,A,Part,,5,,15,15",
    "U,A,Part,7,5,,,999",
  ].join("\n"));
  assert.deepEqual(rows.map((r) => [r.billed_qty, r.unit_price, r.line_total]), [
    ["1", "2310", "2310"], ["3", "10", "30"], ["3", "5", "15"], ["7", "5", ""],
  ]);
  assert.equal(audit([], null, rows).find((b) => b.number === "U")?.total, 3500n);
});

test("posted return sign, draft evidence, and quarantined rows", () => {
  const receipts = load("receipts", [
    "PO No.,Item No.,Net Qty,Transaction Type,Status",
    "4419,0810,100,PO Receipt,Posted",
    "4419,0810,+10,Vendor Return,Posted",
    "4419,0810,10,PO Receipt,Pending QC",
    "4419,0810,30,PO Receipt,Rejected",
    "4419,0810,30,Cancel Receipt,Posted",
  ].join("\n"));
  const [out] = audit([po], receipts, [bill]);
  assert.equal(out.risk, 10000n);
  assert.match(out.issues[0].message, /only 90 received.*10 in Draft/);
  assert.equal(report([out], {}, false)[1][6], "100 · -10");
  assert.equal(audit([po], receipts, [{ ...bill, billed_qty: "90" }])[0].risk, 0n);
});

test("tax, discount, prepaid-and-add, physical carton and pack conversion have separate treatment", () => {
  const p = { ...po, sku: "PKG-RSC-181412", description: "200# RSC Kraft Shipping Carton", ordered_qty: "120", unit_price: "2", freight_terms: "Prepaid & Add" };
  const base = { ...bill, sku: p.sku, billed_qty: "10", unit_price: "24", uom: "BOX" };
  const [b] = audit([p], [{ ...receipt, sku: p.sku, received_qty: "120" }], [
    base,
    { ...bill, sku: "", description: "Sales Tax", billed_qty: "1", unit_price: "12", uom: "" },
    { ...bill, sku: "DISCOUNT", billed_qty: "-1", unit_price: "5", uom: "" },
    { ...bill, sku: "FREIGHT", billed_qty: "1", unit_price: "20" },
  ], strict);
  assert.deepEqual(b.issues.map((x) => x.code), ["UOM"]);
  assert.equal(b.risk, 0n);
  assert.equal(b.total, 26700n);
  const [large] = audit([p], null, [{ ...bill, sku: "FREIGHT", billed_qty: "1", unit_price: "260" }]);
  assert.match(large.issues[0].message, /Verify freight receipt/);
  assert.equal(large.risk, 0n);
});

test("same SKU uses FIFO price lots, and normalized aliases only match when unique", () => {
  const base = { ...po, sku: "AB-12", ordered_qty: "10", unit_price: "4" };
  const [out] = audit([base, { ...base, unit_price: "8" }], [{ ...receipt, sku: "AB12", received_qty: "20" }], [
    { ...bill, sku: "AB/12", billed_qty: "20", unit_price: "8" },
  ], strict);
  assert.equal(out.risk, 4000n);
  assert.match(out.issues[0].message, /FIFO/);
  const [ambiguous] = audit([base, { ...base, sku: "AB 12" }], null, [{ ...bill, sku: "AB/12", billed_qty: "1" }]);
  assert.equal(ambiguous.issues[0].code, "ITEM");
});

test("known invoices with equal amounts consume only their own valid PO and actual available quantity", () => {
  const f = { ...bill, invoice_number: "DOC-A", billed_qty: "50" };
  const g = { ...f, invoice_number: "DOC-B", invoice_date: "2026-12-02" };
  assert.deepEqual(audit([po], [receipt], [f, g]).map((b) => b.risk), [0n, 0n]);
  const [first, next] = audit([po], [{ ...receipt, received_qty: "70" }], [f, g]);
  assert.equal(first.risk, 0n);
  assert.deepEqual(next.issues.map((i) => [i.code, i.risk]), [["E01", 30000n]]);
  const [orphan, valid] = audit([po], [receipt], [{ ...f, po_number: "" }, g]);
  assert.equal(orphan.unverified, 50000n);
  assert.equal(valid.issues.length, 0);
  const [resend, original] = audit([po], [receipt], [
    { ...bill, invoice_number: "INV-60419R", invoice_date: "2026-11-29" },
    { ...bill, invoice_number: "INV-60419" },
  ]);
  assert.deepEqual([resend.issues[0].code, original.issues.length], ["E06", 0]);
});

test("math surcharge, effective discount and orthogonal risk remain distinct", () => {
  const [short] = audit([po], [{ ...receipt, received_qty: "60" }], [{ ...bill, unit_price: "12" }], strict);
  assert.deepEqual(short.issues.map((i) => [i.code, i.risk]), [["E01", 48000n], ["E03", 12000n]]);
  assert.equal(short.risk, 60000n);
  const [discount] = audit([po], [receipt], [{ ...bill, unit_price: "12", line_total: "1000" }], strict);
  assert.deepEqual(discount.issues, []);
  const [math] = audit([po], [receipt], [{ ...bill, line_total: "1010" }], strict);
  assert.deepEqual(math.issues.map((i) => [i.code, i.risk]), [["E08", 1000n]]);
});

test("AP Desk Trial A/B/C: payment, unresolved exposure and credit follow-up reconcile to source", () => {
  const scenario = (dir: string) => {
    const read = (file: string) => readFileSync(`scenarios/ap-desk-trial/AP_Desk_Trial/${dir}/${file}`, "utf8");
    return reconcile(load("po", read("01_Purchase_Orders.csv")), load("receipts", read("02_Goods_Receipts.csv")), load("bills", read("03_Vendor_Bills.csv")));
  };
  const a = scenario("A_Weekly_Check_Run");
  assert.equal(a.bills.filter((b) => payable(b)).length, 5);
  assert.equal(a.bills.filter((b) => payable(b)).reduce((sum, b) => sum + b.total, 0n), 230470n);
  assert.deepEqual(a.unbilledReceipts, [{ po: "PO-6215", sku: "BR-207", quantity: 100000n }]);
  const { bills: b } = scenario("B_Close_Exceptions");
  assert.deepEqual(b.filter((v) => payable(v)).map((v) => v.voucher), ["AP-4918"]);
  assert.equal(b.filter((v) => !v.paid && v.issues.length).length, 7);
  assert.equal(b.filter((v) => !v.paid).reduce((sum, v) => sum + v.risk, 0n), 125600n);
  assert.equal(b.reduce((sum, v) => sum + v.unverified, 0n), 29500n);
  const { bills: c } = scenario("C_Return_and_Credit_Memo");
  assert.deepEqual(c.filter((v) => payable(v)).map((v) => v.voucher), ["AP-4952", "AP-4953"]);
  assert.deepEqual(c.filter((v) => v.credit).map((v) => [v.voucher, v.creditGap]), [["AP-4950", 0n], ["AP-4951", 2400n]]);
  assert.equal(report(c, {}, "credits")[1][5], "FB-88510");
});
