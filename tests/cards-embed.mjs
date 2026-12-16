import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import * as XLSX from "xlsx";
import { createServer } from "node:http";
const host = "127.0.0.1";
const base = process.env.TEST_URL || "http://127.0.0.1:4173";
const html = (
  await readFile("public/previews/company-card.html", "utf8")
).replaceAll('src="/', 'src="' + base + "/");
const server = createServer((req, res) => {
  res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
  res.end(html);
});
const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
page.setDefaultTimeout(6000);
page.on("console", (m) => console.log(m.text()));
page.on("requestfailed", (r) => console.log(r.url(), r.failure()));
try {
  await new Promise((resolve) => server.listen(0, host, resolve));
  const parent = "http://" + host + ":" + server.address().port + "/article";
  const external = [];
  const allowed = [new URL(parent).origin, new URL(base).origin];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.protocol.startsWith("http") && !allowed.includes(url.origin))
      external.push(url.href);
  });
  await page.goto(parent, { waitUntil: "networkidle" });
  const frame = page.frameLocator("#bank-check");
  const click = (name) => frame.getByRole("button", { name }).first().click();
  const visible = (t) => frame.getByText(t).first().waitFor();
  const height = () => page.locator("iframe").evaluate((el) => el.clientHeight);
  await visible("4 groups to review · $663.86 net difference");
  const start = await height();
  assert.ok(start < 900);
  assert.equal(
    await frame.locator("body").evaluate((el) => el.scrollWidth > innerWidth),
    false,
  );
  await click("Show transaction details");
  await click(/^Possible duplicate/);
  await visible(/1 bank vs 2 QuickBooks/);
  await page.waitForFunction(
    (h) => document.querySelector("iframe").clientHeight > h + 100,
    start,
  );
  await frame.locator("article.duplicate input").fill("Verify invoice");
  await click("Use my files");
  await click("Keep reviewing");
  assert.equal(
    await frame.locator("article.duplicate input").inputValue(),
    "Verify invoice",
  );
  await click("Use my files");
  await click("Discard notes and continue");
  await frame
    .getByLabel("Both exports")
    .setInputFiles([
      "tests/fixtures/larkspur/Business_Card_Activity_Nov2026.csv",
      "tests/fixtures/larkspur/QBO_Business_Card_Register_Nov2026.xlsx",
    ]);
  await click(/Combine 2 cards/);
  await visible("6 groups to review");
  await click("Copy to Excel");
  await visible(/Copied. Paste Review/);
  const [dl] = await Promise.all([
    page.waitForEvent("download"),
    click("Download review Excel"),
  ]);
  const wb = XLSX.read(await readFile(await dl.path()));
  assert.equal(XLSX.utils.sheet_to_json(wb.Sheets.Review).length, 6);
  await page.goto(base + "/previews/company-card.html", {
    waitUntil: "networkidle",
  });
  await visible("4 groups to review · $663.86 net difference");
  assert.deepEqual(external, []);
  assert.notEqual(await height(), 800);
  console.log(
    "PASS: article iframe · 375px ·",
    start,
    "px initial height · resize, upload, copy, Excel read back",
  );
} finally {
  server.close();
  await browser.close();
}
