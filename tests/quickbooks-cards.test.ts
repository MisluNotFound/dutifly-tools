import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  prepare,
  setup,
  read,
  csvGrid,
} from "../src/tools/quickbooks-bank/input";
import { reconcile, difference } from "../src/tools/quickbooks-bank/engine";
import { checkSetup, cardRows } from "../src/tools/quickbooks-bank/preflight";
import { reviewBook, forExcel } from "../src/tools/quickbooks-bank/report";
const fixtures = async () =>
  Promise.all(
    [
      "Business_Card_Activity_Nov2026.csv",
      "QBO_Business_Card_Register_Nov2026.xlsx",
    ].map(
      async (file) =>
        (
          await read(
            new File([readFileSync("tests/fixtures/larkspur/" + file)], file),
          )
        )[0],
    ),
  );
test("one statement with employee cards: preserve both IDs, correct direction and all original rows", async () => {
  const [a, b] = await fixtures();
  const bank = setup(a, "bank"),
    books = prepare(setup(b, "books"));
  const partial = prepare({ ...bank, account: "-31010" });
  assert.equal(partial.net - books.net, 685032n);
  assert.equal(
    prepare({ ...bank, account: "-31010", flip: true }).net - books.net,
    290960n,
  );
  const proposal = checkSetup(prepare(bank), books, 3)!;
  assert.equal(proposal.multi, true);
  assert.deepEqual(proposal.direction, {
    same: 0,
    opposite: 46,
    reverse: true,
  });
  assert.deepEqual(
    cardRows(proposal.all).map((c) => [c.id, c.count]),
    [
      ["-31010", 24],
      ["-31028", 24],
    ],
  );
  const combined = prepare({ ...proposal.all.config, flip: true });
  assert.equal(combined.net - books.net, 66386n);
  assert.equal(combined.excluded, 0);
  const findings = reconcile(combined.valid, books.valid, 3);
  assert.equal(findings[2].action, "Check receipt, tax and tip");
  assert.equal(
    findings.find((item) => item.kind === "likely")?.action,
    "Compare descriptions and confirm",
  );
  assert.deepEqual(
    findings.slice(0, 6).map((f) => f.kind),
    ["duplicate", "bank", "amount", "books", "conflict", "conflict"],
  );
  assert.equal(findings.filter((f) => f.kind === "likely").length, 38);
  assert.equal(findings.filter((f) => f.kind === "matched").length, 4);
  const [dup, missing, typo, uncleared, parking, autopay] = findings;
  assert.equal(dup.extra, 1);
  assert.equal(dup.bank[0].cents, -84275n);
  assert.deepEqual(dup.books.map((l) => l.row).sort(), [13, 14]);
  assert.equal(missing.bank[0].cents, -21864n);
  assert.equal(typo.bank[0].cents, -15428n);
  assert.equal(typo.books[0].cents, -14528n);
  assert.equal(difference(typo), 900n);
  assert.equal(uncleared.books[0].cents, -4875n);
  assert.equal(parking.bank.length, 2);
  assert.equal(parking.books.length, 2);
  assert.equal(parking.extra, 0);
  assert.equal(autopay.bank[0].cents, 624873n);
  const air = findings.filter((f) => f.bank[0]?.name.startsWith("ALASKA"));
  assert.deepEqual(
    air.map((f) => [f.bank[0].cents, f.books[0].cents]),
    [
      [-38760n, -38760n],
      [38760n, 38760n],
    ],
  );
  for (const [side, source] of [
    ["bank", combined],
    ["books", books],
  ] as const) {
    const all = findings.flatMap((f) => f[side]);
    assert.equal(all.length, source.valid.length);
    assert.equal(new Set(all).size, source.valid.length);
  }
  const excel = reviewBook(combined, books, 3, "USD", findings, new Map());
  assert.match(forExcel(excel, "Summary"), /-31010, -31028/);
  assert.equal(excel.Sheets.Review.M4.v, 9);
});
const records = (data: string) =>
  prepare(
    setup(
      csvGrid("c.csv", "Date,Description,Amount,Reference\n" + data),
      "bank",
    ),
  ).valid;
const row = (s: string, n = -100, ref = "", d = 10) =>
  ["11/" + d + "/26", s, n, ref].join(",");
const group = (a: string[], b: string[]) =>
  reconcile(records(a.join("\n")), records(b.join("\n")), 3);
test("a single matching receipt does not hide a second entry, and two valid charges stay ambiguous", () => {
  const a = row("SQ *CENTRAL EVENTS LLC SEATTLE WA", -100, "102");
  const b = row("Central Events", -100, "102"),
    c = row("Central Events", -100, "", 9);
  assert.deepEqual(
    group([a], [b, c]).map((g) => g.kind),
    ["duplicate"],
  );
  assert.deepEqual(
    group([a, a], [b, c]).map((f) => f.kind),
    ["conflict"],
  );
  assert.deepEqual(
    group([a, a.replace("102", "103")], [b, b.replace("102", "103")]).map(
      (f) => f.kind,
    ),
    ["matched", "matched"],
  );
  assert.ok(
    group([a], [b, row("Central Garage")]).every((f) => f.kind !== "duplicate"),
  );
});
test("amount differences need mutual uniqueness, merchant evidence, sign and proximity", () => {
  const a = row("TST* MARKET STREET MKT 001 SAN JOSE CA");
  const b = row("Market Street Market", -95, "", 9);
  assert.equal(group([a], [b])[0].kind, "amount");
  for (const pair of [
    [[a], [b, b]],
    [[a, a], [b]],
    [[a], [row("Market Street Market", 95)]],
    [[a], [row("Market Street Market", -95, "", 4)]],
    [[a], [row("Market Street Motors", -95)]],
    [[a], [row("Market Street Market", -40)]],
  ] as const) {
    assert.ok(
      group([...pair[0]], [...pair[1]]).every((g) => g.kind !== "amount"),
    );
  }
});
test("ordinary bank accounts and mixed currencies cannot be suggested as a combined statement", () => {
  const q = prepare(
    setup(csvGrid("ledger.csv", "Date,Payee,Amount\n11/2/26,Foo,-12"), "books"),
  );
  const a =
    "Date,Account,Amount,Currency\n11/2/26,Checking,12,USD\n11/2/26,Savings,11,USD";
  assert.equal(
    checkSetup(prepare(setup(csvGrid("bank.csv", a), "bank")), q, 3),
    undefined,
  );
  const mixed = prepare(
    setup(
      csvGrid(
        "card.csv",
        a.replace("Account", "Card Number").replace("11,USD", "11,CAD"),
      ),
      "bank",
    ),
  );
  assert.equal(checkSetup(mixed, q, 3), undefined);
  assert.match(
    prepare({ ...mixed.config, combine: true }).error,
    /Multiple currencies/,
  );
  const selected = checkSetup(
    prepare({ ...mixed.config, account: "Checking" }),
    q,
    3,
  );
  assert.equal(selected?.multi, false);
  assert.equal(selected?.direction.reverse, true);
});
