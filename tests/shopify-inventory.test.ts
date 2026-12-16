import assert from "node:assert/strict";
import { test } from "node:test";
import Papa from "papaparse";
import * as XLSX from "xlsx";
import { importCsv, auditCsv, preflight, quantity, retryRows, shopItems, verify } from "../src/tools/shopify-inventory/engine";
import { autoWarehouse, parseInventoryCsv, readInventoryFile, shopColumns, warehouseMapIssue } from "../src/tools/shopify-inventory/input";
import { samples } from "../src/tools/shopify-inventory/sample";

const header = "Handle,Option1 Value,Option2 Value,Option3 Value,SKU,Location,On hand (current),On hand (new),Bin name,Available (not editable),HS Code";
const grid = (body: string) => parseInventoryCsv("shop.csv", `${header}\n${body}`);
const items = (body: string) => shopItems(grid(body));
const warehouse = (body: string, locations: [string, string][] = []) => {
  const grid = parseInventoryCsv("warehouse.csv", `SKU,Warehouse,On Hand,Bin\n${body}`);
  return { grid, map: autoWarehouse(grid), locations: new Map(locations) };
};
const table = (csv: string) => Papa.parse<Record<string, string>>(csv, { header: true }).data;

test("Shopify checks keep blank, zero, negative, unchanged and Not stocked distinct", () => {
  const result = preflight(items(`bolt,Black,,,001,Austin,5,0,X,5,000001
bolt,Black,,,001,Tulsa,8,,Y,4,000001
bolt,Black,,,001,Dallas,6,6,Z,6,000001
nail,Silver,,,002,Austin,Not stocked,7,B,0,010101
cap,Default Title,,,003,Austin,1,-2,,1,
soap,Default Title,,,004,Austin,,3,,1,
soap,Default Title,,,004,Dallas,3,3.5,,1,`));
  assert.deepEqual(result.map((r) => r.status), ["ready", "unchanged", "unchanged", "ready", "ready", "blocked", "blocked"]);
  assert.deepEqual(result.map((r) => r.proposed), ["0", "", "6", "7", "-2", "3", "3.5"]);
  const out = table(importCsv(result));
  assert.deepEqual(Object.keys(out[0]), ["Handle", "Option1 Value", "Option2 Value", "Option3 Value", "Location", "On hand (current)", "On hand (new)"]);
  assert.deepEqual(out.map((r) => [r["On hand (current)"], r["On hand (new)"]]), [["5", "0"], ["Not stocked", "7"], ["1", "-2"]]);
});

test("wrong Shopify layouts, incomplete variants, shifted rows and duplicate keys are caught", () => {
  assert.throws(() => shopColumns(parseInventoryCsv("wrong.csv", "Handle,SKU,New York\nbolt,001,8")), /All states.*Available/);
  assert.throws(() => grid('x,"unterminated'), /Could not read the CSV/);
});

test("whitespace location keys and ordinal option fields never bypass duplicate detection", () => {
  const result = preflight(items(`a,Blue,S,,001,Austin,2,6,,,
a,Blue,S,,001,AUSTIN,2,4,,,
a,Blue,M,,001,Austin,2,6,,,
b,,M,,002,Austin,1,5,,,
c,Color,,XL,003,Austin,2,6,,,
d,Default Title,,,004, Austin,2,6,,,
e,Default Title,,,005,Tulsa,2,6,,,,extra`));
  assert.deepEqual(result.map((r) => r.status), ["blocked", "blocked", "ready", "blocked", "blocked", "blocked", "blocked"]);
  const withSpaces = parseInventoryCsv("spaces", "Handle,Option 1 Value,Location,On hand (current),On hand (new)\na,Default Title,Austin,1,2");
  assert.equal(preflight(shopItems(withSpaces))[0].status, "ready");
});

test("combines distinct bins only and uses SKU across the whole Shopify export", () => {
  const result = preflight(items(`bolt,Black,,,001,Austin,7,,,,
bolt,Black,,,001,Dallas,8,,,,
nail,Default Title,,,001,Seattle,3,,,,
mug,Default Title,,,002,Austin,4,,,,
mug,Default Title,,,002,Dallas,0,,,,
tee,Default Title,,,003,Austin,9,,,,`), warehouse(`001,Austin,5,A\n002,TX-A,6,B\n002,TX-A,5,C\n002,Dallas,2,D\n002,Dallas,3,d\n003,Austin,5,\n003,Austin,6,\n002,Other,8,X`, [["TX-A", "Austin"]]));
  assert.equal(result.filter((r) => r.status === "ready").length, 1);
  assert.equal(result[3].proposed, "11");
  assert.match(result[3].reason, /2 distinct/);
  assert.match(result[4].reason, /Duplicate bin/);
  assert.match(result[5].reason, /distinct bin/);
  assert.match(result[6].reason, /more than one Shopify variant/);
  for (const row of result.slice(0, 3)) {
    assert.equal(row.status, "unchanged");
    assert.equal(row.reason, 'Duplicate SKU "001" — skipped until SKUs are unique');
  }
  assert.match(result[7].reason, /Location not found/);
});

test("one malformed bin blocks the whole target; source conflicts and missing rows do not wipe stock", () => {
  const result = preflight(items(`bolt,Black,,,01,Austin,5,6,,,
mug,Default Title,,,02,Austin,9,,,,
cap,Default Title,,,03,Austin,11,,,,
sleeve,Default Title,,,04,Austin,11,5,,,`), warehouse(`01,Austin,2,A\n01,Austin,?,B\n02,Austin,0,C\n2,Austin,3,D`));
  assert.deepEqual(result.map((r) => r.status), ["blocked", "ready", "unchanged", "blocked", "blocked"]);
  assert.equal(result[1].proposed, "0");
  assert.match(result[2].reason, /No warehouse count/);
  assert.match(result[3].reason, /No warehouse count for this draft/);
  assert.match(result[4].reason, /leading zeros/);
  assert.match(preflight(items("bolt,Black,,,01,Austin,5,6,,,"), warehouse("01,Austin,7,A"))[0].reason, /disagrees/);
});

test("warehouse errors identify the source row and distinguish blank, fractional and extra cells", () => {
  const result = preflight(items(`a,Blue,,,001,Austin,5,,,,
b,Blue,,,002,Austin,6,,,,
c,Blue,,,003,Austin,7,,,,`), warehouse("001,Austin,,A\n002,Austin,12.5,B\n003,Austin,5,C,extra"));
  assert.deepEqual(result.map(row => row.reason), [
    "Row 2 is blank.", 'Row 3 has "12.5" — enter a whole number.', "Row 4 has extra columns.",
  ]);
  assert.ok(result.every(row => row.status === "blocked" && !row.proposed));
});

test("verification separates matched, not changed, changed differently, missing and duplicate results", () => {
  const plan = preflight(items(`a,Blue,,,001,Austin,10,0,,,
a,Blue,,,001,Seattle,8,12,,,
a,Red,,,002,Austin,6,12,,,
a,Red,,,002,Seattle,8,9,,,
b,Default Title,,,003,Tulsa,4,8,,,
c,Default Title,,,004,Tulsa,8,8,,,`));
  const fresh = items(`a,Blue,,,001,AUSTIN,0,,,,
a,Blue,,,001,Seattle,8,,,,
a,Red,,,002,Austin,11,,,,
b,Default Title,,,003,Tulsa,8,,,,
b,Default Title,,,003,TULSA,8,,,,`);
  const checks = verify(plan, fresh);
  assert.deepEqual(checks.map((r) => r.status), ["matched", "different", "different", "missing", "unreadable"]);
  assert.match(checks[1].reason, /original quantity/);
  assert.match(checks[2].reason, /stock movements/);
  assert.deepEqual(table(importCsv(retryRows(checks))).map(row => [row.Location, row["On hand (current)"], row["On hand (new)"]]), [
    ["Seattle", "8", "12"], ["Austin", "11", "12"],
  ]);
  assert.equal(plan[2].from, "6");
});

test("retry uses the fresh identity and baseline, keeps zero and skips unreadable stock", () => {
  const plan = preflight(items("a,Blue,,,001,Austin,10,0,,,"));
  const fresh = items("a,Blue,,,001,AUSTIN,6,,,,");
  const retry = table(importCsv(retryRows(verify(plan, fresh))));
  assert.deepEqual(retry.map(row => [row.Location, row["On hand (current)"], row["On hand (new)"]]), [["AUSTIN", "6", "0"]]);
  for (const current of ["0", "", "12.5"]) {
    assert.deepEqual(retryRows(verify(plan, [{ ...fresh[0], current }])), []);
  }
});

test("correctly parses official-style sample, BOM and quoted multiline text; exports safe text", () => {
  const sample = samples.shop(), wh = samples.warehouse();
  const result = preflight(shopItems(sample), { grid: wh, map: autoWarehouse(wh), locations: new Map() });
  assert.equal(result.filter((r) => r.status === "ready").length, 4);
  assert.equal(result.filter((r) => r.status === "blocked").length, 3);
  assert.equal(verify(result, shopItems(samples.fresh())).filter((r) => r.status === "matched").length, 3);
  const p = parseInventoryCsv("quotes.csv", `\uFEFF${header}\nquote,"Blue, dark",,,=2+2,"NY, Retail",0,1,"A\nB",,`);
  const quotes = preflight(shopItems(p));
  assert.equal(table(importCsv(quotes))[0]["Option1 Value"], "Blue, dark");
  assert.equal(table(importCsv(quotes))[0].Location, "NY, Retail");
  assert.equal(table(auditCsv(quotes))[0].SKU, "'=2+2");
  assert.equal(preflight(items("a,=2+2,,,003,Tulsa,4,8,,,"))[0].status, "blocked");
  assert.equal(quantity("2,000"), undefined);
  assert.equal(quantity("1e3"), undefined);
  assert.equal(quantity("2147483648"), undefined);
  assert.equal(quantity("+0"), 0);
});

test("includes displayed Excel SKU padding but rejects rounded, fractional on-hand values", async () => {
  const ws = XLSX.utils.aoa_to_sheet([["SKU", "Warehouse", "On hand", "Bin"], [1, "Austin", 2.4, "A"]]);
  ws.A2.z = "000";
  ws.C2.z = "0";
  const w = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(w, ws, "Stock");
  const [g] = await readInventoryFile(new File([XLSX.write(w, { bookType: "xlsx", type: "array" })], "local.xlsx"), false);
  assert.equal(g.rows[0].cells[0], "001");
  assert.equal(g.rows[0].cells[2], "2");
  assert.equal(g.rows[0].rawNumbers?.[2], "2.4");
  const result = preflight(items("bolt,Black,,,001,Austin,7,,,,"), { grid: g, map: autoWarehouse(g), locations: new Map() });
  assert.deepEqual(result.map((r) => r.status), ["blocked"]);
  assert.equal(result[0].reason, 'Row 2 has "2.4" — enter a whole number.');
});

test("ambiguous headers require explicit warehouse mapping and do not guess Available", () => {
  const g = parseInventoryCsv("w.csv", "SKU,Item SKU,Site,Available\n003,004,Austin,3");
  const map = autoWarehouse(g);
  assert.equal(map.sku, -1);
  assert.equal(map.qty, -1);
  assert.match(warehouseMapIssue(map), /Map an SKU/);
  assert.match(warehouseMapIssue({ sku: 0, location: 2, qty: 0, bin: -1 }), /different column/);
});
