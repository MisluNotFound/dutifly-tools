import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import * as XLSX from "xlsx";
const base = (process.env.TEST_URL || "http://127.0.0.1:4173").replace(
  /\/$/,
  "",
);
const folder = await mkdtemp(path.join(tmpdir(), "dutifly-bank-"));
const route = "/tools/quickbooks-bank-reconciliation-checker/";
console.log(folder);
const browser = await chromium.launch({
  channel: "chrome",
  ...(process.env.CHROME_PATH
    ? { executablePath: process.env.CHROME_PATH }
    : {}),
});
const context = await browser.newContext({
  viewport: { width: 1380, height: 960 },
  acceptDownloads: true,
});
const page = await context.newPage();
page.setDefaultTimeout(6000);
const errors = [],
  traffic = [],
  external = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => {
  if (m.type() === "error") errors.push(m.text());
});
context.on("request", (r) => {
  if (/^https?:/.test(r.url())) traffic.push(r.url());
  if (
    /^https?:/.test(r.url()) &&
    new URL(r.url()).origin !== new URL(base).origin
  )
    external.push(r.url());
});
const click = (name) => page.getByRole("button", { name }).first().click();
const visible = (t) => page.getByText(t).first().waitFor();
const shot = (name) =>
  page.screenshot({ path: path.join(folder, name + ".png"), fullPage: true });
const file = (name, buffer) => ({
  name,
  buffer: Buffer.from(buffer),
  mimeType: name.endsWith(".csv")
    ? "text/csv"
    : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
});
async function download(label) {
  const [dl] = await Promise.all([page.waitForEvent("download"), click(label)]);
  const payload = await readFile(await dl.path());
  return file(dl.suggestedFilename(), payload);
}
const bank = page.getByLabel("Bank statement file", { exact: true }),
  books = page.getByLabel("QuickBooks register file", { exact: true });
const width = async () =>
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
try {
  await page.goto(base, { waitUntil: "networkidle" });
  await page
    .getByRole("link", { name: /QuickBooks Bank Reconciliation/ })
    .click();
  await page.waitForLoadState("networkidle");
  assert.equal(page.url(), base + route);
  assert.match(
    await page
      .locator('meta[http-equiv="Content-Security-Policy"]')
      .getAttribute("content"),
    /connect-src 'none'/,
  );
  await shot("start");
  await visible("04 / BOOKKEEPING");
  await visible("01 / ADD YOUR FILES");
  await visible("Processed in your browser · 0 bytes uploaded");
  assert.equal(await page.locator(".slot .doc-icon svg").count(), 2);
  assert.equal(
    await page
      .locator(".slot-action")
      .filter({ hasText: "Choose or drop file" })
      .count(),
    2,
  );
  assert.equal(
    await page.locator(".guide details[open], .templates[open]").count(),
    0,
  );
  for (const theme of ["dark", "light", "auto"]) {
    await page.locator("#theme").selectOption(theme);
    assert.equal(await page.locator("html").getAttribute("data-theme"), theme);
  }
  traffic.length = 0;
  const start = performance.now();
  await click("Try sample data");
  await visible("2 groups to review");
  const time = performance.now() - start;
  assert.ok(time < 3000);
  await shot("results");
  await visible("2 groups to review · $0.00 net difference");
  assert.equal(
    await page
      .locator(".qb-results .primary")
      .innerText()
      .then((text) => text.trim()),
    "Download review Excel",
  );
  assert.equal(
    await page.locator(".qb-shortlist,.qb-focus,.qb-results textarea").count(),
    0,
  );
  assert.equal(
    await page.getByRole("button", { name: /^Reviewed/ }).count(),
    0,
  );
  assert.ok(await page.locator("#qb-details").isHidden());
  await click(/^Details/);
  await visible("Possible extras $120.00");
  await visible("Missing $120.00");
  await click(/^Details/);
  await page
    .locator("article.duplicate")
    .getByText("Row 6", { exact: false })
    .click();
  await visible("Print run");
  await page.getByPlaceholder("Add note…").first().fill("Check the receipt");
  await click("Mark reviewed");
  await visible("1 group to review");
  await click(/^Reviewed/);
  await visible("Reopen");
  const wb = XLSX.read((await download("Download review Excel")).buffer);
  assert.equal(wb.Sheets.Review.C2.v, "Yes");
  assert.equal(wb.Sheets.Review.D2.v, "Check the receipt");
  assert.equal(wb.Sheets.Evidence.A5.v, 2);
  page.once("dialog", (d) => d.accept());
  await click("Use my files");
  await page.getByText("Download sample files").click();
  const a = await download("Bank CSV"),
    b = await download("QuickBooks Excel");
  await bank.setInputFiles(a);
  await books.setInputFiles(b);
  await visible("2 groups to review");
  await page.getByLabel("Search results").fill("402");
  assert.equal(await page.locator("article.qb-row").count(), 1);
  await click("Start over");
  await bank.setInputFiles(file("summary.pdf", "test"));
  await page.getByRole("alert").waitFor();
  const drag = await page.evaluateHandle(() => {
    const d = new DataTransfer();
    d.items.add(
      new File(
        [
          "Account,Post Date,Description,Amount\nVISA,11/30/26,Bookshop,12.50\nVISA,11/30/26,Hotel,80\nCard B,11/30/26,Other,70",
        ],
        "card.csv",
        { type: "text/csv" },
      ),
    );
    return d;
  });
  await page
    .locator(".qb-slot")
    .first()
    .dispatchEvent("drop", { dataTransfer: drag });
  await books.setInputFiles(
    file(
      "register.csv",
      "Title\nDate,Payee,Payment,Deposit\n12/1/26,Bookshop,12.5,\n12/1/26,Hotel,80,",
    ),
  );
  await page.getByLabel("Compare account").selectOption("VISA");
  await visible(/opposite signs/);
  assert.equal(await page.locator(".qb-results").count(), 0);
  await click(/Check direction/);
  await page.getByLabel("Amount direction").first().selectOption("1");
  await click("View results");
  await visible("All transactions paired");
  await click("See matched pairs");
  assert.equal(await page.locator("article.matched").count(), 2);
  await click("Rules");
  await page.getByLabel("Posting window").selectOption("0");
  await click("View results");
  await visible("4 groups to review");
  await click("Start over");
  await bank.setInputFiles(
    file(
      "unusual.csv",
      "When,Who,Value\n12/01/2026,Rose,-400\n12/32/2026,Tom,40",
    ),
  );
  await books.setInputFiles(
    file("book.csv", "Date,Payee,Amount\n12/01/2026,Rose,-400"),
  );
  await page.getByLabel("Payee / description").first().selectOption("1");
  await page.getByLabel("Posting date").first().selectOption("0");
  await visible(/unreadable rows excluded/);
  const invalid = XLSX.read((await download("Download review Excel")).buffer);
  assert.equal(invalid.Sheets["Input issues"].B2.v, 3);
  await click("Start over");
  const scenario = "scenarios/quickbooks-bank-2026-11/";
  await bank.setInputFiles(scenario + "bank-november.csv");
  await books.setInputFiles(scenario + "quickbooks-november.xlsx");
  await page.getByRole("checkbox", { name: /same account/ }).click();
  await visible("17 groups to review");
  await visible(/233 matched/);
  const month = await download("Download review Excel");
  const report = XLSX.read(month.buffer);
  assert.equal(report.Sheets.Evidence.K2.v, "ACH-61021");
  assert.equal(report.Sheets.Evidence.K5.v, "ACH-61193");
  assert.equal(report.Sheets.Evidence.K8.v, "ACH-61108");
  assert.equal(report.Sheets.Evidence.K22.v, "ACH-61122");
  await writeFile(path.join(folder, "review-november.xlsx"), month.buffer);
  assert.equal(report.Sheets.Review.A18.v, 17);
  assert.equal(report.Sheets.Matched.A467.v, 250);
  await click(/^Matched/);
  await click("Next");
  await visible("Page 2 / 8");
  assert.deepEqual(traffic, []);
  await click("Start over");
  const cedar = "tests/fixtures/cedar-vale-november.xlsx";
  await page.getByLabel("One workbook with both sheets").setInputFiles(cedar);
  await visible("7 groups to review");
  await visible("2 worksheets loaded");
  await visible(/33 matched/);
  await visible("Likely matches 29");
  assert.equal(await page.locator("article.batch").count(), 1);
  assert.equal(await page.locator("article.timing").count(), 3);
  await shot("monthly");
  const original = await download("Download review Excel");
  await writeFile(path.join(folder, "cedar-review.xlsx"), original.buffer);
  const delayed = page.locator("article.timing").filter({ hasText: "1043" });
  await delayed.getByRole("textbox").fill("Cleared four days later");
  const item = page.locator("article.timing").filter({ hasText: "1044" });
  await item.getByRole("textbox").fill("Follow up next month");
  await item.getByText("Mark reviewed").click();
  await visible("6 groups to review");
  await click("Rules");
  assert.deepEqual(
    await page
      .getByRole("combobox", { name: "Worksheet" })
      .evaluateAll((xs) => xs.map((x) => x.value)),
    ["银行流水", "QBO明细"],
  );
  await page.getByLabel("Posting window").selectOption("5");
  await click("View results");
  await visible("5 groups to review");
  await click(/^Reviewed/);
  assert.equal(
    await item.getByRole("textbox").inputValue(),
    "Follow up next month",
  );
  await click(/^Likely matches/);
  await click("Confirm 29 on this page");
  await visible("Confirmed 29 pairs.");
  await click("Undo batch");
  await click("Confirm 29 on this page");
  await click("Copy to Excel");
  await visible(/Copied. Paste/);
  await click("Copy another tab");
  const data = page.getByLabel("Excel-ready rows");
  assert.ok(
    (await data.boundingBox()).width >
      (await page.locator(".qb-results").boundingBox()).width * 0.95,
  );
  assert.match(await data.inputValue(), /Follow up next month/);
  await page.getByLabel("Workbook tab").selectOption("Prior review");
  assert.match(await data.inputValue(), /Cleared four days later/);
  await click("Copy rows with headers");
  await visible(/Copied. Paste/);
  const saved = XLSX.read((await download("Download review Excel")).buffer);
  const all = [
    ...XLSX.utils.sheet_to_json(saved.Sheets.Review),
    ...XLSX.utils.sheet_to_json(saved.Sheets["Likely matches"]),
  ];
  assert.equal(saved.Sheets["Prior review"].C2.v, "Cleared four days later");
  assert.equal(all.filter((r) => r.Reviewed === "Yes").length, 30);
  assert.equal(
    all.find((r) => r.Notes === "Follow up next month").Reviewed,
    "Yes",
  );
  assert.equal(
    all.find((r) => r.Finding === "Net payout")["QuickBooks net"],
    1887.9,
  );
  page.once("dialog", (d) => d.accept());
  await click("Start over");
  await bank.setInputFiles(cedar);
  await visible("7 groups to review");
  await click("Change files");
  await page
    .getByText(/Map columns/)
    .first()
    .click();
  await page.getByLabel("Reference / number").first().selectOption("-1");
  await click("View results");
  await page.locator("article.duplicate").waitFor();
  assert.deepEqual(traffic, []);
  await page.setViewportSize({ width: 375, height: 810 });
  await page.goto(base + route + "?embed=1&utm_source=site", {
    waitUntil: "networkidle",
  });
  await width();
  assert.ok(await page.locator("header").isHidden());
  traffic.length = 0;
  assert.equal(await page.locator("html").getAttribute("data-theme"), "light");
  for (const selector of [".hero .eyebrow", "h1", ".hero p"])
    assert.ok(await page.locator(selector).isVisible());
  for (const selector of [".guide", "footer"])
    assert.ok(await page.locator(selector).isHidden());
  await click("Try sample data");
  await visible("2 groups to review");
  await width();
  await shot("mobile");
  await page.evaluate(() => {
    document.execCommand = () => false;
    Object.defineProperty(navigator, "clipboard", { value: undefined });
  });
  await click("Copy to Excel");
  await visible(/Text selected/);
  assert.ok(
    await data.evaluate(
      (area) =>
        area.selectionStart === 0 &&
        area.selectionEnd === area.value.length &&
        area.value.includes("Possible duplicate"),
    ),
  );
  await width();
  await click("Close");
  assert.equal(await data.count(), 0);
  assert.match(
    await page.locator(".cta a").getAttribute("href"),
    /utm_source=site/,
  );
  assert.deepEqual(traffic, []);
  assert.deepEqual(external, []);
  assert.deepEqual(errors, []);
  console.log(
    "Passed",
    base,
    "sample ms",
    time.toFixed(0),
    "check/download HTTP requests",
    traffic.length,
  );
} catch (e) {
  await shot("failure");
  console.log(errors);
  throw e;
} finally {
  await browser.close();
}
