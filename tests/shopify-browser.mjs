import assert from "node:assert/strict";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium } from "playwright-core";
import Papa from "papaparse";
import * as XLSX from "xlsx";

const base = (process.env.TEST_URL || "http://127.0.0.1:4173").replace(/\/$/, "");
const route = "/tools/shopify-inventory-csv-checker/";
const folder = await mkdtemp(path.join(tmpdir(), "dutifly-shopify-"));
const browser = await chromium.launch({ channel: "chrome", ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}) });
const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
const page = await context.newPage();
page.setDefaultTimeout(8000);
const requests = [], errors = [];
const remote = (r) => !r.url().startsWith(`${base}/`) || r.method() !== "GET" || r.postData() !== null;
context.on("request", (r) => { if (/^https?:/.test(r.url())) requests.push(r); });
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
const snapshot = (label) => page.screenshot({ path: path.join(folder, `${label}.png`), fullPage: true });
async function dl(label, expectedName) {
  const [d] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: label, exact: true }).click()]);
  assert.equal(d.suggestedFilename(), expectedName);
  return Papa.parse((await readFile(await d.path())).toString("utf8"), { header: true }).data;
}
const sheet = (name, contents) => ({ name, mimeType: "text/csv", buffer: Buffer.from(contents) });
const hdr = "Handle,Option1 Value,SKU,Location,On hand (current),On hand (new),Bin name,Available (not editable)";
const shop = `${hdr}\ntrail-bottle,Default Title,001,Los Angeles,7,,A1,10\ntrail-bottle,Default Title,001,Denver,3,,B1,3\nday-bag,Default Title,002,Los Angeles,11,11,,11`;
const summaryHeading = page.locator(".report-head h2").first();
async function checkSummary(blocked, ready, unchanged) {
  await summaryHeading.getByText(`${blocked.toLocaleString("en-US")} blocked · ${ready.toLocaleString("en-US")} ready to update · ${unchanged.toLocaleString("en-US")} unchanged`, { exact: true }).waitFor();
}
try {
  await page.goto(base, { waitUntil: "networkidle" });
  await page.getByRole("link", { name: /Shopify Inventory CSV Checker/ }).click();
  await page.waitForLoadState("networkidle");
  assert.equal(page.url(), base + route);
  await page.getByRole("heading", { name: "Shopify Inventory CSV Checker" }).waitFor();
  assert.match(await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute("content"), /connect-src 'none'/);
  await page.getByLabel("Theme").waitFor();
  assert.equal(await page.locator("aside.cta").count(), 0, "CTA should not render before files are loaded");
  await snapshot("start");
  requests.length = 0;
  const time = performance.now();
  await page.getByRole("button", { name: "Try sample data" }).click();
  await checkSummary(3, 4, 5);
  const sampleMillis = performance.now() - time;
  assert.ok(sampleMillis < 3000, `Sample took ${sampleMillis} ms`);
  await page.getByText(/belongs to more than one Shopify variant/).waitFor();
  await snapshot("sample");
  const update = await dl("Download Shopify update CSV", "shopify-inventory-update.csv");
  assert.equal(update.length, 4);
  assert.equal(update.find((r) => r.Handle === "canvas-tote")["On hand (new)"], "0");
  assert.equal(update.find((r) => r.Handle === "trail-bottle" && r.Location === "Brooklyn")["On hand (current)"], "9");
  assert.ok(update.every((r) => !("Bin name" in r)));
  assert.ok((await dl("Download check report", "shopify-inventory-check-report.csv")).some((r) => r.Status === "blocked"));
  await page.getByRole("button", { name: "Try post-import sample" }).click();
  await page.getByRole("heading", { name: "3 matched · 1 to review" }).waitFor();
  await page.getByText(/Still at the original quantity/).waitFor();
  await page.getByRole("button", { name: "Original update CSV (4 rows)", exact: true }).waitFor();
  const retry = await dl("Download retry CSV (1 row)", "shopify-inventory-retry.csv");
  assert.equal(retry.length, 1);
  assert.equal(retry[0].Handle, "canvas-tote");
  assert.equal(retry[0]["On hand (current)"], "5");
  assert.equal(retry[0]["On hand (new)"], "0");
  await snapshot("verification");
  const after = await dl("Download verification report", "shopify-inventory-verification.csv");
  assert.equal(after.find((r) => r.Result === "different").Observed, "5");
  assert.equal(requests.length, 0, `Sample, results and downloads caused HTTP traffic: ${requests.map((r) => r.url())}`);

  await page.getByRole("button", { name: "Start over" }).click();
  await page.getByLabel("Shopify inventory CSV file", { exact: true }).setInputFiles(sheet("available-only.csv", "Handle,Available\nx,1"));
  await page.getByRole("alert").getByText(/All states/).waitFor();
  // Exercise native drag data rather than only using the hidden picker.
  const payload = await page.evaluateHandle((text) => {
    const d = new DataTransfer(); d.items.add(new File([text], "shop.csv", { type: "text/csv" })); return d;
  }, shop);
  await page.locator(".slot").first().dispatchEvent("drop", { dataTransfer: payload });
  await checkSummary(0, 0, 3);
  await page.getByLabel(/New on-hand for 001 at Los Angeles/).fill("0");
  await checkSummary(0, 1, 2);
  const single = await dl("Download Shopify update CSV", "shopify-inventory-update.csv");
  assert.equal(single[0]["On hand (new)"], "0");
  assert.equal(single[0]["On hand (current)"], "7");
  await page.getByRole("button", { name: "Add fresh export" }).click();
  await page.getByLabel("Fresh Shopify export file", { exact: true }).setInputFiles(sheet("fresh.csv", shop.replace("Los Angeles,7,", "Los Angeles,0,")));
  await page.getByRole("heading", { name: "1 matched · 0 to review" }).waitFor();
  await page.getByRole("button", { name: "Change files" }).click();
  await page.getByRole("button", { name: "Remove Fresh Shopify export file" }).click();
  await page.getByRole("button", { name: "Start over" }).click();
  await page.getByLabel("Shopify inventory CSV file", { exact: true }).setInputFiles(sheet("shop.csv", shop.replace(",11,11,", ",11,,")));

  const counts = XLSX.utils.aoa_to_sheet([["Item Number", "Warehouse", "Units", "Bin"], [1, "LA-DC", 6, "01"], [1, "LA-DC", 4, "02"]]);
  counts.A2.z = counts.A3.z = "000";
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([["Notes", "Value"], ["Draft", "Not stock counts"]]), "Notes");
  XLSX.utils.book_append_sheet(book, counts, "Counts");
  await page.getByRole("button", { name: "Add counts" }).click();
  await page.getByLabel("Warehouse count sheet file", { exact: true }).setInputFiles({ name: "warehouse.xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buffer: XLSX.write(book, { type: "buffer", bookType: "xlsx" }) });
  await page.getByRole("combobox", { name: "Warehouse on-hand quantity", exact: true }).selectOption({ label: "Units" });
  await checkSummary(2, 0, 3);
  await page.getByRole("combobox", { name: "LA-DC", exact: true }).selectOption("Los Angeles");
  await checkSummary(0, 1, 2);
  const corrected = await dl("Download Shopify update CSV", "shopify-inventory-update.csv");
  assert.equal(corrected[0].Location, "Los Angeles");
  assert.equal(corrected[0]["On hand (new)"], "10");

  // Replacing the baseline CSV keeps valid warehouse location mappings intact.
  await page.getByRole("button", { name: "Change files" }).click();
  await page.getByLabel("Shopify inventory CSV file", { exact: true }).setInputFiles(sheet("shop-v2.csv", shop.replace("Los Angeles,7,", "Los Angeles,8,").replace(",11,11,", ",11,,")));
  await checkSummary(0, 1, 2);
  assert.ok(requests.every((r) => !remote(r)), `Network upload or remote requests: ${requests.filter(remote).map((r) => r.url())}`);
  assert.ok(requests.every((r) => new URL(r.url()).pathname.startsWith("/assets/")), "Only same-origin static assets may load after boot");

  await page.getByRole("button", { name: "Start over" }).click();
  const large = `${hdr}\n${Array.from({ length: 5000 }, (_, i) => `variant-${i},Default Title,SKU-${i},Los Angeles,9,10,,9`).join("\n")}`;
  const largeTime = performance.now();
  await page.getByLabel("Shopify inventory CSV file", { exact: true }).setInputFiles(sheet("5000.csv", large));
  await checkSummary(0, 5000, 0);
  const largeMillis = performance.now() - largeTime;
  assert.ok(largeMillis < 3000, `5,000 rows took ${largeMillis} ms`);
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await page.getByText("Page 2 of 100").waitFor();
  assert.equal(await page.locator("tbody tr").count(), 50);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(base + route + "?embed=1&utm_source=docs&utm_medium=article", { waitUntil: "networkidle" });
  assert.equal(await page.locator(".sitehead").isVisible(), false);
  await page.getByRole("button", { name: "Try sample data" }).click();
  await checkSummary(3, 4, 5);
  const dims = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
  assert.equal(dims[0], dims[1], "no horizontal overflow on a 390px embedded page");
  const cta = new URL(await page.getByRole("link", { name: "Explore Dutifly" }).getAttribute("href"));
  assert.equal(cta.searchParams.get("utm_source"), "docs");
  assert.equal(cta.searchParams.get("utm_medium"), "article");
  assert.equal(cta.searchParams.get("utm_campaign"), "micro_tool");
  assert.equal(cta.searchParams.get("utm_content"), "shopify-inventory-csv-checker");
  await snapshot("mobile-embed");
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ origin: base, screenshots: folder, sampleMs: Math.round(sampleMillis), rows5000Ms: Math.round(largeMillis) }));
} finally { await browser.close(); }
