import test from "node:test";
import assert from "node:assert/strict";
import * as XLSX from "xlsx";
import {
  csvGrid,
  grid,
  prepare,
  read,
  setup,
  type Side,
} from "../src/tools/quickbooks-bank/input";
import {
  reconcile,
  oppositeRisk,
  scopeError,
} from "../src/tools/quickbooks-bank/engine";
import {
  sampleBank,
  sampleBooks,
  reviewBook,
} from "../src/tools/quickbooks-bank/report";

const config = (csv: string, side: Side = "bank") =>
  setup(csvGrid(side + ".csv", csv), side);
const parsed = (csv: string) => prepare(config(csv));
const lines = (raw: string) =>
  parsed("Date,Description,Amount,Reference\n" + raw).valid;
const row = (name: string, id = "", n = "-120", date = "2026-11-16") =>
  [date, name, n, id].join(",");
const compare = (a: string[], b: string[], days = 3) =>
  reconcile(lines(a.join("\n")), lines(b.join("\n")), days);
test("equal totals still reveal one extra and the bank-only transaction, with original rows", () => {
  const a = prepare(setup(grid("bank", "CSV", sampleBank), "bank")),
    b = prepare(setup(grid("books", "Checking", sampleBooks), "books"));
  assert.equal(a.net, -24000n);
  assert.equal(b.net, a.net);
  assert.equal(b.skipped, 1);
  const result = reconcile(a.valid, b.valid, 3);
  assert.deepEqual(
    result.map((finding) => finding.action),
    ["Check for a duplicate import", "Check register or pending feed"],
  );
  assert.deepEqual(
    result.map((r) => [
      r.kind,
      r.extra,
      r.bank.map((l) => l.row),
      r.books.map((l) => l.row),
    ]),
    [
      ["duplicate", 1, [2], [6, 7]],
      ["bank", 0, [3], []],
    ],
  );
  const wb = reviewBook(
    a,
    b,
    3,
    "USD",
    result,
    new Map([[result[0], { done: true, note: "=1+1" }]]),
  );
  const reread = XLSX.read(
    XLSX.write(wb, { type: "buffer", bookType: "xlsx" }),
  );
  assert.equal(reread.Sheets.Review.D2.f, undefined);
  assert.equal(reread.Sheets.Review.D2.v, "=1+1");
  assert.equal(reread.Sheets.Review.J2.v, 120);
  assert.equal(reread.Sheets.Review.C2.v, "Yes");
  assert.equal(reread.Sheets.Evidence["!ref"], "A1:N5");
});
test("missing refs and repeated descriptions never pick an arbitrary pair", () => {
  const a = row("Oak"),
    b = row("Harbor");
  for (const left of [[a, b], [b, a], [a]]) {
    const r = compare(left, [a, a]);
    assert.deepEqual(
      r.map((f) => f.kind),
      ["conflict"],
    );
    assert.equal(r[0].books.length, 2);
  }
  assert.equal(compare([row("POS")], [row("POS")])[0].kind, "conflict");
  assert.equal(compare([row("Oak")], [row("Harbor")])[0].kind, "conflict");
  assert.equal(
    compare([row("Oak", "001")], [row("Oak", "1")])[0].kind,
    "conflict",
  );
  assert.equal(
    compare([row("Coffee shop", "ACH")], [row("Bookshop", "ACH")])[0].kind,
    "conflict",
  );
});
test("a common reference wins over position and the remaining unique payee can match", () => {
  const r = compare(
    [row("POS OAK STREET USA"), row("Other", "001")],
    [row("Other", "001"), row("Oak Street")],
  );
  assert.equal(r.length, 2);
  assert.ok(r.every((f) => f.kind === "matched"));
  assert.ok(r.every((f) => f.bank[0].row !== f.books[0].row));
});
test("posting window handles months, credit reversals and outstanding checks", () => {
  const a = row("Store", "100", "-1.21", "2026-11-30"),
    b = row("Store", "100", "-1.21", "2026-12-03");
  assert.equal(compare([a], [b])[0].kind, "matched");
  assert.deepEqual(
    compare([a], [b], 2).map((f) => f.kind),
    ["bank", "books"],
  );
  const reverse = b.replace("-1.21", "1.21");
  assert.deepEqual(
    compare([a], [reverse]).map((f) => f.kind),
    ["bank", "books"],
  );
  assert.equal(oppositeRisk(lines(a), lines(reverse), 3), true);
});
test("one-sided repeated common ID flags only the repeat count", () => {
  const r = compare(
    [row("A", "A01", "50")],
    [row("B", "007"), row("B", "007")],
  );
  assert.equal(r[0].kind, "duplicate");
  assert.equal(r[0].extra, 1);
});
test("conventional bank CSV and QBO payments, deposits and charge card columns", () => {
  const bank = parsed(
    'Date,Description,Credit,Debit\n1/31/26,Rent,0,"1,259.42"\n2/1/26,Sales,1600.59,',
  );
  assert.equal(bank.net, 34117n);
  const books = prepare(
    config(
      "Date,Ref No.,Payee,Payment,Deposit,Account,Balance\n1/31/26,,Rent,1259.42,,Expenses,0\n2/1/26,,Sales,,1600.59,Income,1600.59",
      "books",
    ),
  );
  assert.equal(books.error, "");
  assert.equal(books.net, bank.net);
  assert.deepEqual(
    reconcile(bank.valid, books.valid, 3).map((r) => r.kind),
    ["matched", "matched"],
  );
  const card = parsed(
    "Post Date,Payee,Charge,Payment\n2026-09-01,A,19.01,\n2026-09-03,B,,25",
  );
  assert.equal(card.net, 599n);
  const dr = parsed(
    "Posted Date,Amount,Debit/Credit\n2026-10-09,15.12,DR\n2026-10-10,4,CR",
  );
  assert.equal(dr.net, -1112n);
});
test("preamble, blank lines, date order, cents, totals, bad fields and delimiter", () => {
  const p = parsed(
    "Activity\n\nDate;Description;Amount\n31/01/2026;Rent;(1.210,04)\n\n02/02/2026;Visa;10,10\n31/02/2026;Visa;9\n01/02/2026;Gas;0.001\nTotal;;111",
  );
  assert.equal(p.first, "2026-01-31");
  assert.equal(p.net, -119994n);
  assert.equal(p.invalid.length, 2);
  assert.equal(p.skipped, 1);
  assert.deepEqual(
    p.valid.map((r) => r.row),
    [4, 6],
  );
  const invalid = parsed(
    "Date,Credit,Debit\n1/2/26,12,3\n1/2/26,0,0\n1/3/26,,4,555",
  );
  assert.equal(invalid.invalid.length, 3);
  assert.match(invalid.error, /No usable/);
});
test("account scope, currency mismatch and same file protection", () => {
  const c = config(
    "Account,Date,Amount,Currency\nA,12/01/26,-120,USD\nB,12/02/26,160,CAD",
  );
  assert.match(prepare(c).error, /Select one/);
  const a = prepare({ ...c, account: "A" }),
    b = prepare({ ...c, account: "B" });
  assert.equal(a.valid.length, 1);
  assert.equal(a.excluded, 1);
  assert.match(scopeError(a, b), /Currencies/);
  assert.match(scopeError(a, a), /same file/);
  assert.match(
    parsed("Date,Amount\n1/2/26,£20\n1/3/26,€10").error,
    /currencies/,
  );
});
test("grouped detail report keeps the chosen account and drops headings and balances", () => {
  const c = config(
    ",Date,Name,Amount\nChecking,,,\nBeginning Balance,,,20\n,1/1/26,Name,6\nTotal for Checking,,,6\nVisa,,,\n,1/1/26,Store,-4\nTotal for Visa,,,-4",
    "books",
  );
  assert.deepEqual(prepare(c).accounts, ["Checking", "Visa"]);
  assert.equal(prepare({ ...c, account: "Visa" }).net, -400n);
});
test("Excel preserves leading zero references, physical sheet offsets and dates", async () => {
  for (const bookType of ["xlsx", "xls"] as const) {
    const wb = XLSX.utils.book_new(),
      ws = XLSX.utils.aoa_to_sheet(
        [
          ["Date", "Num", "Amount"],
          [46023, 17, -22.06],
        ],
        {},
      );
    ws.A2.z = "mm/dd/yyyy";
    ws.B2.z = "00000";
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.aoa_to_sheet([["Audit"], ["Prepared"]]),
      "Cover",
    );
    XLSX.utils.book_append_sheet(wb, ws, "Register");
    const file = new File(
      [XLSX.write(wb, { bookType, type: "array" })],
      "statement." + bookType,
    );
    const sheets = await read(file);
    assert.equal(sheets[0].sheet, "Register");
    const p = prepare(setup(sheets[0], "books"));
    assert.equal(p.first, "2026-01-01");
    assert.equal(p.valid[0].ref, "00017");
    assert.equal(p.net, -2206n);
  }
});
test("250 transactions after a bank disconnect, 15 missing and 2 extra entries", () => {
  const monthly = Array.from({ length: 250 }, (_, i) =>
    row("Vendor " + i, String(i + 100), String(i + 1)),
  );
  const books = monthly.slice(0, 235).concat(monthly.slice(21, 23));
  const r = compare(monthly, books);
  assert.equal(r.filter((f) => f.kind === "bank").length, 15);
  assert.equal(r.filter((f) => f.kind === "duplicate").length, 2);
  assert.equal(r.filter((f) => f.kind === "matched").length, 233);
});
test("no lost or reused rows across dense and ambiguous groups", () => {
  const a = lines(
    Array.from({ length: 3500 }, (_, i) =>
      row(
        "Shop",
        i % 3 ? String(i % 30) : "",
        String((i % 5) + 1),
        "2026-11-" + ((i % 22) + 1),
      ),
    ).join("\n"),
  );
  const b = a
    .filter((_, i) => i % 7)
    .reverse()
    .map((l) => ({ ...l }));
  const result = reconcile(a, b, 3);
  for (const [side, expected] of [
    ["bank", a],
    ["books", b],
  ] as const) {
    const actual = result.flatMap((f) => f[side]);
    assert.equal(actual.length, expected.length);
    assert.equal(new Set(actual).size, expected.length);
  }
});
test("headerless export includes the first physical transaction", () => {
  const p = parsed(
    '"11/16/2026","-120.00","*","","Print Shop"\n"11/16/2026","-100.00","*","","Hotel"',
  );
  assert.equal(p.valid.length, 2);
  assert.equal(p.net, -22000n);
  assert.equal(p.valid[0].row, 1);
  assert.equal(p.valid[0].name, "Print Shop");
  assert.equal(parsed("2026-03-02,Deli,-2.16").net, -216n);
});
test("payee-only collisions require complete one-to-one evidence", () => {
  const a = row("Oak Street"),
    b = row("Harbor Freight Co");
  assert.deepEqual(
    compare([a, b], [b, a]).map((r) => r.kind),
    ["matched", "matched"],
  );
  const uncertain = compare([a, b], [a, a]);
  assert.equal(uncertain[0].kind, "conflict");
  assert.match(uncertain[0].why, /repeated payee/);
  assert.equal(compare([a, b], [b, row("Another vendor")])[0].kind, "conflict");
});
test("US card CSV with trailing commas prefers posting date and explicit header currencies", () => {
  const a = parsed(
    "Details,Posting Date,Description,Amount,Type,Balance,Check or Slip #\nDEBIT,01/10/2026,Shop,-9.12,CARD,98,,",
  );
  assert.equal(a.valid[0].name, "Shop");
  assert.equal(a.valid[0].ref, "");
  assert.equal(a.net, -912n);
  const b = parsed(
    "Transaction Date,Post Date,Amount (CAD)\n1/2/26,1/3/26,400",
  );
  assert.equal(b.first, "2026-01-03");
  assert.equal(b.currency, "CAD");
  assert.match(
    scopeError(b, parsed("Date,Amount,Currency\n1/2/26,400,USD")),
    /Currencies differ/,
  );
});
