import { chromium } from "playwright-core";
import { pathToFileURL } from "node:url";
import { readFile } from "node:fs/promises";
import * as XLSX from "xlsx";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage({ offline: true });
  const errors = [],
    traffic = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("request", (r) => {
    if (/^https?:/.test(r.url())) traffic.push(r.url());
  });
  page.setDefaultTimeout(4500);
  await page.goto(
    pathToFileURL("dist-offline/quickbooks-bank-reconciliation-checker.html")
      .href,
  );
  assert.deepEqual(errors, []);
  await page
    .getByLabel("One workbook with both sheets")
    .setInputFiles("tests/fixtures/cedar-vale-november.xlsx");
  await page.getByRole("heading", { name: /7 groups to review/ }).waitFor();
  const [d] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download review Excel" }).click(),
  ]);
  const book = XLSX.read(await readFile(await d.path()));
  assert.equal(XLSX.utils.sheet_to_json(book.Sheets.Review).length, 7);
  assert.equal(
    XLSX.utils.sheet_to_json(book.Sheets["Likely matches"]).length,
    29,
  );
  assert.deepEqual(errors, []);
  assert.deepEqual(traffic, []);
  console.log(
    "Offline Chrome: 7 review groups, 29 likely pairs, downloaded workbook read back, 0 HTTP requests",
  );
} finally {
  await browser.close();
}
