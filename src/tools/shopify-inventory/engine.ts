import Papa from "papaparse";
import { cell, extraCells, shopColumns, warehouseMapIssue, type Grid, type WhMap } from "./input";

export type Item = {
  row: number; handle: string; options: [string, string, string]; sku: string;
  location: string; current: string; draft: string; key: string; variant: string; error: string;
};
export type ResultRow = {
  item?: Item; sku: string; location: string; from: string; proposed: string;
  status: "blocked" | "ready" | "unchanged"; reason: string; source: string;
};
export type VerificationRow = {
  plan: ResultRow; observed: string; status: "matched" | "different" | "missing" | "unreadable"; reason: string; fresh?: Item;
};
export type Warehouse = { grid: Grid; map: WhMap; locations: ReadonlyMap<string, string> };
const limit = 2_147_483_647;
// Use strings for identity columns. Leading zeros and option text are meaningful.
const unsafeIdentity = /^[\s\uFEFF]*[=+@\-]|[\x00-\x1f\x7f]/;
const keyOf = (...values: string[]) => JSON.stringify(values);
export const locKey = (s: string) => s.toLowerCase();
export function quantity(s: string): number | undefined {
  const x = s.trim();
  if (!/^[+-]?\d+$/.test(x)) return undefined;
  const n = Number(x);
  return Number.isSafeInteger(n) && n >= -limit - 1 && n <= limit ? n : undefined;
}
function validCurrent(s: string) { return s === "Not stocked" || quantity(s) !== undefined; }
function canon(s: string) {
  const n = quantity(s);
  return n === undefined ? s : String(n);
}

export function shopItems(g: Grid): Item[] {
  const c = shopColumns(g);
  return g.rows.map((r) => {
    const handle = cell(r, c.handle), location = cell(r, c.location);
    const options: Item["options"] = [cell(r, c.o1), cell(r, c.o2), cell(r, c.o3)];
    const errors = [];
    if (!/^[a-z0-9][a-z0-9-]*$/i.test(handle)) errors.push("Missing or invalid Handle.");
    if (!options[0].trim() || (options[2] && !options[1].trim())) errors.push("Incomplete variant options. Keep the original Shopify option values.");
    if (!location.trim() || location !== location.trim()) errors.push("Missing location or extra spaces around the location name.");
    if ([location, ...options].some((x) => unsafeIdentity.test(x))) errors.push("An identity field looks like a spreadsheet formula or contains a control character. Re-export it from Shopify.");
    if (extraCells(r)) errors.push(`Row ${r.number} has extra columns.`);
    const variant = keyOf(handle.toLowerCase(), ...options);
    return { row: r.number, handle, options, sku: cell(r, c.sku).trim(), location,
      current: cell(r, c.current).trim(), draft: cell(r, c.next).trim(), key: keyOf(variant, locKey(location)), variant,
      error: errors.join(" ") };
  });
}
function indexItems(items: Item[]) {
  const byKey = new Map<string, Item[]>();
  for (const item of items) {
    let list = byKey.get(item.key);
    if (!list) byKey.set(item.key, list = []);
    list.push(item);
  }
  return byKey;
}
export function availableLocations(items: Item[]) {
  return [...new Map(items.filter((i) => i.location && !unsafeIdentity.test(i.location) && i.location === i.location.trim())
    .map((i) => [locKey(i.location), i.location])).values()].sort();
}
export function warehouseLocations(g: Grid, map: WhMap) {
  return [...new Set(g.rows.map((r) => cell(r, map.location).trim()).filter(Boolean))].sort();
}
function planRow(item: Item, status: ResultRow["status"], reason: string, proposed = item.draft, source = `Shopify row ${item.row}`): ResultRow {
  return { item, sku: item.sku || item.handle, location: item.location, from: item.current, proposed, status, reason, source };
}
function applyTarget(item: Item, target: string, problem = "", origin?: string): ResultRow {
  const issue = item.error || problem;
  if (issue) return planRow(item, "blocked", issue, target, origin);
  if (!validCurrent(item.current)) return planRow(item, "blocked",
    `Row ${item.row}: On hand (current) ${item.current ? `has "${item.current}"` : "is blank"}. Re-export All states.`, target, origin);
  if (!target) return planRow(item, "unchanged", "No change requested.", target, origin);
  if (quantity(target) === undefined) return planRow(item, "blocked", `Row ${item.row} has "${target}" — enter a whole number.`, target, origin);
  if (canon(item.current) === canon(target))
    return planRow(item, "unchanged", "The target equals the quantity in the Shopify export.", canon(target), origin);
  return planRow(item, "ready", item.current === "Not stocked" ? "Set an on-hand quantity at this location." : "Ready for the update CSV.", canon(target), origin);
}

export function preflight(items: Item[], warehouse?: Warehouse): ResultRow[] {
  const byKey = indexItems(items);
  const duplicate = (i: Item) => byKey.get(i.key)!.length > 1 ? "Duplicate Shopify variant and location. Keep one row per variant per location." : "";
  if (!warehouse) return items.map((i) => applyTarget(i, i.draft, duplicate(i)));
  const { grid, map, locations } = warehouse;
  const problem = warehouseMapIssue(map);
  if (problem) throw Error(problem);
  const bySku = new Map<string, Map<string, Map<string, Item>>>();
  for (const i of items) {
    if (!i.sku) continue;
    let variants = bySku.get(i.sku);
    if (!variants) bySku.set(i.sku, variants = new Map());
    let rows = variants.get(i.variant);
    if (!rows) variants.set(i.variant, rows = new Map());
    rows.set(locKey(i.location), i);
  }
  const locs = new Map(availableLocations(items).map((l) => [locKey(l), l]));
  type Group = { item: Item; n: bigint; count: number; bins: Set<string>; issue: string; first: number; last: number; missingBin: boolean };
  const groups = new Map<string, Group>();
  const unmatched: ResultRow[] = [];
  for (const r of grid.rows) {
    const sku = cell(r, map.sku).trim(), rawLocation = cell(r, map.location).trim(),
      qty = (r.rawNumbers?.[map.qty] ?? cell(r, map.qty)).trim(), bin = cell(r, map.bin).trim();
    const resolved = locations.get(rawLocation) ?? locs.get(locKey(rawLocation));
    const variants = bySku.get(sku);
    const reason = !sku ? "Missing warehouse SKU." : !rawLocation ? "Missing warehouse location." :
      !resolved || !locs.has(locKey(resolved)) ? "Location not found in Shopify. Map the warehouse location to an exported Shopify location." :
      !variants ? "SKU not found in the Shopify export. Keep leading zeros and check the case." :
      variants.size > 1 ? "This SKU belongs to more than one Shopify variant. Use unique SKUs before matching by warehouse SKU." : "";
    const item = reason ? undefined : variants?.values().next().value?.get(locKey(resolved!));
    if (!item) {
      unmatched.push({ sku, location: rawLocation, from: "", proposed: qty, status: "blocked", source: `Warehouse row ${r.number}`,
        reason: reason || "No Shopify row exists for this SKU at the mapped location. Re-export or check where the variant is stocked." });
      continue;
    }
    let g = groups.get(item.key);
    if (!g) groups.set(item.key, g = { item, n: 0n, count: 0, bins: new Set(), issue: "", first: r.number, last: r.number, missingBin: false });
    g.count++;
    g.last = r.number;
    if (!bin) g.missingBin = true;
    if (bin && g.bins.has(bin.toLowerCase())) g.issue ||= "Duplicate bin for the same SKU and location. Remove repeated counts before importing.";
    if (bin) g.bins.add(bin.toLowerCase());
    if (g.count > 1 && g.missingBin) g.issue ||= "Several rows target this SKU and location. Map a distinct bin for each row before summing them.";
    const n = quantity(qty);
    if (extraCells(r)) g.issue ||= `Row ${r.number} has extra columns.`;
    else if (!qty) g.issue ||= `Row ${r.number} is blank.`;
    else if (n === undefined) g.issue ||= `Row ${r.number} has "${qty}" — enter a whole number.`;
    else g.n += BigInt(n);
  }
  return [...items.map((item) => {
    const g = groups.get(item.key);
    const problem = duplicate(item);
    if (!g) {
      const skipped = (bySku.get(item.sku)?.size ?? 0) > 1
        ? `Duplicate SKU "${item.sku}" — skipped until SKUs are unique` : "";
      if (item.draft && !problem && !item.error) return planRow(item, "blocked", skipped || "No warehouse count for this draft update. Remove the warehouse file to check manually entered targets.");
      const result = applyTarget(item, "", problem);
      if (result.status === "unchanged") result.reason = skipped || "No warehouse count for this row.";
      return result;
    }
    const origin = `Shopify row ${item.row} · ${g.count === 1 ? `warehouse row ${g.first}` : `${g.count} warehouse rows (first ${g.first}, last ${g.last})`}`;
    const target = g.n.toString();
    const conflict = item.draft && canon(item.draft) !== target ? "The warehouse target disagrees with the existing On hand (new) value. Start from an unedited Shopify export or resolve the difference." : "";
    const result = applyTarget(item, g.issue ? "" : target, problem || g.issue || conflict, origin);
    if (result.status === "ready" && g.count > 1) result.reason = `Combined ${g.count} distinct warehouse bins.`;
    return result;
  }), ...unmatched];
}

export function verify(plan: ResultRow[], fresh: Item[]): VerificationRow[] {
  const byKey = indexItems(fresh);
  return plan.filter((r) => r.status === "ready" && r.item).map((r) => {
    const found = byKey.get(r.item!.key);
    if (!found) return { plan: r, observed: "", status: "missing", reason: "Variant and location are missing from the fresh export. Check its scope." };
    if (found.length !== 1 || found[0].error || !validCurrent(found[0].current))
      return { plan: r, observed: "", status: "unreadable", reason: "The fresh export has duplicate or invalid rows for this variant and location." };
    const observed = canon(found[0].current);
    return observed === r.proposed ? { plan: r, observed, status: "matched", reason: "Fresh on-hand equals the expected quantity." } :
      { plan: r, observed, fresh: found[0], status: "different", reason: observed === canon(r.from) ?
        "Still at the original quantity. Check the Shopify import email and inventory history." :
        "Fresh on-hand differs from the target. Check the import email and any stock movements since export." };
  });
}

export function retryRows(checks: VerificationRow[]) {
  return checks.flatMap(({ status, fresh, plan }) =>
    status === "different" && fresh ? [applyTarget(fresh, plan.proposed)] : []);
}

export function updateGrid(rows: ResultRow[]) {
  const header = ["Handle", "Option1 Value", "Option2 Value", "Option3 Value", "Location", "On hand (current)", "On hand (new)"];
  // Deliberately omit unrelated editable fields (e.g. Bin name, HS Code and COO).
  return [header, ...rows.flatMap((r) => r.status === "ready" && r.item ?
    [[r.item.handle, ...r.item.options, r.item.location, canon(r.from), r.proposed]] : [])];
}
export function importCsv(rows: ResultRow[]) {
  return Papa.unparse(updateGrid(rows));
}
export function auditCsv(rows: ResultRow[], checks?: VerificationRow[]) {
  return Papa.unparse(checks ? [["Result", "Handle", "Options", "SKU", "Location", "Original", "Expected", "Observed", "Reason", "Source"],
    ...checks.map(({ plan, status, observed, reason }) =>
      [status, plan.item?.handle ?? "", plan.item?.options.filter(Boolean).join(" / ") ?? "", plan.sku, plan.location, plan.from, plan.proposed, observed, reason, plan.source])] :
    [["Status", "Handle", "Options", "SKU", "Location", "Original", "Target", "Reason", "Source"],
      ...rows.map((r) => [r.status, r.item?.handle ?? "", r.item?.options.filter(Boolean).join(" / ") ?? "", r.sku, r.location, r.from, r.proposed, r.reason, r.source])],
  { escapeFormulae: /^(?!-\d+$)(?:\s*[=+\-@]|[\t\r])/ });
}
