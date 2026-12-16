import assert from "node:assert/strict";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium } from "playwright-core";
import * as XLSX from "xlsx";
import Papa from "papaparse";

const base = process.env.TEST_URL || "http://127.0.0.1:4173";
const route = "/tools/fba-inbound-discrepancy-checker";
const browser = await chromium.launch({
  channel: "chrome",
  ...(process.env.CHROME_PATH
    ? { executablePath: process.env.CHROME_PATH }
    : {}),
});
const context = await browser.newContext({
  viewport: { width: 1280, height: 900 },
});
const page = await context.newPage();
page.setDefaultTimeout(7000);
const output = await mkdtemp(path.join(tmpdir(), "dutifly-fba-"));
const errors = [],
  requests = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => {
  if (m.type() === "error") errors.push(m.text());
});
page.on("request", (req) => {
  if (/^https?:/.test(req.url())) requests.push(req.url());
});
await context.addInitScript(() => {
  // Observe the real HTTP clipboard fallback without replacing its return value.
  const exec = document.execCommand.bind(document);
  document.execCommand = (...args) => {
    if (args[0] === "copy") window.fbaCopied = document.activeElement?.value;
    return exec(...args);
  };
});
const dl = async (label) => {
  await page.getByRole("button", { name: "Export ▾" }).click();
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name: label }).click();
  return readFile(await (await pending).path());
};
const load = (label, name, text) =>
  page
    .getByLabel(`${label} upload`, { exact: true })
    .setInputFiles({ name, mimeType: "text/plain", buffer: Buffer.from(text) });
const tsv =
  'Shipment ID\tFBA111AAA11\nShip To\tONT8\nStatus\tCLOSED\nMerchant SKU\tFNSKU\tTitle\tShipped\n00391\tX001ABC001\t24" Heavy Strap, Black\t10\n';
const realDate = new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10);
const ledger = `Date,Reference ID,MSKU,FNSKU,Event Type,Quantity,FC,Disposition\n${realDate},FBA111AAA11,00391,X001ABC001,Receipts,10,ONT8,SELLABLE\n${realDate},FBA111AAA11,00391,X001ABC001,Receipts,-3,SMF3,SELLABLE`;
try {
  await page.goto(base, { waitUntil: "networkidle" });
  await page
    .getByRole("link", { name: /FBA Inbound Discrepancy Checker/ })
    .click();
  await page.waitForLoadState("networkidle");
  assert.match(page.url(), /\/tools\/fba-inbound-discrepancy-checker\/$/);
  assert.ok(requests.every((s) => new URL(s).origin === base));
  assert.match(
    await page
      .locator('meta[http-equiv="Content-Security-Policy"]')
      .getAttribute("content"),
    /connect-src 'none'/,
  );
  requests.length = 0;
  assert.equal(
    (await page.locator(".hero .eyebrow").innerText()).trim(),
    "02 / AMAZON FBA",
  );
  assert.equal(
    await page.locator("h1").innerText(),
    "FBA Inbound Discrepancy Checker",
  );
  assert.ok(
    await page
      .locator("h1")
      .evaluate(
        (heading) =>
          heading.offsetHeight <
          parseFloat(getComputedStyle(heading).lineHeight) * 1.1,
      ),
  );
  assert.equal(
    await page.locator(".privacy").innerText(),
    "Processed in your browser · 0 bytes uploaded",
  );
  assert.equal(await page.locator(".cta").count(), 0);
  assert.equal(await page.locator(".primary").count(), 1);
  assert.ok(
    await page.locator(".sample-row .primary .lucide-arrow-right").isVisible(),
  );
  for (const [index, icon] of [
    "package",
    "file-spreadsheet",
    "receipt",
  ].entries()) {
    assert.ok(
      await page
        .locator(".doc-icon")
        .nth(index)
        .locator(`.lucide-${icon}`)
        .isVisible(),
    );
  }
  assert.equal(await page.getByText("Reconcile shipments").count(), 0);
  await page.screenshot({
    path: path.join(output, "start.png"),
    fullPage: true,
  });
  await page.getByRole("button", { name: "Try sample data" }).click();
  await page
    .getByRole("heading", {
      name: "4 shipments with discrepancies · 79 missing + 6 inbound-damaged · $1,826.00 estimated",
    })
    .waitFor();
  await page.getByText("5d to internal reminder", { exact: true }).waitFor();
  assert.match(
    await page.locator(".report-head p").innerText(),
    /8 shipments audited · 85 ready for a case · 15 overage units to review/,
  );
  assert.doesNotMatch(
    await page.locator(".fba-results").innerText(),
    /25%|illustrative fee|Claim pack|Tab counts are|As of:|Check investigation eligibility/,
  );
  assert.equal(await page.locator(".primary").count(), 1);
  assert.ok(
    await page.locator(".primary .lucide-arrow-down-to-line").isVisible(),
  );
  assert.match(
    await page.locator(".cta").innerText(),
    /79 missing \+ 6 inbound-damaged units \(\$1,826.00\)/,
  );
  await page.getByText(/\$1,647\.95 after possible SKU offsets/).waitFor();
  await page.getByRole("button", { name: /^FBA1889M2Q4K.*ONT8/ }).click();
  await page.getByRole("cell", { name: "-24", exact: true }).waitFor();
  await page
    .getByText("120 shipped − 96 received (120 − 24) = 24 missing")
    .waitFor();
  assert.doesNotMatch(
    await page.locator(".fba-detail").innerText(),
    /Internal audit reminder|\bF0[1-7]\b/,
  );
  await page.screenshot({
    path: path.join(output, "sample-result.png"),
    fullPage: true,
  });
  const secure = await page.evaluate(() => !!navigator.clipboard);
  if (secure)
    await context.grantPermissions(["clipboard-read", "clipboard-write"], {
      origin: base,
    });
  await page
    .getByRole("button", { name: "Copy Case for FBA1889M2Q4K" })
    .click();
  await page.getByText("Case draft copied for FBA1889M2Q4K.").waitFor();
  const draft = await page.evaluate(
    (s) => (s ? navigator.clipboard.readText() : window.fbaCopied),
    secure,
  );
  assert.match(draft, /2026-10-16 at ONT8: \+120/);
  assert.match(draft, /2026-10-24 at SMF3: -24/);
  const csv = Papa.parse(
    (
      await dl(
        "Claim candidates only · CSV (4 shipments · 79 missing + 6 inbound-damaged)",
      )
    ).toString("utf8"),
    {
      header: true,
    },
  );
  assert.equal(csv.data.length, 4);
  assert.ok(csv.data.every((r) => r.Queue === "ready"));
  const xlsx = XLSX.read(
    await dl(
      "Claim candidates only · Excel (4 shipments · 79 missing + 6 inbound-damaged)",
    ),
  );
  assert.deepEqual(xlsx.SheetNames, [
    "Claim pack",
    "Receipt evidence",
    "Reimbursements",
  ]);
  assert.match(
    XLSX.utils.sheet_to_csv(xlsx.Sheets["Receipt evidence"]),
    /SMF3,-24/,
  );
  await page.getByRole("button", { name: /Rules/ }).click();
  await page.getByLabel("Review reminder (days)").selectOption("90");
  assert.equal(await page.getByText(/5d to internal reminder/).count(), 0);
  await page.getByLabel("Unit cost (USD)", { exact: true }).fill("20");
  await page
    .getByRole("heading", {
      name: "4 shipments with discrepancies · 79 missing + 6 inbound-damaged · $1,778.00 estimated",
    })
    .waitFor();
  await page.getByLabel("Group by").selectOption("sku");
  await page.getByRole("button", { name: /^X003B8K19A/ }).waitFor();
  await page.getByRole("button", { name: /^In receiving \/ Wait/ }).click();
  await page
    .getByText("Monitor open shipments until", { exact: false })
    .waitFor();
  await page.getByRole("button", { name: "Use my own files" }).click();
  await load("Shipped FBA Shipments", "ledger.csv", ledger);
  await load(
    "Inventory Ledger (Detailed)",
    "summary.csv",
    "MSKU,Starting Warehouse Balance,Ending Warehouse Balance,Receipts\n00391,2,6,4",
  );
  await page.getByRole("alert").filter({ hasText: "Summary View" }).waitFor();
  await load("Inventory Ledger (Detailed)", "single-shipment.txt", tsv);
  await page
    .getByText("Swapped file slots automatically.", { exact: true })
    .waitFor();
  await page
    .getByRole("heading", {
      name: "1 shipment with discrepancies · 3 missing · $45.00 estimated",
    })
    .waitFor();
  await page
    .locator(".fba-gross")
    .getByText(/Reimbursements not checked/)
    .waitFor();
  await page.getByRole("button", { name: /^FBA111AAA11/ }).click();
  await page
    .getByRole("heading", { name: '00391 · 24" Heavy Strap, Black' })
    .waitFor();
  await page.getByRole("button", { name: "Change files" }).click();
  await page
    .locator(".slot")
    .first()
    .getByText("single-shipment.txt")
    .waitFor();
  await load(
    "Reimbursements Report",
    "paid.csv",
    `Approval Date,Reimbursement ID,FBA Shipment ID,FNSKU,Reason,Quantity Reimbursed Cash,Quantity Reimbursed Inventory,Quantity Reimbursed Total,Amount Total\n${realDate},REIMB-1,FBA111AAA11,X001ABC001,Lost:Inbound,1,1,2,21`,
  );
  await page.getByText("paid.csv", { exact: true }).waitFor();
  await page.getByRole("button", { name: "View results" }).click();
  await page.getByRole("button", { name: /^FBA111AAA11/ }).click();
  await page
    .getByText("10 shipped − 7 received (10 − 3) − 2 reimbursed = 1 missing")
    .waitFor();
  await page
    .getByText("REIMB-1 · 2 units (1 cash $21.00 + 1 inventory)")
    .waitFor();
  assert.match(
    await page.locator(".cta").innerText(),
    /1 missing unit \(\$15.00\)/,
  );
  assert.equal(await page.locator(".fba-gross").count(), 0);
  await page.getByRole("button", { name: "Start over" }).click();
  await page.clock.setFixedTime(new Date("2026-12-10T12:00:00Z"));
  const fixture = async (slot, name) =>
    load(
      slot,
      name,
      await readFile(
        new URL(`./fixtures/fba-inbound-offline/${name}`, import.meta.url),
        "utf8",
      ),
    );
  await fixture("Shipped FBA Shipments", "outbound.csv");
  await fixture("Inventory Ledger (Detailed)", "ledger.csv");
  await page
    .getByRole("heading", {
      name: "1 shipment needs manual review · 48 missing · $720.00 estimated",
    })
    .waitFor();
  await page
    .getByText("Entire shipment: 500 shipped / 452 net received", {
      exact: true,
    })
    .waitFor();
  await page
    .getByText("This queue: 2 SKUs · 400 shipped / 352 net received", {
      exact: true,
    })
    .waitFor();
  await page
    .locator(".guide")
    .getByRole("link", { name: /Seller Central/ })
    .waitFor();
  assert.doesNotMatch(
    await page.locator(".fba-results").innerText(),
    /Resolve the dates|Tab counts are/,
  );
  await page.getByRole("button", { name: /^FBADEMO26CA01/ }).click();
  const rack = page
    .locator(".fba-detail section")
    .filter({ has: page.getByRole("heading", { name: /BH-DISH-RACK-BLK/ }) });
  const organizer = page
    .locator(".fba-detail section")
    .filter({ has: page.getByRole("heading", { name: /BH-BAM-ORG-NAT/ }) });
  await rack
    .getByText(/Unassigned receipt.*2026-12-02 · SBD1 · \+3 units/)
    .waitFor();
  assert.equal(await organizer.getByText(/Unassigned receipt/).count(), 0);
  await rack.getByLabel("Unit cost (USD)", { exact: true }).fill("32.50");
  await organizer.getByLabel("Unit cost (USD)", { exact: true }).fill("27.90");
  await page
    .getByRole("heading", {
      name: "1 shipment needs manual review · 48 missing · $1,468.00 estimated",
    })
    .waitFor();
  await page
    .getByText(/Carrier PRO \/ tracking PRO-DEMO-01162304/)
    .first()
    .waitFor();
  await page.getByRole("button", { name: /^Matched & reimbursed/ }).click();
  const review = Papa.parse(
    (await dl("Needs review only · CSV (1 shipment · 48 missing)")).toString(
      "utf8",
    ),
    { header: true },
  );
  assert.equal(review.data.length, 2);
  assert.ok(review.data.every((row) => row.Queue === "review"));
  await page.getByRole("button", { name: /^Needs review/ }).click();
  const full = Papa.parse(
    (await dl("Full reconciliation · CSV (1 shipment · 48 missing)")).toString(
      "utf8",
    ),
    { header: true },
  );
  assert.equal(full.data.length, 3);
  assert.ok(
    full.data.every(
      (r) =>
        r["BOL"] === "BOL-DEMO-261123-01" &&
        r["Carrier PRO / tracking"] === "PRO-DEMO-01162304" &&
        r["Reimbursement report"] === "Not supplied",
    ),
  );
  assert.equal(
    full.data.reduce((n, r) => n + Number(r["Est. USD"]), 0),
    1468,
  );
  await page.screenshot({
    path: path.join(output, "offline-scenario.png"),
    fullPage: true,
  });
  await page.getByRole("button", { name: "Start over" }).click();
  const packing =
    "Load# Unknown,Dest FC,Carrier / PRO,MSKU,Carton Qty,Unit Landed Cost,Status,Ship Date\nFBA1902B9R3T,ONT8,PRO-SYNTH,SKU-CHINO,20,16.25,CLOSED,2026-11-05";
  const zeroTsv = (created) =>
    `Shipment ID\tFBA1907H3V9Q\nShip To\tFTW1\nStatus\tCLOSED\n${created}Merchant SKU\tFNSKU\tShipped\n001SKU\tX000SYNTH1\t36`;
  const dates =
    "Date,Reference ID,MSKU,FNSKU,Event Type,Quantity,FC,Disposition";
  await load("Shipped FBA Shipments", "01A.csv", packing);
  await page.getByText("01A.csv", { exact: true }).waitFor();
  await load(
    "Shipped FBA Shipments",
    "01C.tsv",
    zeroTsv("Created\t2026-11-05\n"),
  );
  await load("Inventory Ledger (Detailed)", "02.csv", dates);
  await page
    .getByText(/Use Columns to map.*Shipment ID.*Units shipped/)
    .first()
    .waitFor();
  assert.equal(await page.locator(".fba-results").count(), 0);
  const mapping = page
    .locator(".fba-source")
    .filter({ has: page.getByText("01A.csv", { exact: true }) });
  await mapping.getByLabel("Shipment ID", { exact: true }).selectOption("0");
  await mapping
    .getByLabel("Units shipped (individual pieces)")
    .selectOption("4");
  await page
    .getByRole("heading", {
      name: "2 shipments with discrepancies · 56 missing · $865.00 estimated",
    })
    .waitFor();
  await page.getByRole("button", { name: "Export ▾" }).click();
  assert.equal(await page.getByText(/Needs review only/).count(), 0);
  await page.keyboard.press("Escape");
  assert.equal(await page.locator(".fba-export-options").count(), 0);
  const zero = page
    .locator(".fba-group")
    .filter({ has: page.getByText("FBA1907H3V9Q", { exact: true }) });
  await zero
    .getByRole("button", { name: "Copy Case for FBA1907H3V9Q" })
    .click();
  await page.getByText("Case draft copied for FBA1907H3V9Q.").waitFor();
  const two = Papa.parse(
    (
      await dl("Claim candidates only · CSV (2 shipments · 56 missing)")
    ).toString("utf8"),
    {
      header: true,
    },
  ).data;
  assert.ok(
    two.some(
      (r) =>
        r["Shipment ID"] === "FBA1907H3V9Q" &&
        r["Est. USD"] === "540.00" &&
        r["Date basis"] === "Shipment creation date (fallback)",
    ),
  );
  await page.getByRole("button", { name: "Start over" }).click();
  await load("Shipped FBA Shipments", "no-date.tsv", zeroTsv(""));
  await load("Inventory Ledger (Detailed)", "02.csv", dates);
  await page
    .getByRole("heading", {
      name: "1 shipment needs manual review · 36 missing · $540.00 estimated",
    })
    .waitFor();
  await page.getByRole("button", { name: "Export ▾" }).click();
  assert.ok(
    await page
      .getByRole("button", {
        name: "Claim candidates only · CSV (0 shipments · 0 missing)",
      })
      .isDisabled(),
  );
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Copy investigation draft" }).click();
  await page
    .getByText("Investigation draft copied for FBA1907H3V9Q.")
    .waitFor();
  const investigation = await page.evaluate(
    (s) => (s ? navigator.clipboard.readText() : window.fbaCopied),
    secure,
  );
  assert.match(
    investigation,
    /confirm the verified delivery date.*investigation only/,
  );
  assert.deepEqual(
    requests,
    [],
    "FBA interactions must not issue any HTTP request",
  );
  await page.setViewportSize({ width: 390, height: 844 });
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await page.goto(base + route + "?embed=1", { waitUntil: "networkidle" });
  assert.equal(await page.locator("html").getAttribute("data-theme"), "light");
  assert.ok(requests.every((url) => new URL(url).origin === base));
  requests.length = 0;
  assert.ok(await page.locator(".sitehead").isHidden());
  assert.ok(await page.locator(".guide").isHidden());
  await page.getByRole("button", { name: "Try sample data" }).click();
  await page
    .getByRole("heading", {
      name: "4 shipments with discrepancies · 79 missing + 6 inbound-damaged · $1,826.00 estimated",
    })
    .waitFor();
  await page.screenshot({
    path: path.join(output, "embed-mobile.png"),
    fullPage: true,
  });
  await page.getByRole("button", { name: "Export ▾" }).click();
  const menu = await page.locator(".fba-export-options").boundingBox();
  assert.ok(menu.x >= 0 && menu.x + menu.width <= 390);
  assert.deepEqual(requests, []);
  assert.deepEqual(errors, []);
  console.log(
    `FBA browser checks passed against ${base}; screenshots: ${output}`,
  );
} finally {
  await browser.close();
}
