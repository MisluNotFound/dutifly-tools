import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { audit, defaults, reconcile } from "../src/tools/three-way-match/engine";
import { fixed, fixedSigned, dec, usd, cents } from "../src/lib/money";
import { parseCsv, readFile } from "../src/lib/files";
import {
  autoMap,
  mapped,
  namedWorksheet,
  slots,
  type Slot,
} from "../src/tools/three-way-match/schema";
import { report } from "../src/tools/three-way-match/reports";
import * as XLSX from "xlsx";
const po = {
  po_number: "PO-00482",
  vendor_name: "Apex LLC",
  sku: "BOLT",
  ordered_qty: "100",
  unit_price: "4",
  agreed_freight: "0",
};
const gr = { po_number: "00482", sku: "bolt", received_qty: "60" };
const bill = {
  po_number: "00482",
  vendor_name: "Apex",
  sku: "BOLT",
  billed_qty: "100",
  unit_price: "4",
  invoice_number: "0001",
  invoice_date: "2026-11-01",
  description: "Bolt",
};
const fixture = (s: Slot, name: string) => {
  const f = parseCsv(
    name,
    readFileSync(`src/tools/three-way-match/samples/${name}.csv`, "utf8"),
  );
  return mapped(s, f, autoMap(s, f.headers));
};
const demos = () =>
  audit(
    fixture("po", "purchase-orders"),
    fixture("receipts", "goods-receipts"),
    fixture("bills", "vendor-bills"),
  );
function mappedCsv(slot: Slot, csv: string) {
  const sheet = parseCsv(slot + ".csv", csv);
  return mapped(slot, sheet, autoMap(slot, sheet.headers));
}
test("posted returns reduce net receipts; drafts are not counted", () => {
  const received = mappedCsv(
    "receipts",
    "Receipt No.,Transaction Date,PO No.,Item No.,Quantity Change,Posting Status\n" +
      "GR-1,12/05/2026,PO-00482,BOLT,100,Posted\n" +
      "RT-1,12/07/2026,PO-00482,BOLT,-10,Posted\n" +
      "GR-2,12/07/2026,PO-00482,BOLT,12,Draft\n",
  );
  assert.equal(received[1].received_qty, "-10");
  assert.equal(received[1].receipt_id, "RT-1");
  const [b] = audit([po], received, [bill]);
  assert.deepEqual(b.issues.map((i) => [i.code, i.risk]), [["E01", 4000n]]);
  assert.match(b.issues[0].message, /only 90 received/);
  assert.deepEqual(audit([po], received, [{ ...bill, billed_qty: "90" }])[0].issues, []);
});
test("one ledger warning when final net receipt is below zero", () => {
  const invoices = [
    { ...bill, billed_qty: "1", unit_price: "4" },
    { ...bill, invoice_number: "0002", billed_qty: "2", unit_price: "4" },
  ];
  const ledger = (first: string, second: string) => [
    { ...gr, received_qty: first },
    { ...gr, received_qty: second },
  ];
  const { bills, receiptWarnings } = reconcile([po], ledger("-10", "8"), invoices);
  assert.deepEqual(receiptWarnings, [{ po: "00482", sku: "BOLT", quantity: -20000n }]);
  assert.deepEqual(bills.map((b) => b.risk), [400n, 800n]);
  assert.deepEqual(reconcile([po], ledger("-10", "8"), []).receiptWarnings, receiptWarnings);
  for (const qty of ["10", "11"])
    assert.deepEqual(reconcile([po], ledger("-10", qty), invoices).receiptWarnings, []);
});
test("credit memos accept negative quantities and amounts and export signed values", () => {
  const [qtyCredit, amountCredit] = mappedCsv(
    "bills",
    "Vendor Invoice No.,Vendor Name,PO No.,Item No.,Billed Qty,Unit Cost (USD),Line Amount (USD)\n" +
      "CM-1,Apex,00482,BOLT,-32,4,\n" +
      "CM-2,Apex,00482,BOLT,32,4,-$128.00\n",
  );
  for (const credit of [qtyCredit, amountCredit]) {
    const [b] = audit([po], [gr], [credit]);
    assert.deepEqual(b.issues, []);
    assert.equal(b.total, -12800n);
    assert.equal(b.risk, 0n);
    assert.equal(report([b], {}, true).length, 1);
    assert.equal(report([b], {}, "credits")[1][6], "-128.00");
  }
});
test("a quantity credit reverses units; a money-only credit does not", () => {
  const charge = { ...bill, billed_qty: "60" };
  const later = { ...bill, invoice_number: "NEW", invoice_date: "2026-11-03", billed_qty: "10" };
  const credit = { ...bill, invoice_number: "CM-1", invoice_date: "2026-11-02", line_total: "-40" };
  for (const [qty, expectedRisk] of [["-10", 0n], ["10", 4000n]] as const) {
    const bs = audit([po], [gr], [charge, { ...credit, billed_qty: qty }, later]);
    assert.ok(bs.slice(0, 2).every((b) => b.issues.length === 0));
    assert.equal(bs[2].risk, expectedRisk);
  }
});
test("signed parsing preserves precision and rejects invalid numbers; PO stays nonnegative", () => {
  assert.equal(fixedSigned("-$128.00"), -1280000n);
  assert.equal(fixedSigned("$ -0.005"), -50n);
  assert.equal(cents(fixed("1"), fixedSigned("-0.005")), -1n);
  assert.equal(usd(-12800n), "-$128.00");
  for (const text of ["--10", "-10.00001", "Infinity", "NaN", "-."])
    assert.throws(() => fixedSigned(text));
  for (const line of ["00482,Apex,-10,4", "00482,Apex,10,-4"])
    assert.throws(
      () => mappedCsv("po", `PO #,Vendor,Qty,Rate\n${line}`),
      /non-negative number/,
    );
});
test("8 sample bills, five exceptions; duplicate exposure counted once", () => {
  const bs = demos();
  assert.equal(bs.length, 8);
  assert.equal(bs.filter((b) => b.issues.length).length, 5);
  assert.equal(
    bs.reduce((s, b) => s + b.risk, 0n),
    1009500n,
  );
  assert.deepEqual(
    bs
      .find((b) => b.number === "INV-4410")!
      .issues.map((i) => i.code)
      .sort(),
    ["E04", "E05"],
  );
  assert.match(
    bs.find((b) => b.number === "INV-7731")!.issues[0].message,
    /10x/,
  );
});
test("E01 cumulative dispatches and bills; fractional shortfall allocated only once", () => {
  const bs = audit(
    [po],
    [gr, { ...gr, received_qty: "10" }],
    [
      { ...bill, billed_qty: "50" },
      { ...bill, billed_qty: "25.25", invoice_number: "2" },
    ],
  );
  assert.equal(bs[0].risk, 0n);
  assert.equal(bs[1].risk, 2100n);
  assert.equal(bs[1].issues[0].code, "E01");
});
test("E02 in two-way mode and E03 only on payable units", () => {
  const b = audit([po], null, [
    { ...bill, billed_qty: "110", unit_price: "5" },
  ])[0];
  assert.deepEqual(
    b.issues.map((i) => [i.code, i.risk]),
    [
      ["E02", 5000n],
      ["E03", 10000n],
    ],
  );
});
test("zero receipts vs missing receipts", () => {
  assert.equal(audit([po], [], [bill])[0].risk, 40000n);
  assert.equal(audit([po], null, [bill])[0].risk, 0n);
});
test("price tolerances are inclusive", () => {
  assert.equal(
    audit([po], null, [{ ...bill, unit_price: "4.02" }])[0].risk,
    0n,
  );
  assert.equal(
    audit([po], null, [{ ...bill, unit_price: "4.02" }], {
      ...defaults,
      price: "strict",
    })[0].risk,
    200n,
  );
});
test("freight across invoices uses allowance only once", () => {
  const f = { ...bill, sku: "FREIGHT", billed_qty: "1", unit_price: "12" };
  const bs = audit([{ ...po, agreed_freight: "15" }], null, [
    f,
    { ...f, unit_price: "10", invoice_number: "2" },
  ]);
  assert.equal(bs[1].risk, 700n);
  assert.equal(bs[1].issues[0].critical, false);
});
test("text freight caps apply at the exact cent boundary", () => {
  for (const terms of [
    "Prepaid & Add (Cap $45)",
    "Prepaid and Add (Max $45.00)",
    "Up to $45",
  ]) {
    const auditFee = (rate: string) =>
      audit(
        [{ ...po, agreed_freight: "", freight_terms: terms }],
        null,
        [{ ...bill, sku: "FREIGHT", billed_qty: "1", unit_price: rate }],
      )[0];
    assert.deepEqual(auditFee("38").issues, []);
    assert.deepEqual(auditFee("45.00").issues, []);
    const charged = auditFee("45.01");
    assert.equal(charged.risk, 1n);
    assert.match(charged.issues[0].message, /PO allows \$45\.00/);
  }
});
test("FFA uses the PO goods total; explicit numeric allowances precede text", () => {
  const product = {
    ...po,
    sku: "CARTON",
    description: "Shipping Carton",
    ordered_qty: "600",
    unit_price: "2.50",
    agreed_freight: "",
    freight_terms: "Prepaid & Add (Cap $45); FFA over $1,500",
  };
  const charge = {
    ...bill,
    sku: "",
    description: "Local LTL Delivery & Liftgate Surcharge",
    billed_qty: "1",
    unit_price: "38",
  };
  const b = audit([product], [], [charge])[0];
  assert.equal(b.risk, 3800n);
  assert.match(b.issues[0].message, /PO allows \$0\.00.*threshold \$1,500\.00/);
  assert.equal(audit([{ ...product, agreed_freight: "20" }], [], [charge])[0].risk, 1800n);
  assert.deepEqual(
    audit([{ ...product, ordered_qty: "599" }], [], [charge])[0].issues,
    [],
  );
  const termsOnly = audit(
    [{ ...product, ordered_qty: "599", agreed_freight: "", freight_terms: "FFA over $1,500" }],
    [],
    [charge],
  )[0];
  assert.equal(termsOnly.risk, 0n);
  assert.match(termsOnly.issues[0].message, /Check the PO freight terms/);
});
test("PO freight lines set an allowance and are excluded from thresholds", () => {
  const transport = { ...po, sku: "FREIGHT", ordered_qty: "1", unit_price: "45", agreed_freight: "" };
  const b = audit(
    [
      { ...po, unit_price: "14.80", agreed_freight: "", freight_terms: "FFA over $1,500" },
      transport,
    ],
    null,
    [{ ...bill, sku: "FREIGHT", billed_qty: "1", unit_price: "46" }],
  )[0];
  assert.equal(b.risk, 100n);
  assert.match(b.issues[0].message, /PO allows \$45\.00/);
});
test("normal SKUs and physical units take priority over shipping-related descriptions", () => {
  const p = { ...po, sku: "HOSE", description: "Delivery Hose", ordered_qty: "1" };
  const [b] = audit(
    [p],
    [{ ...gr, sku: "HOSE", received_qty: "1" }],
    [{ ...bill, sku: "HOSE", description: "Delivery Hose", billed_qty: "1" }],
  );
  assert.deepEqual(b.issues, []);
  for (const goods of [
    { sku: "", description: "Shipping Carton", billed_qty: "1", uom: "" },
    { sku: "", description: "Delivery Hose", billed_qty: "1", uom: "" },
    { sku: "", description: "Shipping", billed_qty: "2", uom: "" },
    { sku: "", description: "Shipping", billed_qty: "1", uom: "BOX" },
  ]) {
    const [merged] = audit([po], null, [{ ...bill, ...goods }]);
    assert.deepEqual(merged.issues.map((i) => i.code), ["E04"]);
    assert.equal(merged.risk, 0n);
  }
});
test("cumulative consolidated goods vs receipts, excluding freight", () => {
  const bs = audit(
    [po],
    [gr],
    [
      { ...bill, sku: "", billed_qty: "1", unit_price: "200" },
      {
        ...bill,
        invoice_number: "2",
        sku: "",
        billed_qty: "1",
        unit_price: "150",
      },
    ],
  );
  assert.equal(bs[0].risk, 0n);
  assert.equal(bs[1].risk, 11000n);
});
test("renumbered duplicates: 14-day boundary and one cent difference", () => {
  const f = { ...bill, po_number: "", billed_qty: "1", invoice_number: "ALPHA" };
  const b = audit([po], null, [
    f,
    {
      ...f,
      invoice_number: "BETA",
      invoice_date: "2026-11-15",
      unit_price: "4.01",
    },
  ])[1];
  assert.equal(b.issues[0].code, "E06");
  assert.equal(b.risk, 401n);
  assert.equal(
    audit([po], null, [
      f,
      { ...f, invoice_number: "BETA", invoice_date: "2026-11-16" },
    ])[1].issues.length,
    1,
  );
});
test("orphan, OCR swap and foreign vendor never auto-match", () => {
  for (const b of [
    { ...bill, po_number: "", invoice_number: "PO-00482" },
    { ...bill, vendor_name: "Other" },
    { ...bill, po_number: "99" },
  ])
    assert.equal(audit([po], null, [b])[0].issues[0].code, "E07");
});
test("unknown SKU and inconsistent line math need review", () => {
  assert.equal(
    audit([po], null, [{ ...bill, sku: "unknown" }])[0].issues[0].code,
    "ITEM",
  );
  assert.equal(
    audit([po], null, [{ ...bill, line_total: "410" }])[0].risk,
    1000n,
  );
});
test("disputes separate invoice total, at-risk and unmatched amounts, preserving identifiers", () => {
  const [missing] = audit([po], [], [{ ...bill, po_number: "00999", billed_qty: "2.5", unit_price: "$168.00" }]);
  const [unreceived] = audit([po], [], [{ ...bill, invoice_number: "0002" }]);
  assert.equal(missing.unverified, 42000n);
  assert.equal(missing.risk, 0n);
  const decisions = { [missing.id]: { note: "=1+1" } };
  for (const excel of [false, true]) {
    const [header, first, second] = report([missing, unreceived], decisions, false, excel);
    const values = (row: typeof first) => ["Invoice #", "PO #", "Received Qty", "Invoice total",
      "Invoice At-Risk Amount ($)", "Unverified Exposure ($)"].map((key) => row[header.indexOf(key)]);
    assert.deepEqual(values(first), excel
      ? ["0001", "00999", 0, 420, 0, 420]
      : ["0001", "00999", "0", "420.00", "0.00", "420.00"]);
    assert.deepEqual(values(second), excel
      ? ["0002", "00482", 0, 400, 400, 0]
      : ["0002", "00482", "0", "400.00", "400.00", "0.00"]);
    assert.equal(first[header.indexOf("Audit Note")], "=1+1");
    if (excel) {
      assert.equal(first[header.indexOf("Billed Qty")], 2.5);
      assert.equal(first[header.indexOf("Billed Price")], 168);
      assert.equal(first[header.indexOf("PO Price")], null);
    }
  }
});

test("Excel keeps distinct numeric prices on merged lines and nets posted returns only", () => {
  const [merged] = audit([po, { ...po, sku: "NUT", unit_price: "1.2345" }], [
    gr, { ...gr, received_qty: "5", transaction_type: "Return" },
    { ...gr, received_qty: "50", receipt_status: "Draft" },
  ], [bill, { ...bill, sku: "FREIGHT", description: "Freight", billed_qty: "1", unit_price: "4.99" }]);
  const [header, row] = report([merged], {}, false, true);
  assert.deepEqual(["Received Qty", "Ordered Qty", "PO Price", "Ordered Qty 2", "PO Price 2",
    "Billed Qty", "Billed Price", "Billed Qty 2", "Billed Price 2", "Invoice total"]
    .map((key) => row[header.indexOf(key)]), [55, 100, 4, 100, 1.2345, 100, 4, 1, 4.99, 404.99]);
  assert.equal(report([merged], {}, false)[1][6], "60 · -5");
});

test("report partition, notes and approval reversal", () => {
  const bs = demos(),
    b = bs.find((b) => b.number === "INV-9012")!;
  const ds = {
    [b.id]: { state: "approved" as const, note: "Confirmed today" },
  };
  assert.equal(report(bs, ds, false).length, 5);
  assert.ok(report(bs, ds, true).some((r) => r.includes("Confirmed today")));
  assert.equal(report(bs, {}, false).length, 6);
  assert.ok(!report(bs, {}, true).some((r) => r.includes("INV-9012")));
});
test("BOM, mixed headings, currency, leading zeroes, empty trailing line", () => {
  const s = parseCsv(
    "test",
    '\uFEFFpO_No,VENDOR,Qty,rAtE\n00482,Apex,2,"$1,250.50"\n\n',
  );
  const r = mapped("po", s, autoMap("po", s.headers))[0];
  assert.equal(r.po_number, "00482");
  assert.equal(
    usd(cents(fixed(r.ordered_qty), fixed(r.unit_price))),
    "$2,501.00",
  );
  assert.equal(dec(fixed("0.0100")), "0.01");
  assert.throws(() => fixed("1,2"));
  assert.throws(() => fixed(""));
});
test("missing required columns or values do not generate a report", () => {
  const s = parseCsv("bad", "PO #,Vendor,Qty,Rate\n1,Apex,,5");
  assert.throws(() => mapped("po", s, autoMap("po", s.headers)), /row 1/);
  assert.throws(() => mapped("po", s, {}), /Choose a column/);
});
for (const ext of ["xls", "xlsx"] as const)
  test(`real ${ext} workbook retains zero-padded identifiers`, async () => {
    const w = XLSX.utils.book_new(),
      s = XLSX.utils.aoa_to_sheet([
        ["PO #", "Vendor", "Qty", "Rate"],
        [482, "Apex", 2, 4.25],
      ]);
    s.A2.z = "00000";
    XLSX.utils.book_append_sheet(w, s, "Orders");
    const f = new File(
      [XLSX.write(w, { bookType: ext, type: "array" })],
      `orders.${ext}`,
    );
    const [got] = await readFile(f);
    assert.equal(
      mapped("po", got, autoMap("po", got.headers))[0].po_number,
      "00482",
    );
  });
test("5,000 invoices indexed and reconciled", () => {
  const ps = Array.from({ length: 5000 }, (_, i) => ({
    ...po,
    po_number: String(i),
    vendor_name: "V" + i,
  }));
  const bs = audit(
    ps,
    null,
    ps.map((p, i) => ({
      ...bill,
      po_number: p.po_number,
      vendor_name: p.vendor_name,
      invoice_number: String(i),
    })),
  );
  assert.equal(bs.length, 5000);
  assert.equal(bs.filter((b) => b.issues.length).length, 0);
});
test("Excel reads numeric values beneath rounded display formats", async () => {
  const w = XLSX.utils.book_new(),
    s = XLSX.utils.aoa_to_sheet([
      ["PO #", "Vendor", "Qty", "Rate"],
      ["482", "Apex", 2, 4.2531],
    ]);
  s.D2.z = '"$"0.00';
  XLSX.utils.book_append_sheet(w, s, "Orders");
  const [got] = await readFile(
    new File(
      [XLSX.write(w, { bookType: "xlsx", type: "array" })],
      "orders.xlsx",
    ),
  );
  assert.equal(
    mapped("po", got, autoMap("po", got.headers))[0].unit_price,
    "4.2531",
  );
});

const hartlandPath = "scenarios/hartland-ap-run-2026-12-08/";
const hartlandFiles = {
  po: "01_QBO_Open_Purchase_Orders.csv",
  receipts: "02_Warehouse_Receiving_Log.csv",
  bills: "03_AP_Pending_Vendor_Bills.csv",
};
function checkHartland(rows: { [K in Slot]: ReturnType<typeof mapped> }) {
  assert.deepEqual(slots.map((s) => rows[s].length), [22, 21, 24]);
  assert.equal(rows.bills.find((r) => r.invoice_number === "SM-90214" && r.sku === "PPE-GLASS-CLR")?.line_total, "218.67");
  const bs = audit(rows.po, rows.receipts, rows.bills);
  assert.equal(bs.length, 12);
  assert.equal(bs.reduce((amount, b) => amount + b.total, 0n), 1930267n);
  assert.deepEqual(
    bs.filter((b) => !b.issues.length).map((b) => b.number).sort(),
    ["INV-60419", "9314801904", "9314802488", "SM-90214", "INV-60682", "SI-109105", "CS-78544"].sort(),
  );
  assert.deepEqual(
    bs.filter((b) => b.issues.length).map((b) => [b.number, b.risk, b.issues.map((i) => i.code)]),
    [
      ["SI-108842", 82440n, ["E01", "E03"]],
      ["4419", 16500n, ["E05", "E04"]],
      ["CS-78310", 12800n, ["E01"]],
      ["PO-2026-1168", 0n, ["E07"]],
      ["INV-60419R", 154200n, ["E06"]],
    ],
  );
  const cartonBill = bs.find((b) => b.number === "4419")!;
  const [freight, goods] = cartonBill.issues;
  assert.match(freight.message, /\$165\.00.*\$0\.00.*free freight.*\$1,500\.00/);
  assert.equal(freight.risk, 16500n);
  assert.match(goods.message, /3 PO lines.*\$2,310\.00 billed to date vs \$2,310\.00 received/);
  assert.equal(goods.risk, 0n);
  assert.match(bs.find((b) => b.number === "INV-60419R")!.issues[0].message, /duplicate of INV-60419\b/);
}
test("Hartland's three original CSVs reconcile end to end", () => {
  const load = (slot: Slot) => {
    const file = hartlandFiles[slot];
    const sheet = parseCsv(file, readFileSync(hartlandPath + file, "utf8"));
    return mapped(slot, sheet, autoMap(slot, sheet.headers));
  };
  checkHartland({ po: load("po"), receipts: load("receipts"), bills: load("bills") });
});
test("Hartland's three-tab workbook matches the CSV audit", async () => {
  const name = "Hartland_AP_CheckRun_2026-12-08.xlsx";
  const sheets = await readFile(new File([readFileSync(hartlandPath + name)], name));
  const load = (slot: Slot) => {
    const sheet = namedWorksheet(slot, sheets);
    assert.ok(sheet, slot);
    return mapped(slot, sheet, autoMap(slot, sheet.headers));
  };
  checkHartland({ po: load("po"), receipts: load("receipts"), bills: load("bills") });
});
