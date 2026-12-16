import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright-core";
import * as XLSX from "xlsx";
const base = process.env.TEST_URL || "http://127.0.0.1:4192";
const url = base.startsWith("file:")
  ? base
  : base + "/tools/quickbooks-bank-reconciliation-checker/";
const folder = await mkdtemp(join(tmpdir(), "dutifly-cards-"));
console.log(folder);
const paths = [
  "Business_Card_Activity_Nov2026.csv",
  "QBO_Business_Card_Register_Nov2026.xlsx",
].map((name) => "tests/fixtures/larkspur/" + name);
const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage({
  offline: base.startsWith("file:"),
  viewport: { width: 1280, height: 850 },
});
page.setDefaultTimeout(5000);
const errors = [],
  requests = [];
page.on("pageerror", (err) => errors.push(err.message));
page.on("request", (r) => {
  if (r.url().startsWith("http")) requests.push(r.url());
});
const shot = (name) =>
  page.screenshot({ path: join(folder, name + ".png"), fullPage: false });
const visible = (t) => page.getByText(t).first().waitFor();
const click = (t) => page.getByRole("button", { name: t }).first().click();
const layout = async () =>
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  );
try {
  await page.goto(url, { waitUntil: "networkidle" });
  await shot("start");
  requests.length = 0;
  await page.getByLabel("Both exports").setInputFiles([...paths].reverse());
  await visible("Do these cards share one company statement?");
  assert.equal(await page.locator(".qb-results").count(), 0);
  assert.equal(await page.getByText("24 rows", { exact: true }).count(), 2);
  assert.doesNotMatch(
    await page.locator("body").innerText(),
    /6,850.32|2,909.60|Net difference|73 groups/,
  );
  await shot("gate");
  await page.getByLabel("Statement scope").selectOption("-31010");
  await visible(/24 statement rows will be excluded/);
  assert.equal(await page.locator(".qb-results").count(), 0);
  await page.getByLabel("Statement scope").selectOption("");
  await click(/Combine 2 cards/);
  await visible(/663.86/);
  await visible("6 groups to review");
  await visible(/48 bank .* · 49 QuickBooks .* · 4 matched/);
  await shot("results");
  assert.equal(await page.locator(".qb-shortlist, .qb-focus").count(), 0);
  assert.equal(await page.locator("article.qb-row").count(), 6);
  assert.match(await page.locator("article.duplicate").innerText(), /842.75/);
  assert.match(await page.locator("article.bank").innerText(), /218.64/);
  assert.match(await page.locator("article.amount").innerText(), /9.00 apart/);
  assert.doesNotMatch(
    await page.locator("article.duplicate").innerText(),
    /0 bank|same reference/i,
  );
  await page.locator("article.amount input").fill("Check receipt");
  await click("Copy to Excel");
  await visible(/Copied. Paste Review/);
  const probe = await page.evaluateHandle(() => {
    const t = document.createElement("textarea");
    document.body.append(t);
    t.focus();
    return t;
  });
  await page.keyboard.press(
    process.platform === "darwin" ? "Meta+v" : "Control+v",
  );
  const clipboard = await probe.evaluate((t) => t.value);
  assert.match(clipboard, /Check receipt/);
  assert.match(clipboard, /New Seasons Market/);
  assert.match(clipboard, /145.28/);
  await probe.evaluate((t) => t.remove());
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    click("Download review Excel"),
  ]);
  const bytes = await readFile(await file.path());
  const wb = XLSX.read(bytes);
  const review = XLSX.utils.sheet_to_json(wb.Sheets.Review);
  assert.equal(review.length, 6);
  const amount = review.find((r) => r.Finding === "Amount mismatch");
  assert.equal(amount.Notes, "Check receipt");
  assert.equal(amount["Amount mismatch (absolute)"], 9);
  assert.equal(amount["Bank net"], -154.28);
  assert.equal(amount["QuickBooks net"], -145.28);
  assert.equal(
    review.find((r) => r.Finding === "Bank only")["Bank net"],
    -218.64,
  );
  const evidence = ["Evidence", "Matched"].flatMap((t) =>
    XLSX.utils.sheet_to_json(wb.Sheets[t]),
  );
  assert.equal(evidence.length, 97);
  assert.equal(new Set(evidence.map((r) => r.Source + "-" + r.Row)).size, 97);
  await writeFile(join(folder, "card-review.xlsx"), bytes);
  assert.deepEqual(requests, []);
  page.once("dialog", (d) => d.accept());
  await click("Start over");
  await page
    .getByLabel("Bank statement file", { exact: true })
    .setInputFiles(paths[0]);
  await visible(/Add the other export/);
  assert.equal(await page.getByLabel("Compare account").count(), 0);
  await page
    .getByLabel("QuickBooks register file", { exact: true })
    .setInputFiles(paths[1]);
  await click(/Combine 2 cards/);
  await visible(/663.86/);
  await click("Start over");
  await page.getByLabel("Both exports").setInputFiles(paths[1]);
  await visible(/Add the other export/);
  await page
    .getByLabel("Bank statement file", { exact: true })
    .setInputFiles(paths[0]);
  await click(/Combine 2 cards/);
  await visible(/663.86/);
  await page.setViewportSize({ width: 390, height: 844 });
  await layout();
  await page.goto(url + "?embed=1&example=cards&utm_source=article", {
    waitUntil: "networkidle",
  });
  await visible("4 groups to review · $663.86 net difference");
  await visible(/8 bank .* · 9 QuickBooks/);
  assert.ok(requests.every((request) => request.startsWith(base + "/")));
  requests.length = 0;
  await layout();
  await shot("article");
  assert.equal(await page.locator("article").count(), 0);
  await click("Show transaction details");
  await click(/^Amount mismatch/);
  await layout();
  await visible(/Same merchant and direction/);
  const item = await page.locator("article.amount").innerText();
  assert.match(item, /154.28/);
  assert.match(item, /145.28/);
  assert.match(item, /9.00 apart/);
  await click("Use my files");
  await layout();
  await page.getByLabel("Both exports").setInputFiles(paths);
  await visible(/one company statement/);
  await layout();
  await shot("phone");
  await click(/Combine 2 cards/);
  await layout();
  await visible(/663.86/);
  assert.deepEqual(requests, []);
  assert.deepEqual(errors, []);
  console.log(
    "PASS",
    base,
    "48 + 49 rows · one confirmation · 6 review · clipboard pasted and workbook read back",
  );
} catch (error) {
  await shot("failure");
  throw error;
} finally {
  await browser.close();
}
