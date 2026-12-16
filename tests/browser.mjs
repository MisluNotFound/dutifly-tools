import assert from "node:assert/strict";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium } from "playwright-core";
import * as XLSX from "xlsx";
import Papa from "papaparse";
const base = process.env.TEST_URL || "http://127.0.0.1:4173",
  route = "/tools/3-way-match-checker";
const browser = await chromium.launch({
  channel: "chrome",
  ...(process.env.CHROME_PATH
    ? { executablePath: process.env.CHROME_PATH }
    : {}),
  headless: true,
});
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
page.setDefaultTimeout(6000);
const tmp = await mkdtemp(path.join(tmpdir(), "dutifly-browser-"));
const errors = [],
  network = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => {
  if (m.type() === "error") errors.push(m.text());
});
page.on("request", (r) => {
  if (/^https?:/.test(r.url())) network.push(r);
});
async function getDownload(label) {
  const p = page.waitForEvent("download");
  await page.getByRole("button", { name: label }).click();
  const d = await p;
  return readFile(await d.path());
}
function checkNumericReport(buffer) {
  const sheet = XLSX.read(buffer).Sheets.Report;
  const [headers, ...rows] = XLSX.utils.sheet_to_json(sheet, { header: 1 });
  for (const label of ["Ordered Qty", "Received Qty", "Billed Qty", "PO Price", "Billed Price",
    "Invoice At-Risk Amount ($)", "Unverified Exposure ($)", "Invoice total"]) {
    assert.ok(headers.includes(label), label);
  }
  let count = 0;
  for (const [column, name] of headers.entries()) {
    if (!/Qty|Price|Amount \(\$\)|Exposure \(\$\)|Invoice total/.test(name)) continue;
    for (const [index, row] of rows.entries()) {
      if (row[column] == null && (/ \d+$/.test(name) || name === "PO Price" || name === "Ordered Qty")) continue;
      const address = XLSX.utils.encode_cell({ r: index + 1, c: column });
      assert.equal(sheet[address]?.t, "n", `${address} ${name}`);
      assert.ok(Number.isFinite(row[column]), `${address} ${name}`);
      count++;
    }
  }
  return { rows: XLSX.utils.sheet_to_json(sheet), count };
}
try {
  await page.addInitScript(() => {
    new PerformanceObserver((list) => {
      window.lastLCP = list.getEntries().at(-1)?.startTime;
    }).observe({ type: "largest-contentful-paint", buffered: true });
  });
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto(base + "/");
  const policy = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute("content");
  assert.match(policy, /script-src 'self';/);
  assert.match(policy, /connect-src 'none'/);
  const theme = page.getByLabel("Color theme");
  assert.equal(await theme.inputValue(), "auto");
  const background = () => page.locator("body").evaluate((body) => getComputedStyle(body).backgroundColor);
  const dark = await background();
  await theme.selectOption("light");
  const light = await background();
  assert.notEqual(light, dark);
  await page.emulateMedia({ colorScheme: "light" });
  await theme.selectOption("dark");
  assert.equal(await background(), dark);
  await theme.selectOption("auto");
  assert.equal(await background(), light);
  await page.goto(base + route + "?utm_source=reddit&utm_medium=comment", {
    waitUntil: "networkidle",
  });
  const title = page.getByRole("button", { name: "Try sample data" });
  await title.waitFor();
  assert.equal((await page.locator(".hero .eyebrow").textContent()).trim(), "01 / ACCOUNTS PAYABLE");
  assert.match(await page.title(), /3-Way/);
  assert.equal(
    await page.locator('meta[http-equiv="Content-Security-Policy"]').count(),
    1,
  );
  assert.ok(network.every((r) => new URL(r.url()).origin === base));
  network.length = 0;
  await page.screenshot({ path: path.join(tmp, "start.png"), fullPage: true });
  const ms = await page.evaluate(async () => {
    const btn = [...document.querySelectorAll("button")].find((b) =>
      b.textContent.includes("Try sample data"),
    );
    const t = performance.now();
    btn.click();
    await new Promise((r) =>
      requestAnimationFrame(() => requestAnimationFrame(r)),
    );
    return performance.now() - t;
  });
  await page
    .getByRole("heading", { name: "5 exceptions · $10,095.00 at risk" })
    .waitFor();
  assert.ok(ms < 300, `sample: ${ms}ms`);
  const href = new URL(await page.locator(".cta a").getAttribute("href"));
  assert.equal(href.searchParams.get("utm_source"), "reddit");
  assert.equal(href.searchParams.get("utm_content"), "3-way-match-checker");
  await page.getByRole("button", { name: "Review INV-9012" }).click();
  await page.getByLabel("Audit note").fill("Checked the packing slip");
  await page.getByLabel("Review decision").selectOption("approved");
  await page.getByRole("button", { name: "Review PO-2045", exact: true }).click();
  await page.getByText("$620.00 without a matching PO").waitFor();
  assert.equal(await page.locator("td.money .warn").innerText(), "$620.00 to verify");
  assert.equal(await page.locator(".detail li .warn").innerText(), "$620.00 to verify");
  assert.equal(await page.locator(".detail li small").innerText(), "E07");
  assert.doesNotMatch(await page.locator(".detail li").innerText(), /^E07|\$0\.00/);
  await page.getByLabel("Audit note").fill("=1+1");
  await page.getByRole("button", { name: "Export", exact: true }).click();
  const exceptions = (await getDownload("Dispute report · CSV (4)")).toString("utf8");
  assert.match(exceptions, /Invoice total/);
  assert.match(exceptions, /'=1\+1/);
  await page.getByRole("button", { name: "Review INV-4410", exact: true }).click();
  await page.getByText("+1 more: merged PO lines").waitFor();
  assert.match(await page.locator(".evidence").innerText(), /Qty 1 × \$145\.00 = \$145\.00/);
  await page.getByRole("button", { name: "Review INV-9012", exact: true }).click();
  await page.getByRole("button", { name: "Export", exact: true }).click();
  const approved = (await getDownload("Approved bills · CSV (4)")).toString(
    "utf8",
  );
  assert.ok(
    approved.includes("INV-9012") &&
      approved.includes("Checked the packing slip"),
  );
  assert.ok(!approved.includes("INV-7731"));
  await page.getByRole("button", { name: "Export", exact: true }).click();
  const dispute = await getDownload("Dispute report · Excel");
  const sampleReport = checkNumericReport(dispute);
  const missing = sampleReport.rows.find((row) => row["Invoice #"] === "PO-2045");
  assert.equal(missing["Invoice total"], 620);
  assert.equal(missing["Audit Note"], "=1+1");
  assert.equal(missing["Received Qty"], 20);
  assert.ok(Object.values(XLSX.read(dispute).Sheets.Report).every((cell) => !cell.f));
  await page.getByRole("button", { name: "Rules", exact: true }).click();
  await page.getByLabel("Price tolerance").selectOption("strict");
  assert.equal(await page.getByLabel("Review decision").inputValue(), "");
  await page.getByRole("button", { name: "Rules", exact: true }).click();
  await page.screenshot({ path: path.join(tmp, "review.png") });
  await page.getByRole("button", { name: "Use my own files" }).click();
  await page.getByText("Download sample files", { exact: true }).click();
  const template = (await getDownload("Purchase orders CSV ↓")).toString(
    "utf8",
  );
  assert.ok(template.startsWith("\uFEFFPO #"));
  const buf = Buffer.from(
    '\uFEFF PO_No ,vEnDoR,Custom units,Unit Cost,Item\n00482,Apex,100,"$1,250.50",PART\n\n',
  );
  await page
    .getByLabel("Purchase orders file", { exact: true })
    .setInputFiles({ name: "custom.csv", mimeType: "text/csv", buffer: buf });
  await page.getByLabel("Ordered Qty *").selectOption("Custom units");
  const w = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    w,
    XLSX.utils.aoa_to_sheet([
      ["Invoice #", "Vendor", "PO #", "Qty", "Rate", "SKU"],
      ["00001", "Apex", "00482", 120, 1250.5, "PART"],
    ]),
    "Bills",
  );
  await page.getByLabel("Vendor bills file", { exact: true }).setInputFiles({
    name: "bills.xlsx",
    mimeType: "application/octet-stream",
    buffer: XLSX.write(w, { bookType: "xlsx", type: "buffer" }),
  });
  await page.getByText(/2-way match · receipt/).waitFor();
  await page
    .getByRole("heading", { name: "1 exception · $25,010.00 at risk" })
    .waitFor();
  await page.getByRole("button", { name: "Change files" }).click();
  await page.getByLabel("Goods receipts file", { exact: true }).setInputFiles({
    name: "gr.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("PO #,SKU,Qty\n00482,PART,60"),
  });
  await page.getByRole("button", { name: "View results" }).click();
  await page
    .getByRole("heading", { name: "1 exception · $75,030.00 at risk" })
    .waitFor();
  await page.getByRole("button", { name: "Export", exact: true }).click();
  const csv = (await getDownload("Dispute report · CSV (1)")).toString("utf8");
  assert.ok(csv.includes("00001") && csv.includes("E01"));
  assert.deepEqual(
    network.map((r) => r.url()),
    [],
  );
  await page.getByRole("button", { name: "Start over" }).click();
  await page
    .getByLabel("Purchase orders file", { exact: true })
    .setInputFiles("docs/media/3-way-match-sample.xlsx");
  await page.getByRole("button", { name: "View results" }).click();
  await page
    .getByRole("heading", { name: "5 exceptions · $10,095.00 at risk" })
    .waitFor();
  const hartland = "scenarios/hartland-ap-run-2026-12-08/";
  for (const uploads of [
    [
      ["Purchase orders", "01_QBO_Open_Purchase_Orders.csv"],
      ["Goods receipts", "02_Warehouse_Receiving_Log.csv"],
      ["Vendor bills", "03_AP_Pending_Vendor_Bills.csv"],
    ],
    [["Purchase orders", "Hartland_AP_CheckRun_2026-12-08.xlsx"]],
  ]) {
    await page.getByRole("button", { name: "Start over" }).click();
    for (const [role, file] of uploads)
      await page
        .getByLabel(`${role} file`, { exact: true })
        .setInputFiles(hartland + file);
    if (uploads.length === 1)
      await page.getByRole("button", { name: "View results" }).click();
    await page
      .getByRole("heading", { name: "5 exceptions · $2,659.40 at risk" })
      .waitFor();
    await page.getByRole("button", { name: "Review 4419", exact: true }).click();
    await page
      .getByText(
        /Consolidated goods \(3 PO lines\): \$2,310\.00 billed to date vs \$2,310\.00 received/,
      )
      .waitFor();
    const row = page.getByRole("row").filter({
      has: page.getByRole("button", { name: "Review 4419", exact: true }),
    });
    assert.match(
      await row.innerText(),
      /Freight billed \$165\.00; PO allows \$0\.00/,
    );
    await page
      .getByRole("button", { name: "Review INV-60419R", exact: true })
      .waitFor();
    await page.getByRole("button", { name: "Matched & clean 7" }).click();
    await page.getByRole("button", { name: "Review INV-60419", exact: true }).waitFor();
  }
  await page.getByRole("button", { name: "Start over" }).click();
  const uploadCsv = (slot, name, csv) =>
    page.getByLabel(`${slot} file`, { exact: true }).setInputFiles({
      name,
      mimeType: "text/csv",
      buffer: Buffer.from(csv),
    });
  await uploadCsv(
    "Purchase orders",
    "purchase-orders.csv",
    "PO No.,Vendor Name,Item No.,Ordered Qty,Unit Cost (USD)\n" +
      "PO-2611-141,Apex,HG-1205,100,12.60",
  );
  await uploadCsv(
    "Goods receipts",
    "receipts.csv",
    "PO No.,Item No.,Quantity Change,Posting Status\n" +
      "PO-2611-141,HG-1205,100,Posted\n" +
      "PO-2611-141,HG-1205,-10,Posted\n" +
      "PO-2611-141,HG-1205,12,Draft\n" +
      "PO-2611-145,KT-3500,-2,Posted",
  );
  await uploadCsv(
    "Vendor bills",
    "vendor-bills.csv",
    "Vendor Invoice No.,Invoice Date,Vendor Name,PO No.,Item No.,Billed Qty,Unit Cost (USD),Line Amount (USD)\n" +
      "CR-261205-20,12/05/2026,Apex,PO-2611-141,HG-1205,100,12.60,1260\n" +
      "CM-1,12/07/2026,Apex,PO-2611-141,HG-1205,-10,12.60,-$126.00",
  );
  await page
    .getByRole("heading", { name: "1 exception · $126.00 at risk" })
    .waitFor();
  await page.getByText(/only 90 received for HG-1205/).waitFor();
  await page.getByText("Negative net receipts · 1").waitFor();
  await page.getByText("PO-2611-145 · KT-3500: -2 net received").waitFor();
  await page.getByRole("button", { name: "Export", exact: true }).click();
  const credit = (await getDownload("Credit memos · CSV (1)")).toString("utf8");
  assert.match(credit, /CM-1.*,-126\.00,0\.00,Credit to apply/);
  {
    const erpDir = process.env.ERP_CSV_DIR || "scenarios/alder-trace-ap-run-2026-12-08";
    await page.getByRole("button", { name: "Start over" }).click();
    for (const [role, file] of [
      ["Purchase orders", "01_Purchase Orders.csv"],
      ["Goods receipts", "02_Receipts.csv"],
      ["Vendor bills", "03_Vendor Invoices.csv"],
    ])
      await page
        .getByLabel(`${role} file`, { exact: true })
        .setInputFiles(path.join(erpDir, file));
    await page.getByRole("heading", { name: "9 exceptions · $6,839.60 at risk" }).waitFor();
    const voucher = (ref, id) => page.getByRole("button", { name: `Review ${ref} (${id})`, exact: true });
    const rowFor = (ref, id) => page.getByRole("row").filter({ has: voucher(ref, id) });
    const row = rowFor("CR-261205-20", "AP-26-1678");
    await row.waitFor();
    assert.match(await row.innerText(), /only 90 received for HG-1205/);
    assert.match(await row.innerText(), /\$126\.00/);
    assert.match(await rowFor("BM-261204-09", "AP-26-1673").innerText(), /AP-26-1683/);
    assert.match(await rowFor("BM-261204-09", "AP-26-1683").innerText(), /\$3,440\.00/);
    assert.match(await rowFor("CR-261206-22", "AP-26-1686").innerText(), /spans 3 PO lines.*Verify the allocation/);
    assert.match(await rowFor("CR-261207-25", "AP-26-1693").innerText(), /PO line 90 does not exist.*Hold \/ Dispute/s);
    await page.getByText("Posted receipts with no linked bill · 1").click();
    await page.getByText("PO-2611-145 · KT-3500: 20 net received").waitFor();
    await page.getByRole("button", { name: "Matched & clean 3" }).click();
    await voucher("CR-261204-18", "AP-26-1668").waitFor();
    await page.getByRole("button", { name: "Already paid 1" }).click();
    await voucher("CR-261130-07", "AP-26-1621").waitFor();
    await page.getByRole("button", { name: "Export", exact: true }).click();
    const csv = (await getDownload("Approved bills · CSV (3)")).toString("utf8");
    assert.match(csv, /AP-26-1668/);
    assert.doesNotMatch(csv, /AP-26-1621|AP-26-1673|AP-26-1683|AP-26-1686|AP-26-1693/);
  }
  const deskDir = "scenarios/ap-desk-trial/AP_Desk_Trial";
  for (const dir of ["A_Weekly_Check_Run", "B_Close_Exceptions", "C_Return_and_Credit_Memo"]) {
    await page.getByRole("button", { name: "Start over" }).click();
    for (const [role, file] of [
      ["Purchase orders", "01_Purchase_Orders.csv"],
      ["Goods receipts", "02_Goods_Receipts.csv"],
      ["Vendor bills", "03_Vendor_Bills.csv"],
    ])
      await page.getByLabel(`${role} file`, { exact: true }).setInputFiles(path.join(deskDir, dir, file));
    if (dir.startsWith("A")) {
      await page.getByRole("button", { name: "Matched & clean 5" }).waitFor();
      await page.getByText("Posted receipts with no linked bill · 1").waitFor();
    } else if (dir.startsWith("B")) {
      await page.getByRole("heading", { name: "7 exceptions · $1,256.00 at risk" }).waitFor();
      await page.getByText("$295.00 without a matching PO").waitFor();
      await page.getByRole("button", { name: "Matched & clean 1" }).click();
      await page.getByRole("button", { name: "Review SE-3188 (AP-4918)" }).waitFor();
    } else {
      await page.getByText("$24.00 additional credit requested").waitFor();
      await page.getByRole("button", { name: "Credit memos 2" }).click();
      await page.getByText(/27 net billed vs 25 net received/).waitFor();
      await page.getByRole("button", { name: "Export", exact: true }).click();
      const payment = (await getDownload("Approved bills · CSV (2)")).toString("utf8");
      assert.match(payment, /AP-4952/);
      assert.match(payment, /AP-4953/);
      assert.doesNotMatch(payment, /AP-495[01]/);
      await page.getByRole("button", { name: "Export", exact: true }).click();
      const credits = (await getDownload("Credit memos · CSV (2)")).toString("utf8");
      assert.match(credits, /FB-88510,-192\.00,0\.00/);
      assert.match(credits, /MV-44277,-36\.00,24\.00/);
    }
  }
  assert.deepEqual(
    network.map((r) => r.url()),
    [],
  );
  if (process.env.MIDWEST_AP_DIR) {
    await page.getByRole("button", { name: "Start over" }).click();
    for (const [slot, file] of [
      ["Purchase orders", "MV_Open_POs_Dec2026.csv"],
      ["Goods receipts", "MV_Warehouse_Receiving_Dec2026.xlsx"],
      ["Vendor bills", "MV_Vendor_Bills_ToPay_Dec2026.csv"],
    ]) {
      await page.getByLabel(`${slot} file`, { exact: true }).setInputFiles(path.join(process.env.MIDWEST_AP_DIR, file));
    }
    await page.getByRole("heading", { name: "7 exceptions · $6,510.00 at risk" }).waitFor();
    await page.getByText("$420.00 without a matching PO").waitFor();
    const expected = [
      ["MF-8832", "E05 / E04", 1345, 145, 0, 800],
      ["INV-GL-9920", "E01", 6810, 1320, 0, 120],
      ["INV-44101-R", "E06", 2500, 2500, 0, 200],
      ["SB-50112", "E03", 1215, 90, 0, 60],
      ["INV-99801", "E07", 420, 0, 420, 0],
      ["NH-7741", "E01", 1600, 1600, 0, 0],
      ["PS-2026-318", "E01", 2280, 855, 0, 50],
    ];
    const downloadReport = async (label) => {
      await page.getByRole("button", { name: "Export", exact: true }).click();
      return getDownload(label);
    };
    const csvRows = async (label) => Papa.parse((await downloadReport(label)).toString("utf8"), {
      header: true, skipEmptyLines: true,
    }).data;
    const csv = await csvRows("Dispute report · CSV (7)");
    const excel = checkNumericReport(await downloadReport("Dispute report · Excel"));
    assert.equal(csv.length, expected.length);
    assert.equal(excel.rows.length, expected.length);
    for (const [invoice, codes, total, risk, unverified, received] of expected) {
      const status = unverified ? "Needs review" : "Hold / Dispute";
      const button = page.getByRole("button", { name: `Review ${invoice}`, exact: true });
      const row = page.getByRole("row").filter({ has: button });
      const amount = unverified ? "$420.00 to verify" : risk.toLocaleString("en-US", { style: "currency", currency: "USD" });
      assert.equal(await row.locator(".money").textContent(), amount);
      assert.equal(await row.locator("td").last().innerText(), status);
      await button.click();
      assert.deepEqual(await page.locator(".detail li small").allTextContents(), codes.split(" / "));
      if (unverified) {
        assert.equal(await row.locator(".money .warn").innerText(), amount);
        assert.equal(await page.locator(".detail li .warn").innerText(), amount);
        assert.doesNotMatch(await page.locator(".detail").innerText(), /\$0\.00/);
        await page.locator(".report").screenshot({ path: path.join(tmp, "midwest-missing-po.png") });
      }
      if (invoice === "MF-8832") {
        assert.match(await row.innerText(), /\+1 more: merged PO lines/);
        const evidence = await page.locator(".evidence").innerText();
        assert.ok(evidence.includes("Line 10 · 100 EA @ $4.00"), evidence);
        assert.ok(evidence.includes("GRN-716 · 2026-12-02 · Qty 100 · Posted"), evidence);
        assert.ok(evidence.includes("Qty 1 × $145.00 = $145.00"), evidence);
        await page.locator(".detail").screenshot({ path: path.join(tmp, "midwest-merged.png") });
      }
      for (const report of [csv, excel.rows]) {
        const record = report.find((entry) => entry["Invoice #"] === invoice);
        assert.equal(record.Status, status);
        assert.equal(record["Exception Type"], codes);
        for (const [key, value] of [["Invoice total", total], ["Invoice At-Risk Amount ($)", risk], ["Unverified Exposure ($)", unverified]]) {
          assert.equal(record[key], report === csv ? value.toFixed(2) : value);
        }
        if (report === csv) {
          assert.ok(record["Received Qty"]);
          assert.equal(record["Received Qty"].split(" · ").reduce((sum, qty) => sum + Number(qty), 0), received);
        } else assert.equal(record["Received Qty"], received);
      }
    }
    await page.getByRole("button", { name: "Matched & clean 1" }).click();
    await page.getByRole("button", { name: "Review INV-44101", exact: true }).waitFor();
    const approved = await csvRows("Approved bills · CSV (1)");
    assert.deepEqual(approved.map((record) => [record["Bill No"], record["Line Amount"], record["Review Status"]]),
      [["INV-44101", "2500.00", "Auto-matched"]]);
    assert.deepEqual(network.map((request) => request.url()), []);
    console.log(`Midwest: 8/8 invoices, ${excel.count} numeric XLSX cells, 0 HTTP requests during upload and export.`);
  }
  const lcp = await page.evaluate(() => window.lastLCP);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(base + "/");
  await page.addScriptTag({ url: base + "/dutifly-embed.js" });
  await page.evaluate((route) => {
    window.received = [];
    window.addEventListener("message", (e) => {
      if (e.data.type === "dutifly:resize") window.received.push(e.data);
    });
    const i = document.createElement("iframe");
    i.dataset.dutiflyTool = "";
    i.src = route + "?embed=1";
    i.style.width = "100%";
    document.body.replaceChildren(i);
  }, route);
  const frame = page.frameLocator("iframe");
  await frame.getByRole("button", { name: "Try sample data" }).click();
  await frame.getByRole("heading", { name: /5 exceptions/ }).waitFor();
  assert.equal(await frame.locator("html").getAttribute("data-theme"), "light");
  assert.ok(await frame.locator("header").isHidden());
  assert.ok(await frame.locator(".guide").isHidden());
  assert.equal(
    await frame.locator("html").evaluate((h) => h.scrollWidth <= h.clientWidth),
    true,
  );
  assert.ok(await page.evaluate(() => window.received.at(-1)?.height > 100));
  await page.waitForFunction(
    () =>
      Number(document.querySelector("iframe").height) ===
      window.received.at(-1)?.height,
  );
  await page.goto(base + route + "?embed=1&theme=dark");
  assert.equal(await page.locator("html").getAttribute("data-theme"), "dark");
  assert.ok(network.every((request) => new URL(request.url()).origin === base));
  assert.deepEqual(errors, []);
  console.log(
    `PASS: sample ${ms.toFixed(0)} ms, local LCP ${lcp?.toFixed(0)} ms; 0 HTTP requests after load; CSV/XLSX imports, both report queues, inline evidence, UTM and mobile embed verified. Screenshots: ${tmp}`,
  );
} finally {
  await browser.close();
}
