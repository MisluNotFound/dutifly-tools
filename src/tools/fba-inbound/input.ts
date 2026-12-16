import Papa from "papaparse";
import { dateValue } from "../../lib/dates";
import { fixed } from "../../lib/money";

export const slots = ["shipped", "ledger", "paid"] as const;
export type Slot = (typeof slots)[number];
export const titles = {
  shipped: "Shipped FBA Shipments",
  ledger: "Inventory Ledger (Detailed)",
  paid: "Reimbursements Report",
};
const item = {
  fnsku: "FNSKU|Fulfillment Network SKU|Amazon Barcode",
  msku: "Merchant SKU|MSKU|Seller SKU|SKU|Item|Part Number",
  asin: "ASIN|Amazon ASIN",
};
const aliases = {
  shipped: {
    ...item,
    shipment:
      "Shipment ID|FBA Shipment ID|FBA Shipment #|FBA Shipment No|Shipment #|Shipment No|Reference ID|Shipment",
    qty: "Shipped|Shipped Qty|Qty Shipped|Units Shipped|Quantity Shipped|Packed Qty",
    cost: "Unit Cost|Unit Landed Cost|COGS|Sourcing Cost|Unit Value|Cost|Unit Price|Net Proceeds",
    status: "Shipment Status|Status",
    shipped: "Ship Date|Date Shipped|BOL Date",
    created: "Created|Created Date|Date Created|Shipment Created",
    delivered: "Verified Delivery Date|Delivery Date|Delivered Date",
    fc: "Destination FC|Dest FC|Ship To|Fulfillment Center|FC|Destination",
    bol: "BOL #|BOL|BOL Number|Bill of Lading Number",
    tracking: "Carrier PRO|PRO #|PRO Number|Tracking #|Tracking ID|ISA #",
    title: "Title|Product Name|Item Description|Description",
  },
  ledger: {
    ...item,
    date: "Date|Date and Time|Snapshot Date|Received Date",
    reference: "Reference ID|FBA Shipment ID|Shipment ID",
    event: "Event Type|Transaction Type",
    qty: "Quantity|Received Qty|Received Quantity|Units Received",
    fc: "Fulfillment Center|Fulfillment Center ID|FC|Warehouse|Location",
    disposition: "Disposition|Condition",
  },
  paid: {
    ...item,
    date: "Approval Date|Date",
    id: "Reimbursement ID",
    original: "Original Reimbursement ID",
    shipment: "FBA Shipment ID|Shipment ID",
    case: "Case ID",
    notes: "Notes|Remarks|Memo|Description",
    reason: "Reason",
    qty: "Quantity Reimbursed Total|Reimbursed Qty",
    cash: "Quantity Reimbursed Cash",
    inventory: "Quantity Reimbursed Inventory",
    amount: "Amount Total",
  },
};
export const clean = (s = "") =>
  s
    .replace(/[\u200b-\u200d\ufeff]/g, "")
    .replace(/\u00a0/g, " ")
    .trim();
const norm = (s: string) =>
  clean(s)
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
const code = (s: string) => clean(s).toUpperCase();
export const fbaId = (s: string) =>
  /\b(FBA[A-Z0-9]{6,14})\b/i.exec(s)?.[1].toUpperCase();
export const shipmentId = (s: string) => fbaId(s) || code(s);
const scinote = /^[+-]?\d+(?:\.\d+)?E[+-]\d+$/i;
const total = /^(?:grand\s+)?totals?$|^total\s+(?:skus|units)$/i;
const mapping = (slot: Slot, header: string[]) => {
  const h = header.map(norm);
  return Object.fromEntries(
    Object.entries(aliases[slot]).flatMap(([k, v]) => {
      const i = v
        .split("|")
        .map((a) => h.indexOf(norm(a)))
        .find((n) => n >= 0);
      return i === undefined ? [] : [[k, i]];
    }),
  );
};
const hasItem = (m: Record<string, number>) =>
  ["fnsku", "msku", "asin"].some((k) => k in m);
export type Sheet = { name: string; grid: string[][]; raw?: string[][] };
export type Columns = {
  header?: number;
  fields?: Record<string, number | null>;
};
export type SourceSheet = Sheet & { columns?: Columns };
export type Item = { fnsku: string; msku: string; asin: string };
export type Shipped = Item & {
  shipment: string;
  qty: number;
  cost?: bigint;
  status: string;
  shipped?: number;
  created?: number;
  delivered?: number;
  fc: string;
  bol: string;
  tracking: string;
  title: string;
  source: string;
};
export type Receipt = Item & {
  shipment: string;
  qty: number;
  date: number;
  fc: string;
  disposition: string;
  source: string;
};
export type UnassignedReceipt = Omit<Receipt, "shipment" | "qty" | "date"> & {
  qty?: number;
  date?: number;
};
export type Paid = Item & {
  shipment: string;
  case: string;
  id: string;
  original: string;
  kind: "missing" | "damage" | "other" | "unknown";
  qty: number;
  cash?: number;
  inventory?: number;
  date?: number;
  amount?: bigint;
  source: string;
};
export type Inputs = {
  shipped: Shipped[];
  receipts: Receipt[];
  ledgerItems: Receipt[];
  eventCount: number;
  paid?: Paid[];
  warnings: string[];
  unassignedReceipts: UnassignedReceipt[];
};
export const summaryHelp =
  "You uploaded Inventory Ledger (Summary View). In Seller Central → Inventory Ledger, select Detailed View and download it with shipment reference IDs.";

const isSummary = (h: string[]) =>
  h.includes("startingwarehousebalance") &&
  h.includes("endingwarehousebalance");
const isLegacy = (h: string[], name: string) =>
  /received[\s_-]*inventory/i.test(name) ||
  h.some((v) =>
    [
      "receiveddate",
      "receivedqty",
      "receivedquantity",
      "unitsreceived",
    ].includes(v),
  ) ||
  (h.includes("fbashipmentid") && h.includes("fulfillmentcenterid"));

function signature(row: string[], name: string) {
  const h = row.map(norm);
  const shipped = mapping("shipped", row),
    ledger = mapping("ledger", row),
    paid = mapping("paid", row);
  if (isSummary(h)) return { kind: "summary" as const, score: 100 };
  if (hasItem(paid) && ("qty" in paid || "cash" in paid || "inventory" in paid))
    return { kind: "paid" as const, score: 50 + Object.keys(paid).length };
  if (
    hasItem(ledger) &&
    "date" in ledger &&
    "qty" in ledger &&
    "reference" in ledger &&
    ("event" in ledger || isLegacy(h, name))
  )
    return { kind: "ledger" as const, score: 50 + Object.keys(ledger).length };
  if (
    hasItem(shipped) &&
    ("qty" in shipped ||
      ("shipment" in shipped &&
        h.some((v) =>
          ["cartonqty", "boxqty", "caseqty", "qty", "units"].includes(v),
        )))
  )
    return {
      kind: "shipped" as const,
      score: 50 + Object.keys(shipped).length,
    };
  return { kind: undefined, score: 0 };
}
function findHeader(sheet: Sheet) {
  return sheet.grid
    .slice(0, 20)
    .map((r, i) => ({ ...signature(r, sheet.name), i }))
    .sort((a, b) => b.score - a.score)[0];
}
export const reportKind = (sheet: Sheet) => findHeader(sheet)?.kind;
const fieldNames: Record<string, string> = {
  shipment: "Shipment ID",
  qty: "Quantity",
  fnsku: "FNSKU",
  msku: "MSKU / SKU",
  asin: "ASIN",
  cost: "Unit cost",
  status: "Shipment status",
  shipped: "Ship date",
  created: "Creation date",
  delivered: "Delivery date",
  fc: "Fulfillment center",
  bol: "BOL",
  tracking: "Carrier PRO / tracking",
  title: "Product name",
  date: "Date",
  reference: "Shipment reference ID",
  event: "Event type",
  disposition: "Disposition",
  id: "Reimbursement ID",
  original: "Original reimbursement ID",
  case: "Case ID",
  notes: "Notes",
  reason: "Reimbursement reason",
  cash: "Units reimbursed in cash",
  inventory: "Units reimbursed in inventory",
  amount: "Amount reimbursed",
};
export function columnInfo(slot: Slot, sheet: SourceSheet) {
  const detected = findHeader(sheet);
  const candidates = sheet.grid
    .slice(0, 30)
    .map((r, i) => ({ i, width: r.filter(clean).length }))
    .filter((r) => r.width > 1);
  const best = candidates.reduce<{ i: number; score: number } | undefined>(
    (top, r) => {
      const source = sheet.grid[r.i];
      const text = source.filter((value) => /[a-z]/i.test(value)).length;
      const score =
        Object.keys(mapping(slot, source)).length * 8 + text * 2 + r.width;
      return !top || score > top.score ? { i: r.i, score } : top;
    },
    undefined,
  );
  const header =
    sheet.columns?.header ?? (detected?.kind ? detected.i : (best?.i ?? 0));
  const headings = sheet.grid[header] ?? [];
  const mapped = mapping(slot, headings);
  for (const [key, value] of Object.entries(sheet.columns?.fields ?? {})) {
    if (!(key in aliases[slot])) continue;
    if (value === null) delete mapped[key];
    else if (Number.isInteger(value) && value >= 0 && value < headings.length)
      mapped[key] = value;
  }
  const meta = new Map(
    sheet.grid
      .slice(0, header)
      .filter((r) => clean(r[1]))
      .map((r) => [norm(r[0]), clean(r[1])]),
  );
  const getMeta = (k: keyof typeof aliases.shipped) =>
    aliases.shipped[k]
      .split("|")
      .map((a) => meta.get(norm(a)))
      .find(Boolean) || "";
  const fields = Object.keys(aliases[slot]).map((key) => ({
    key,
    label:
      key === "qty"
        ? {
            shipped: "Units shipped (individual pieces)",
            ledger: "Receipt quantity",
            paid: "Total units reimbursed",
          }[slot]
        : fieldNames[key],
  }));
  const has = (key: string) => key in mapped;
  let issue = "";
  if (detected?.kind === "summary" || isSummary(headings.map(norm)))
    issue = summaryHelp;
  else if (detected?.kind && detected.kind !== slot)
    issue = `Looks like ${titles[detected.kind]}.`;
  else if (!headings.some(clean))
    issue = "Choose a header row with column names.";
  else if (new Set(Object.values(mapped)).size !== Object.values(mapped).length)
    issue = "Assign each column to only one field.";
  else if (
    Object.entries(mapped).some(
      ([key, i]) =>
        !(key in (sheet.columns?.fields ?? {})) &&
        headings.filter((h) => norm(h) === norm(headings[i])).length > 1,
    )
  )
    issue =
      "An important heading is duplicated. Choose the correct column by its position.";
  else {
    const missing = [];
    if (!hasItem(mapped)) missing.push("FNSKU, MSKU or ASIN");
    if (slot === "shipped") {
      if (!has("shipment") && !getMeta("shipment")) missing.push("Shipment ID");
      if (!has("qty"))
        missing.push("Units shipped (individual pieces, not cartons)");
    } else if (slot === "ledger") {
      if (!has("reference")) missing.push("Shipment reference ID");
      if (!has("date")) missing.push("Date");
      if (!has("qty")) missing.push("Receipt quantity");
      if (!has("event") && !isLegacy(headings.map(norm), sheet.name))
        missing.push(
          "Event Type (Detailed View needs Event Type and Reference ID)",
        );
    } else if (!has("qty") && !has("cash") && !has("inventory"))
      missing.push("Reimbursed units");
    if (missing.length) issue = `Use Columns to map: ${missing.join("; ")}.`;
  }
  const blocked = !!detected?.kind && detected.kind !== slot;
  return {
    header,
    headings,
    mapped,
    getMeta,
    fields,
    issue,
    candidates,
    blocked,
  };
}
const tabs = (line: string) =>
  line
    .split("\t")
    .map((x) =>
      x.startsWith('"') && x.endsWith('"') && x.length >= 2
        ? x.slice(1, -1).replaceAll('""', '"')
        : x,
    );
export function textSheet(name: string, text: string): Sheet {
  const input = text.replace(/^\ufeff/, "");
  const lines = input.split(/\r\n|\n|\r/);
  const candidates = ["\t", ",", ";"]
    .map((delimiter) => {
      const grid =
        delimiter === "\t"
          ? lines.slice(0, 20).map(tabs)
          : Papa.parse<string[]>(input, { delimiter, preview: 20 }).data;
      const widths = new Map<number, number>();
      for (const row of grid)
        if (row.length > 1 && row.some(clean))
          widths.set(row.length, (widths.get(row.length) ?? 0) + 1);
      const structure = Math.max(
        0,
        ...[...widths].map(([width, count]) => count * 4 + Math.min(width, 8)),
      );
      return {
        delimiter,
        score: (findHeader({ name, grid })?.score || 0) * 1000 + structure,
      };
    })
    .sort((a, b) => b.score - a.score);
  if (candidates[0].delimiter === "\t") return { name, grid: lines.map(tabs) };
  const parsed = Papa.parse<string[]>(input, {
    delimiter: candidates[0].delimiter,
  });
  if (parsed.errors.length) throw Error(`${name}: ${parsed.errors[0].message}`);
  return { name, grid: parsed.data };
}
export function swapSlots<T extends { sheet: Sheet }>(
  shipped?: T[],
  ledger?: T[],
) {
  return !!(
    shipped?.length === 1 &&
    reportKind(shipped[0].sheet) === "ledger" &&
    ledger?.length &&
    ledger.every((x) => reportKind(x.sheet) === "shipped")
  );
}
const ymd = (s: string) =>
  clean(s).replace(
    /^(\d{4}-\d{1,2}-\d{1,2}|\d{1,2}\/\d{1,2}\/\d{2,4})(?:T|\s).*$/,
    "$1",
  );
const date = (s: string) => {
  const time = dateValue(ymd(s));
  return Number.isFinite(time) ? time : undefined;
};
const staDate = (s: string) =>
  /^STA\s*\(\s*(\d{1,2}\/\d{1,2}\/\d{4})(?=\s|\))/i.exec(s)?.[1] ?? "";
function units(s: string, ctx: string, signed = false) {
  const q = clean(s).replace(/^−/, "-");
  if (!/^[+-]?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.0+)?$/.test(q))
    throw Error(`${ctx}: expected a whole unit quantity.`);
  const value = Number(q.replaceAll(",", ""));
  if (
    !Number.isSafeInteger(value) ||
    Math.abs(value) > 1e9 ||
    (!signed && value < 0)
  )
    throw Error(`${ctx}: invalid unit quantity.`);
  return value;
}
function usdValue(s: string) {
  if (
    !/^\s*[+-]?\s*(?:USD\s*|\$\s*)?(?:\d[\d,.]*|\.\d+)\s*(?:USD)?\s*$/i.test(s)
  )
    throw Error("Expected USD.");
  return fixed(s, true);
}
function fromSheet(sheet: SourceSheet, slot: Slot, warn: (s: string) => void) {
  const {
    header,
    headings: labels,
    mapped: map,
    getMeta,
    issue,
  } = columnInfo(slot, sheet);
  if (issue) throw Error(`${sheet.name}: ${issue}`);
  return {
    map,
    getMeta,
    getPreamble: (key: string) =>
      clean(sheet.grid.slice(0, header).find((r) => norm(r[0]) === key)?.[1]),
    rows: sheet.grid.slice(header + 1).flatMap((r, i) => {
      if (
        !r.some(clean) ||
        total.test(clean(r[0])) ||
        ("title" in map &&
          total.test(clean(r[map.title])) &&
          !["fnsku", "msku", "asin"].some((k) => clean(r[map[k]])))
      )
        return [];
      const ctx = `${sheet.name}, row ${header + i + 2}`;
      if (r.slice(labels.length).some(clean))
        throw Error(
          `${ctx}: too many fields; check the delimiter and quoted values.`,
        );
      const get = (k: string) => clean(r[map[k]]);
      const raw = (k: string) =>
        sheet.raw?.[header + i + 1]?.[map[k]] || get(k);
      const id = (k: string, fallback = "") => {
        const s = get(k) || fallback;
        if (
          scinote.test(s) ||
          (s &&
            /^(?:\d{16,}|\d+(?:\.\d+)?e[+-]\d+)$/i.test(
              sheet.raw?.[header + i + 1]?.[map[k]] || "",
            ))
        ) {
          warn(
            `${ctx}: possible Excel ID precision loss (${s}). Re-export as text without saving in Excel.`,
          );
          return "";
        }
        return s;
      };
      const product = () => ({
        fnsku: code(id("fnsku")),
        msku: code(id("msku")),
        asin: code(id("asin")),
      });
      const dated = (k: string, fallback = "") => {
        const v = get(k) || fallback;
        const d = date(v) ?? date(raw(k));
        if (v && d === undefined)
          warn(`${ctx}: date could not be read (${v}).`);
        return d;
      };
      return [{ ctx, get, raw, id, product, dated }];
    }),
  };
}
export function parseInputs(
  shippedSheets: SourceSheet[],
  ledgerSheet: SourceSheet,
  paidSheet?: SourceSheet,
): Inputs {
  const warnings: string[] = [];
  let warningCount = 0;
  const warn = (s: string) => {
    warningCount++;
    if (warnings.length < 40) warnings.push(s);
  };
  const shipped: Shipped[] = [],
    receipts: Receipt[] = [],
    ledgerItems: Receipt[] = [];
  const unassignedReceipts: UnassignedReceipt[] = [];
  for (const sheet of shippedSheets) {
    const { rows, getMeta, getPreamble, map } = fromSheet(
      sheet,
      "shipped",
      warn,
    );
    if (!("shipment" in map) && !getMeta("shipment"))
      throw Error(
        `${sheet.name}: no Shipment ID column or shipment ID in the file header.`,
      );
    for (const row of rows) {
      const { ctx, product, get, raw, id, dated } = row;
      if (
        [get("msku"), get("title"), get("shipment")].some((s) =>
          total.test(s),
        ) &&
        !get("fnsku") &&
        !get("asin")
      )
        continue;
      const p = product(),
        shipment = shipmentId(id("shipment", getMeta("shipment")));
      if (!(p.fnsku || p.msku || p.asin) || !shipment)
        throw Error(
          `${ctx}: every shipment line needs a usable Shipment ID and FNSKU, MSKU or ASIN.`,
        );
      const qty = units(raw("qty"), ctx);
      if (!qty) continue;
      let cost: bigint | undefined;
      if (get("cost"))
        try {
          cost = usdValue(raw("cost"));
          if (cost < 0n) throw Error();
        } catch {
          cost = undefined;
          warn(`${ctx}: unusable USD unit value; using the default estimate.`);
        }
      const destination = get("fc") || getMeta("fc");
      shipped.push({
        ...p,
        shipment,
        qty,
        cost,
        status: (get("status") || getMeta("status"))
          .toUpperCase()
          .replaceAll(/[ -]+/g, "_"),
        shipped: dated("shipped", getMeta("shipped") || getPreamble("shipped")),
        created: dated(
          "created",
          getMeta("created") || staDate(getPreamble("name")),
        ),
        delivered: dated("delivered", getMeta("delivered")),
        fc:
          /^([A-Z]{3}\d+)\b/i.exec(destination)?.[1].toUpperCase() ||
          destination,
        bol: id("bol", getMeta("bol")),
        tracking: id("tracking", getMeta("tracking")),
        title: get("title"),
        source: ctx,
      });
    }
  }
  if (!shipped.length)
    throw Error("The shipped files contain no positive shipped quantities.");
  const refs = new Set(shipped.map((r) => r.shipment));
  const ledger = fromSheet(ledgerSheet, "ledger", warn);
  if (!("event" in ledger.map))
    warn(
      "Legacy Received Inventory detected: every row is treated as a receipt.",
    );
  for (const { ctx, get, raw, id, product, dated } of ledger.rows) {
    const p = product(),
      shipment = shipmentId(id("reference")),
      isReceipt = !("event" in ledger.map) || norm(get("event")) === "receipts";
    const base = {
      ...p,
      shipment,
      fc: code(get("fc")),
      disposition:
        code(get("disposition")).replaceAll(/[ -]+/g, "_") || "UNSPECIFIED",
      source: ctx,
    };
    if (p.fnsku || p.msku || p.asin)
      ledgerItems.push({ ...base, qty: 0, date: 0 });
    if (!isReceipt) {
      if (!get("event") && refs.has(shipment))
        throw Error(`${ctx}: missing Event Type for a shipped reference.`);
      continue;
    }
    if (!shipment) {
      const d = dated("date");
      let qty: number | undefined;
      try {
        qty = units(raw("qty"), ctx, true);
      } catch {
        /* Keep the exclusion visible even with a broken quantity. */
      }
      unassignedReceipts.push({
        ...p,
        fc: base.fc,
        disposition: base.disposition,
        source: ctx,
        date: d,
        qty,
      });
      warn(
        `${ctx}: receipt without a usable reference ID was not assigned (${p.fnsku || p.msku || p.asin || "unknown SKU"}, ${get("date") || "no date"}, ${base.fc || "no FC"}, ${qty === undefined ? "unknown quantity" : `${qty > 0 ? "+" : ""}${qty} units`}).`,
      );
      continue;
    }
    if (!refs.has(shipment)) continue;
    const d = dated("date");
    if (d === undefined || !(p.fnsku || p.msku || p.asin))
      throw Error(
        `${ctx}: receipt for ${shipment} needs a valid date and product ID.`,
      );
    receipts.push({ ...base, qty: units(raw("qty"), ctx, true), date: d });
  }
  if (!("disposition" in ledger.map))
    warn(
      "No Disposition column: receipts are counted as received, but inbound damage cannot be identified.",
    );
  if (!receipts.length)
    warn(
      "No matching receipt events. Confirm the ledger covers the shipment IDs and delivery dates before investigating zero receipts.",
    );
  const paid = paidSheet
    ? fromSheet(paidSheet, "paid", warn).rows.map(
        ({ ctx, get, raw, id, product, dated }) => {
          const reason = norm(get("reason"));
          const kind: Paid["kind"] =
            /^(?:lostinbound|inboundlost|inboundshortage)$/.test(reason)
              ? "missing"
              : /^(?:damagedinbound|inbounddamaged)$/.test(reason)
                ? "damage"
                : /inbound/.test(reason) || !reason
                  ? "unknown"
                  : "other";
          const reference = id("shipment"),
            caseId = id("case");
          const total = raw("qty") ? units(raw("qty"), ctx, true) : undefined;
          let cash: number | undefined, inventory: number | undefined;
          try {
            if (raw("cash")) cash = units(raw("cash"), ctx, true);
            if (raw("inventory"))
              inventory = units(raw("inventory"), ctx, true);
          } catch (error) {
            if (total === undefined) throw error;
            warn(
              `${ctx}: invalid reimbursement split; using the reported total.`,
            );
            cash = inventory = undefined;
          }
          const qty = total ?? (cash ?? 0) + (inventory ?? 0);
          if (
            cash !== undefined &&
            inventory !== undefined &&
            cash + inventory !== qty
          ) {
            warn(
              `${ctx}: cash and inventory units differ from the reimbursement total.`,
            );
            cash = inventory = undefined;
          }
          let amount: bigint | undefined;
          if (get("amount"))
            try {
              amount = usdValue(raw("amount"));
            } catch {
              warn(`${ctx}: reimbursement value was not read as USD.`);
            }
          return {
            ...product(),
            shipment:
              shipmentId(reference) ||
              fbaId(get("notes")) ||
              fbaId(caseId) ||
              "",
            case: caseId,
            id: id("id"),
            original: id("original"),
            kind,
            qty,
            cash,
            inventory,
            date: dated("date"),
            amount,
            source: ctx,
          };
        },
      )
    : undefined;
  if (warningCount > warnings.length)
    warnings.push(
      `${warningCount - warnings.length} additional file warnings omitted.`,
    );
  return {
    shipped,
    receipts,
    ledgerItems,
    eventCount: ledger.rows.length,
    paid,
    warnings,
    unassignedReceipts,
  };
}
