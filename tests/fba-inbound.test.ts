import test from "node:test";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import * as XLSX from "xlsx";
import {
  parseInputs,
  reportKind,
  swapSlots,
  textSheet,
  type Sheet,
} from "../src/tools/fba-inbound/input";
import { reconcile, defaults, DAY } from "../src/tools/fba-inbound/engine";
import { readSheets } from "../src/tools/fba-inbound/readFile";
import { sampleAsOf, sampleSheets } from "../src/tools/fba-inbound/sampleData";
import {
  caseDraft,
  paymentDetail,
  receiptEquation,
  reportGrids,
  selectReport,
} from "../src/tools/fba-inbound/reports";
import { S, fixed } from "../src/lib/money";

const a = "FBA111AAA11",
  b = "FBA111BBB22",
  f = "X001TEST01";
const shipped = (...rows: string[][]): Sheet => ({
  name: "shipped.csv",
  grid: [
    [
      "Shipment ID",
      "MSKU",
      "FNSKU",
      "ASIN",
      "Shipped Qty",
      "Status",
      "Ship Date",
      "Delivery Date",
      "Unit Cost",
    ],
    ...rows,
  ],
});
const ledger = (...rows: string[][]): Sheet => ({
  name: "ledger.csv",
  grid: [
    [
      "Date",
      "Reference ID",
      "MSKU",
      "FNSKU",
      "ASIN",
      "Event Type",
      "Quantity",
      "FC",
      "Disposition",
    ],
    ...rows,
  ],
});
const paid = (...rows: string[][]): Sheet => ({
  name: "reimbursements.csv",
  grid: [
    [
      "approval-date",
      "fba-shipment-id",
      "case-id",
      "reimbursement-id",
      "original-reimbursement-id",
      "fnsku",
      "reason",
      "quantity-reimbursed-total",
      "quantity-reimbursed-cash",
      "quantity-reimbursed-inventory",
      "notes",
    ],
    ...rows,
  ],
});
const ship = (
  id = a,
  sku = "00391",
  fn = f,
  asin = "",
  qty = "120",
  status = "CLOSED",
  dt = "2026-10-16",
) => [id, sku, fn, asin, qty, status, dt];
const receipt = (
  q: number,
  options: {
    id?: string;
    sku?: string;
    fn?: string;
    asin?: string;
    dt?: string;
    fc?: string;
    event?: string;
    disposition?: string;
  } = {},
) => [
  options.dt ?? "2026-10-16",
  options.id ?? a,
  options.sku ?? "00391",
  options.fn ?? f,
  options.asin ?? "",
  options.event ?? "Receipts",
  String(q),
  options.fc ?? "ONT8",
  options.disposition ?? "SELLABLE",
];
const run = (s: Sheet, l: Sheet, p?: Sheet) =>
  reconcile(parseInputs([s], l, p), defaults, sampleAsOf);

test("FBA 01–03: Seller Central preamble, three TSVs with 8 metadata rows, safe inch quote", () => {
  const sources = [a, b, "FBA111CCC33"].map((id) =>
    textSheet(
      `${id}.txt`,
      `\uFEFFName\tWave\nShipment ID\t${id}\nShip To\tONT8 - Moreno Valley, CA\nStatus\tCLOSED\nTotal Units\t50\nCreated Date\t2026-10-16\nBOL #\t00091\nTracking #\t00092\n\nMerchant SKU\tTitle\tASIN\tFNSKU\tShipped\tReceived\n00391\t24" Heavy Strap, Black\t\t${f}\t25\t10\n00391\tSecond row\t\t${f}\t25\t10\nTotal Units\t50`,
    ),
  );
  const inputs = parseInputs(sources, ledger());
  assert.equal(inputs.shipped.length, 6);
  assert.equal(inputs.shipped[0].title, '24" Heavy Strap, Black');
  assert.equal(inputs.shipped[0].fc, "ONT8");
  assert.equal(inputs.shipped[0].bol, "00091");
  assert.deepEqual(
    reconcile(inputs, defaults, sampleAsOf).lines.map((l) => l.shipped),
    [50, 50, 50],
  );
});

test("FBA 04–05: Summary View rejection and swapped slots detection", () => {
  const summary = textSheet(
    "ledger.csv",
    "MSKU,Starting Warehouse Balance,Ending Warehouse Balance,Receipts\n00391,2,6,4",
  );
  assert.equal(reportKind(summary), "summary");
  assert.throws(
    () => parseInputs([shipped(ship())], summary),
    /Summary View.*Detailed View/,
  );
  assert.equal(
    swapSlots([{ sheet: ledger() }], [{ sheet: shipped(ship()) }]),
    true,
  );
  assert.equal(
    swapSlots([{ sheet: shipped(ship()) }], [{ sheet: ledger() }]),
    false,
  );
});

test("FBA 06: numeric-text IDs, scientific notation warning, and Excel formatting", async () => {
  const book = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet([
    ["Shipment ID", "MSKU", "FNSKU", "Shipped Qty"],
    [a, 391, f, 120],
    [b, "1.23457E+17", f, 1],
    ["FBA111CCC33", "000000000000000008", f, 1],
  ]);
  ws.B2.z = "00000";
  XLSX.utils.book_append_sheet(book, ws, "3PL");
  const [s] = await readSheets(
    new File(
      [XLSX.write(book, { type: "array", bookType: "xlsx" })],
      "packing.xlsx",
    ),
  );
  const i = parseInputs([s], ledger());
  assert.equal(i.shipped[0].msku, "00391");
  assert.equal(i.shipped[1].msku, "");
  assert.equal(i.shipped[2].msku, "000000000000000008");
  assert.match(i.warnings.join(" "), /Excel ID precision loss/);
});

test("FBA 07–08: split cartons accumulate and footer totals are excluded", () => {
  const s = shipped(
    ...Array.from({ length: 6 }, () => ship(a, "00391", f, "", "25")),
    ["Total Units", "150"],
  );
  const [l] = run(s, ledger(receipt(150))).lines;
  assert.equal(l.boxRows, 6);
  assert.equal(l.shipped, 150);
  assert.equal(l.stage, "clean");
});

test("FBA 09–10: MSKU → FNSKU bridge, FNSKU = ASIN barcode", () => {
  const s = shipped(ship(a, "00391", ""), ship(b, "", "", "B0BARCODE1"));
  const l = ledger(
    receipt(100),
    receipt(120, { id: b, sku: "", fn: "B0BARCODE1", asin: "B0BARCODE1" }),
  );
  const result = run(
    s,
    l,
    paid(["2026-11-01", a, "", "R1", "", f, "Lost:Inbound", "12"]),
  );
  assert.equal(result.lines.find((x) => x.shipment === a)?.missing, 8);
  assert.equal(result.lines.find((x) => x.shipment === b)?.stage, "clean");
});

test("FBA 11–12: isolate non-receipts, apply negative cross-FC receipt and normalize reference", () => {
  const s = shipped(ship());
  const input = ledger(
    receipt(120),
    receipt(-24, {
      id: `Shipment ${a.toLowerCase()} - Box 2`,
      dt: "2026-10-24",
      fc: "SMF3",
    }),
    receipt(-50, { event: "Shipments" }),
    receipt(-30, { event: "WhseTransfers" }),
    receipt(30, { event: "WhseTransfers" }),
    receipt(2, { event: "CustomerReturns" }),
  );
  const [l] = run(s, input).lines;
  assert.deepEqual(
    [l.received, l.missing, l.left, l.stage],
    [96, 24, 5, "ready"],
  );
  assert.deepEqual(
    l.events.map((x) => [x.fc, x.qty]),
    [
      ["ONT8", 120],
      ["SMF3", -24],
    ],
  );
  assert.match(
    caseDraft([l]),
    /2026-10-24 at SMF3: -24 units \(negative receipt adjustment/,
  );
});

test("FBA 13–14: four FCs aggregate and seller-side damage is kept out of the estimate", () => {
  const s = shipped(
    ship(a, "00391", f, "", "200"),
    ship(b, "00391", f, "", "50"),
  );
  const ls = ledger(
    ...["ONT8", "ABE8", "TEB9", "CLT2"].map((fc) => receipt(50, { fc })),
    receipt(41, { id: b }),
    receipt(6, { id: b, disposition: "WAREHOUSE_DAMAGED" }),
    receipt(3, { id: b, disposition: "DEFECTIVE" }),
  );
  const r = run(s, ls).lines;
  assert.equal(r.find((x) => x.shipment === a)?.stage, "clean");
  const l = r.find((x) => x.shipment === b)!;
  assert.deepEqual(
    [l.claim, l.missing, l.damaged, l.received, l.other],
    [6, 0, 6, 50, 3],
  );
  assert.deepEqual(l.flags, ["F04"]);
});

test("FBA 15: SKU-mis-scan offset and separate gross estimates", () => {
  const s = shipped(
    [...ship(a, "WHITE", f, "", "50"), "", "18"],
    [...ship(a, "BLACK", "X001BLK001", "", "50"), "", "11.87"],
  );
  const r = run(
    s,
    ledger(
      receipt(35, { sku: "WHITE" }),
      receipt(65, { sku: "BLACK", fn: "X001BLK001" }),
    ),
  ).lines;
  assert.equal(r[0].amount, 27000n);
  assert.equal(r[0].offset?.amount, 9195n);
  assert.ok(r[0].flags.includes("F05"));
  assert.equal(r[1].stage, "review");
});

test("FBA: receipt equation and reimbursement evidence use the applied missing credit", () => {
  const shipment = shipped(ship(a, "00391", f, "", "300"));
  const receipts = ledger(receipt(264), receipt(-18));
  const payments = paid([
    "2026-11-01",
    a,
    "",
    "R1",
    "",
    f,
    "Lost:Inbound",
    "10",
    "6",
    "4",
    "",
    "126",
  ]);
  payments.grid[0].push("amount-total");
  const result = run(shipment, receipts, payments);
  const line = result.lines[0];
  assert.equal(
    receiptEquation(line),
    "300 shipped − 246 received (264 − 18) − 10 reimbursed = 44 missing",
  );
  assert.equal(
    paymentDetail(line.payments[0]),
    "R1 · 10 units (6 cash $126.00 + 4 inventory)",
  );
  const evidence = reportGrids(selectReport(result, "full"))[2][1];
  assert.deepEqual(evidence[1].slice(-2), ["6", "4"]);
  payments.grid[1][8] = "invalid";
  const fallback = run(shipment, receipts, payments).lines[0];
  assert.equal(fallback.missing, 44);
  assert.equal(paymentDetail(fallback.payments[0]), "R1 · 10 units ($126.00)");
  payments.grid[1][6] = "Damaged:Inbound";
  const damage = run(
    shipment,
    ledger(receipt(240), receipt(6, { disposition: "WAREHOUSE_DAMAGED" })),
    payments,
  );
  assert.match(receiptEquation(damage.lines[0]), /246 received = 54 missing/);
  assert.equal(
    receiptEquation(run(shipment, ledger(receipt(305))).lines[0]),
    "305 received − 300 shipped = 5 overage",
  );
});

test("FBA: counts and export rows stay scoped when a shipment spans queues", () => {
  const result = run(
    shipped(ship(), ship(a, "SKU2", "X002TEST02")),
    ledger(receipt(110), receipt(125, { sku: "SKU2", fn: "X002TEST02" })),
  );
  const full = selectReport(result, "full");
  const ready = selectReport(result, "ready");
  const review = selectReport(result, "review");
  assert.equal(full.counts, "1 shipment · 10 missing");
  assert.equal(ready.counts, "1 shipment · 10 missing");
  assert.equal(review.counts, "1 shipment · 0 missing");
  assert.deepEqual(
    reportGrids(review)[0][1]
      .slice(1)
      .map((row) => row[1]),
    ["X002TEST02"],
  );
  assert.deepEqual(
    reportGrids(ready)[0][1]
      .slice(1)
      .map((row) => row[1]),
    [f],
  );
  assert.equal(reportGrids(full)[0][1].length, 3);
});

test("FBA 16: split reimbursements, duplicates, reversal and complete reimbursement", () => {
  const s = shipped(ship()),
    l = ledger(receipt(100));
  const partial = [
    "2026-11-01",
    a,
    "",
    "R1",
    "",
    f,
    "Lost_Inbound",
    "",
    "8",
    "4",
  ];
  const second = ["2026-11-02", a, "", "R2", "", f, "Lost_Inbound", "8"];
  const revoke = [
    "2026-12-01",
    "",
    "",
    "R3",
    "R2",
    f,
    "Reversal_Reimbursement",
    "-8",
  ];
  assert.equal(
    run(s, l, paid(partial, partial, second, revoke)).lines[0].missing,
    8,
  );
  assert.equal(run(s, l, paid(partial, second)).lines[0].stage, "clean");
});

test("FBA 17–19: cooling, past threshold, urgent row, default and overridden cost", () => {
  const s = shipped(
    ship(b, "00391", f, "", "120", "RECEIVING", "2026-12-04"),
    ship(a),
    ship("FBAOLD12345", "00391", f, "", "120", "CLOSED", "2026-09-26"),
  );
  const input = parseInputs(
    [s],
    ledger(
      receipt(90, { id: b, dt: "2026-12-04" }),
      receipt(100),
      receipt(95, { id: "FBAOLD12345", dt: "2026-09-26" }),
    ),
  );
  const r = reconcile(input, defaults, sampleAsOf);
  assert.deepEqual(
    r.lines.map((l) => [l.stage, l.left]),
    [
      ["ready", 5],
      ["review", -15],
      ["wait", 54],
    ],
  );
  assert.equal(r.lines[0].amount, 30000n);
  assert.ok(r.lines[0].defaultCost);
  assert.equal(
    reconcile(input, { ...defaults, defaultCost: 20n * S }, sampleAsOf).lines[0]
      .amount,
    40000n,
  );
  assert.equal(
    reconcile(input, defaults, sampleAsOf, new Map([[r.lines[0].key, 13n * S]]))
      .lines[0].amount,
    26000n,
  );
});

test("FBA: review a 21-day zero-receipt assumption separately from a known open shipment", () => {
  const s = shipped(
    ship(a, "00391", f, "", "120", "", "2026-11-19"),
    ship(b, "00391", f, "", "120", "IN_TRANSIT", "2026-11-19"),
  );
  const r = run(s, ledger()).lines;
  assert.deepEqual(
    r.map((l) => [l.stage, l.flags.includes("F03")]),
    [
      ["ready", true],
      ["wait", false],
    ],
  );
});

test("FBA: same-ASIN MSKUs pool without overwriting; unmatched receipt references stay visible", () => {
  const s = shipped(
    ship(a, "NEW", "", "B0MATCH001", "50"),
    ship(a, "REFURB", "", "B0MATCH001", "50"),
  );
  const r = run(
    s,
    ledger(
      receipt(43, { sku: "", fn: "", asin: "B0MATCH001" }),
      receipt(20, { id: "", sku: "", fn: "", asin: "B0MATCH001" }),
    ),
  ).lines;
  assert.equal(r.length, 1);
  assert.equal(r[0].shipped, 100);
  assert.equal(r[0].received, 43);
  assert.equal(r[0].stage, "review");
  assert.match(r[0].notes.join(" "), /Merged 2 MSKUs/);
});

test("FBA: legacy Received Inventory recognizes actual headers, but generic ledger without event type is rejected", () => {
  const s = shipped(ship());
  const l = textSheet(
    "received-inventory.txt",
    `received-date\tfba-shipment-id\tsku\tquantity\tfulfillment-center-id\n10/16/2026\t${a}\t00391\t120\tONT8`,
  );
  assert.equal(run(s, l).lines[0].stage, "clean");
  const invalid = textSheet(
    "ledger.csv",
    `Date,Reference ID,MSKU,Quantity\n2026-10-16,${a},00391,120`,
  );
  assert.throws(() => run(s, invalid), /Event Type and Reference ID/);
});

test("FBA: ambiguous unassigned payments are not silently deducted or exported as ready", () => {
  const p = paid([
    "2026-11-01",
    "",
    "777-000",
    "R1",
    "",
    f,
    "Lost_Inbound",
    "12",
  ]);
  const l = ledger(receipt(100), receipt(90, { id: b }));
  const r = run(shipped(ship(), ship(b)), l, p);
  assert.ok(r.lines.every((x) => x.stage === "review" && x.reimbursed === 0));
  assert.equal(reportGrids(selectReport(r, "ready"))[0][1].length, 1);
  const r2 = run(
    shipped(ship(), ship(b)),
    l,
    paid([
      "2026-11-01",
      "",
      "777-000",
      "R1",
      "",
      f,
      "Lost_Inbound",
      "12",
      "",
      "",
      `Tracking shipment ${b}`,
    ]),
  );
  assert.equal(r2.lines.find((x) => x.shipment === b)?.missing, 18);
});

test("FBA: date baselines and fixed demo pack", () => {
  const demo = run(
    sampleSheets.shipped,
    sampleSheets.ledger,
    sampleSheets.paid,
  );
  const ready = demo.lines.filter((l) => l.stage === "ready");
  assert.equal(new Set(demo.lines.map((l) => l.shipment)).size, 8);
  assert.equal(demo.eventCount, 46);
  assert.equal(
    ready.reduce((n, l) => n + l.amount, 0n),
    182600n,
  );
  assert.equal(
    ready.reduce((n, l) => n + (l.offset?.amount ?? l.amount), 0n),
    164795n,
  );
  assert.equal(ready[0].reviewDate, sampleAsOf + 5 * DAY);
  assert.deepEqual(
    reportGrids(selectReport(demo, "ready")).map((x) => x[0]),
    ["Claim pack", "Receipt evidence", "Reimbursements"],
  );
});

test("FBA offline scenario: 500 shipped, 452 received, 48 missing, $1,468 at invoice cost", () => {
  const fixture = (file: string) =>
    textSheet(
      file,
      readFileSync(
        new URL(`./fixtures/fba-inbound-offline/${file}`, import.meta.url),
        "utf8",
      ),
    );
  const input = parseInputs([fixture("outbound.csv")], fixture("ledger.csv"));
  assert.deepEqual(
    [input.eventCount, input.receipts.length, input.unassignedReceipts.length],
    [67, 26, 1],
  );
  const initial = reconcile(input, defaults, sampleAsOf);
  const prices = new Map(
    initial.lines.map((l) => [
      l.key,
      fixed(
        l.fnsku === "X00DEMO101"
          ? "32.50"
          : l.fnsku === "X00DEMO102"
            ? "27.90"
            : "24.00",
      ),
    ]),
  );
  const result = reconcile(input, defaults, sampleAsOf, prices);
  const bySku = [...result.lines].sort((a, b) =>
    a.fnsku.localeCompare(b.fnsku),
  );
  assert.deepEqual(
    bySku.map((l) => [l.shipped, l.received, l.missing, l.amount, l.stage]),
    [
      [240, 212, 28, 91000n, "review"],
      [160, 140, 20, 55800n, "review"],
      [100, 100, 0, 0n, "clean"],
    ],
  );
  assert.match(bySku[0].notes.join(" "), /2026-12-02 · SBD1 · \+3 units/);
  assert.doesNotMatch(bySku[1].notes.join(" "), /Unassigned receipt/);
  assert.match(bySku[1].notes.join(" "), /Shipment status is missing/);
  assert.ok(
    bySku.every(
      (l) =>
        l.bol === "BOL-DEMO-261123-01" && l.tracking === "PRO-DEMO-01162304",
    ),
  );
  const [header, row] = reportGrids(selectReport(result, "full"))[0][1];
  assert.equal(row[header.indexOf("Reimbursed units")], "");
  assert.equal(row[header.indexOf("Reimbursement report")], "Not supplied");
  assert.match(
    caseDraft(bySku.slice(0, 2), true),
    /Prior reimbursements have not been checked/,
  );
});

test("FBA: only an unidentified unassigned receipt triggers a batch-wide hold", () => {
  const s = shipped(ship(a, "00391", f), ship(b, "OTHER", "XOTHER001"));
  const matched = [
    receipt(100),
    receipt(100, { id: b, sku: "OTHER", fn: "XOTHER001" }),
  ];
  const named = run(s, ledger(...matched, receipt(3, { id: "" }))).lines;
  assert.equal(named.find((l) => l.shipment === a)?.stage, "review");
  assert.equal(named.find((l) => l.shipment === b)?.stage, "ready");
  const unidentified = run(
    s,
    ledger(...matched, receipt(3, { id: "", sku: "", fn: "" })),
  ).lines;
  assert.ok(
    unidentified.every(
      (l) => l.stage === "review" && l.notes.some((n) => n.includes("or SKU")),
    ),
  );
});

test("FBA: nonstandard 3PL headings keep carton quantities unmapped until confirmed", () => {
  const packing = textSheet(
    "3pl.csv",
    `FBA Shipment #,Dest FC,Carrier / PRO,MSKU,Carton Qty,Unit Landed Cost,Status,Ship Date\n${a},ONT8,PRO-112,00391,40,16.25,CLOSED,2026-11-05`,
  );
  assert.equal(reportKind(packing), "shipped");
  assert.throws(
    () => parseInputs([packing], ledger()),
    /Units shipped \(individual pieces, not cartons\)/,
  );
  const [line] = reconcile(
    parseInputs([{ ...packing, columns: { fields: { qty: 4 } } }], ledger()),
    defaults,
    sampleAsOf,
  ).lines;
  assert.deepEqual(
    [line.shipment, line.shipped, line.amount, line.fc, line.tracking],
    [a, 40, 65000n, "ONT8", "PRO-112"],
  );
  const safe = textSheet(
    "3pl.csv",
    `FBA Shipment No,MSKU,Shipped Qty,Box Qty\n${a},00391,40,2`,
  );
  assert.equal(parseInputs([safe], ledger()).shipped[0].qty, 40);
});

test("FBA: manually map unknown delimited headers in every slot with row selection", () => {
  const shipment = textSheet(
    "packing.csv",
    `Preface\nLoadKey;CatalogKey;PieceCount\n${a};00391;30`,
  );
  const receipts = textSheet(
    "ledger.tsv",
    `ScanDay\tLoadKey\tCatalogKey\tActivity\tDelta\n2026-11-05\t${a}\t00391\tReceipts\t20`,
  );
  const reimbursements = textSheet(
    "credit.txt",
    `Ticket,LoadKey,CatalogKey,CreditType,Count\nC123,${a},00391,Lost_Inbound,5`,
  );
  const result = reconcile(
    parseInputs(
      [
        {
          ...shipment,
          columns: { header: 1, fields: { shipment: 0, msku: 1, qty: 2 } },
        },
      ],
      {
        ...receipts,
        columns: {
          fields: { date: 0, reference: 1, msku: 2, event: 3, qty: 4 },
        },
      },
      {
        ...reimbursements,
        columns: { fields: { id: 0, shipment: 1, msku: 2, reason: 3, qty: 4 } },
      },
    ),
    defaults,
    sampleAsOf,
  );
  assert.deepEqual(
    [
      result.lines[0].shipped,
      result.lines[0].received,
      result.lines[0].missing,
    ],
    [30, 20, 5],
  );
  assert.throws(
    () =>
      parseInputs(
        [
          {
            ...shipment,
            columns: { header: 1, fields: { shipment: 0, msku: 1, qty: 1 } },
          },
        ],
        ledger(),
      ),
    /only one field/,
  );
});

test("FBA: zero-receipt CLOSED TSV uses Created or STA name and distinguishes no date", () => {
  const shipment = (meta: string) =>
    textSheet(
      "shipment.tsv",
      `Shipment ID\tFBA1907H3V9Q\nShip To\tFTW1\nStatus\tCLOSED\n${meta}Merchant SKU\tFNSKU\tTitle\tShipped\n00391\t${f}\tMissing carton\t36`,
    );
  for (const meta of [
    "Created\t2026-11-05\n",
    "Name\tSTA (11/05/2026 15:10)-FTW1\n",
    "Created Date\t11/05/2026 15:10\n",
  ]) {
    const result = run(shipment(meta), ledger());
    const [line] = result.lines;
    assert.deepEqual(
      [line.stage, line.claim, line.amount, line.left],
      ["ready", 36, 54000n, 25],
    );
    assert.ok(line.flags.includes("F03"));
    assert.equal(line.basis, "Shipment creation date (fallback)");
    assert.equal(reportGrids(selectReport(result, "ready"))[0][1].length, 2);
  }
  const shipDate = run(shipment("Shipped\t2026-11-05\n"), ledger()).lines[0];
  assert.equal(shipDate.basis, "Ship date (fallback)");
  const bad = run(shipment(""), ledger());
  assert.equal(bad.lines[0].stage, "review");
  assert.ok(bad.lines[0].flags.includes("F03"));
  assert.match(
    caseDraft(bad.lines, true, true),
    /confirm the verified delivery date.*investigation only/,
  );
  assert.equal(reportGrids(selectReport(bad, "ready"))[0][1].length, 1);
});
