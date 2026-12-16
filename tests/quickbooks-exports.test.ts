import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  read,
  prepare,
  chooseSheets,
  setup,
  csvGrid,
  grid,
} from "../src/tools/quickbooks-bank/input";
import { reconcile } from "../src/tools/quickbooks-bank/engine";
import { reviewBook, forExcel } from "../src/tools/quickbooks-bank/report";

const cedar = () =>
  read(
    new File(
      [readFileSync("tests/fixtures/cedar-vale-november.xlsx")],
      "close.xlsx",
    ),
  );
const run = (a: string, b: string, days = 3) =>
  reconcile(
    prepare(setup(csvGrid("bank", a), "bank")).valid,
    prepare(setup(csvGrid("reg", b), "books")).valid,
    days,
  );
test("four-sheet monthly close: all 137 rows accounted for, each group checked against the independent workpaper", async () => {
  const sheets = await cedar();
  const { bank, books, clear } = chooseSheets(sheets.reverse());
  assert.equal(clear, true);
  assert.equal(bank.sheet, "银行流水");
  assert.equal(books.sheet, "QBO明细");
  const a = prepare(setup(bank, "bank")),
    b = prepare(setup(books, "books"));
  assert.equal(a.valid.length, 67);
  assert.equal(b.valid.length, 70);
  assert.equal(a.net - b.net, -71750n);
  const r = reconcile(a.valid, b.valid, 3);
  const groups = new Set<string>();
  for (const f of r) {
    const ids = new Set([...f.bank, ...f.books].map((l) => l.raw.at(-1)!));
    assert.equal(ids.size, 1, f.why);
    const [id] = ids;
    assert.ok(!groups.has(id));
    groups.add(id);
  }
  assert.equal(groups.size, 69);
  assert.deepEqual(
    r.slice(0, 7).map((f) => f.kind),
    ["duplicate", "bank", "fee", "timing", "timing", "timing", "batch"],
  );
  assert.deepEqual(
    r.slice(0, 3).map((f) => (f.bank[0] ?? f.books[0]).cents),
    [-12000n, -12000n, -1800n],
  );
  assert.equal(r.filter((f) => f.kind === "matched").length, 33);
  assert.equal(r.filter((f) => f.kind === "likely").length, 29);
  const wb = reviewBook(a, b, 3, "USD", r, new Map());
  assert.equal(wb.Sheets.Review.H8.v, 1887.9);
  assert.equal(wb.Sheets.Review.G8.v, 1887.9);
  assert.match(forExcel(wb, "Review"), /CB7632/);
});
test("removing all hand-entered match IDs and swapping sheet order gives the same result", async () => {
  const { bank, books } = chooseSheets(await cedar());
  for (const s of [bank, books]) s.rows.forEach((r) => r.pop());
  const a = setup(bank, "bank"),
    b = setup(books, "books");
  const r = reconcile(prepare(a).valid, prepare(b).valid, 3);
  assert.equal(r.filter((f) => f.kind === "matched").length, 33);
  assert.equal(r.filter((f) => f.kind === "likely").length, 29);
  assert.equal(r.filter((f) => f.kind === "conflict").length, 0);
  a.map.ref = b.map.ref = -1;
  assert.equal(
    reconcile(prepare(a).valid, prepare(b).valid, 5).filter(
      (f) => f.kind === "duplicate",
    ).length,
    1,
  );
});
test("different bank ID and QBO Num can share a document, conflicting invoices override equal IDs", () => {
  const a =
    "Posting Date,Description,Reference,Amount\n2026-10-01,ACH RED OAK INV-2233,T145,400";
  const b =
    "Date,Name,Num,Memo,Amount\n2026-10-02,Red Oak,PMT-50,Invoice 2233,400";
  assert.equal(run(a, b)[0].kind, "matched");
  assert.equal(
    run(a, b.replace("2233", "2244").replace("PMT-50", "T145"))[0].kind,
    "conflict",
  );
  assert.equal(
    run(a, b.replace("Invoice 2233", "").replace("Red Oak", "Green Tree"))[0]
      .kind,
    "conflict",
  );
});
test("checks only get a later clearing suggestion with a unique matching number, sign and amount", () => {
  const a = "Date,Description,Amount\n10/29/26,CHK #451,-250";
  const b = "Date,Transaction Type,Num,Amount\n10/21/26,Check,451,-250";
  assert.equal(run(a, b)[0].kind, "timing");
  assert.equal(run(a, b)[0].action, "Confirm the clearing date");
  assert.equal(run(a, b, 10)[0].kind, "matched");
  for (const other of [
    b.replace("451", "452"),
    b.replace("-250", "-251"),
    b.replace("10/21", "08/21"),
    b + "\n10/22/26,Check,451,-250",
  ])
    assert.ok(run(a, other).every((f) => !f.bank.length || !f.books.length));
});
test("settlement requires batch code, exact net and no competing payout", () => {
  const a = "Date,Description,Amount\n11/5/26,Stripe payout AB7654,98";
  const b =
    "Date,Payee,Memo,Amount\n11/4/26,Customer A,AB7654,100\n11/4/26,Stripe,AB7654,-2";
  assert.equal(run(a, b)[0].kind, "batch");
  assert.equal(run(a, b)[0].action, "Verify payout total after fees");
  for (const other of [
    b.replace("-2", "-2.01"),
    b.replaceAll("AB7654", ""),
    b.replace("11/4", "11/1"),
  ])
    assert.ok(run(a, other).every((f) => f.kind !== "batch"));
  assert.ok(
    run(a + "\n11/6/26,Payout AB7654,98", b).every((f) => f.kind !== "batch"),
  );
});
test("two statements or generic tabs require confirmation, summary is never auto-paired", () => {
  const g = (n: string) =>
    grid("a", n, [
      ["Date", "Description", "Amount"],
      ["11/1/26", "Service", "-5"],
    ]);
  assert.equal(chooseSheets([g("QBO"), g("Bank 1"), g("Bank 2")]).clear, false);
  assert.equal(chooseSheets([g("Sheet1"), g("Sheet2")]).clear, false);
  assert.equal(chooseSheets([g("QBO"), g("Bank summary")]).clear, false);
});
test("Chinese account exports, compact dates, tab-separated split columns and debit indicators", () => {
  const a = prepare(
    setup(
      csvGrid(
        "statement.tsv",
        "交易日期\t交易对方\t支出金额(元)\t收入金额(元)\t币种\n20261109\t供应商\t120\t\t人民币\n2026年11月10日\t客户\t\t210\t人民币\n合计\t\t120\t210",
      ),
      "bank",
    ),
  );
  assert.equal(a.net, 9000n);
  assert.equal(a.currency, "CNY");
  assert.equal(a.valid.length, 2);
  const b = prepare(
    setup(
      csvGrid(
        "export.csv",
        "Date,Description,Type,Amount\n11/9/26,Gas,Debit,25\n11/10/26,Refund,Credit,10",
      ),
      "bank",
    ),
  );
  assert.equal(b.net, -1500n);
});
test("OFX XML and Web Connect SGML parse posted activity without running or expanding embedded content", async () => {
  for (const ext of ["qbo", "qfx", "ofx"]) {
    const data =
      "<OFX><BANKMSGSRSV1><STMTRS><CURDEF>USD<ACCTID>0123<BANKTRANLIST><STMTTRN><TRNTYPE>CHECK<DTPOSTED>20261115000000[-5:EST]<TRNAMT>-15.22<FITID>001100<CHECKNUM>1234<NAME>Shop &amp; Co</STMTTRN></BANKTRANLIST></STMTRS></BANKMSGSRSV1></OFX>";
    const xml = data.replace(/<([A-Z]+)>([^<]+)(?=<)/g, "<$1>$2</$1>");
    const [g] = await read(
      new File([ext === "ofx" ? xml : data], "bank." + ext),
    );
    const p = prepare(setup(g, "bank"));
    assert.equal(p.net, -1522n);
    assert.equal(p.first, "2026-11-15");
    assert.equal(p.valid[0].ref, "001100");
    assert.equal(p.valid[0].name, "Shop & Co");
    assert.equal(p.valid[0].code, "1234");
    await assert.rejects(
      read(
        new File(
          [data.replace("<NAME>", "<CORRECTFITID>124<NAME>")],
          "bank." + ext,
        ),
      ),
      /corrections/,
    );
  }
});
