import Papa from "papaparse";

export const MAX_ROWS = 120_000;
export const MAX_BYTES = 15_000_000;
export type GridRow = { cells: string[]; number: number; width: number; rawNumbers?: Record<number, string> };
export type Grid = { name: string; headers: string[]; rows: GridRow[] };
export const heading = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");
const warehouseHeading = (s: string) => heading(s).replace(/[^a-z0-9]/g, "");
const optionHeading = (s: string) => heading(s).replace(/^option\s+([123])/, "option$1");

export function makeGrid(name: string, data: string[][], numeric?: unknown[][]): Grid {
  const head = data.findIndex((row) => row.some((v) => v.trim()));
  if (head < 0) throw Error("This file is empty.");
  const headers = data[head].map((v) => v.replace(/^\uFEFF/, "").trim());
  while (headers.length && !headers.at(-1)) headers.pop();
  if (headers.length < 2 || headers.length > 200)
    throw Error("Expected a table with 2–200 columns. Check the delimiter and header row.");
  if (new Set(headers.map(optionHeading)).size !== headers.length)
    throw Error("Two columns have the same header. Rename one in the source file.");
  const rows = data.flatMap((cells, i) => i > head && cells.some((v) => v.trim())
    ? [{ cells, number: i + 1, width: headers.length, rawNumbers: numeric && Object.fromEntries(
      (numeric[i] ?? []).flatMap((v, j) => typeof v === "number" ? [[j, String(v)]] : [])) }] : []);
  if (!rows.length) throw Error("This file has a header but no inventory rows.");
  if (rows.length > MAX_ROWS) throw Error("This file has more than 120,000 rows. Split it into smaller batches.");
  return { name, headers, rows };
}

export function parseInventoryCsv(name: string, text: string): Grid {
  const parsed = Papa.parse<string[]>(text.replace(/^\uFEFF/, ""), {
    delimitersToGuess: [",", "\t", ";"],
  });
  const error = parsed.errors.find((e) => e.code !== "UndetectableDelimiter");
  if (error) throw Error(`Could not read the CSV: ${error.message}`);
  return makeGrid(name, parsed.data);
}

export async function readInventoryFile(file: File, shopify: boolean): Promise<Grid[]> {
  if (file.size > MAX_BYTES) throw Error("Choose a file no larger than 15 MB.");
  if (/\.csv$/i.test(file.name)) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const enc = bytes[0] === 255 && bytes[1] === 254 ? "utf-16le" :
      bytes[0] === 254 && bytes[1] === 255 ? "utf-16be" : "utf-8";
    let text: string;
    try { text = new TextDecoder(enc, { fatal: true }).decode(bytes); }
    catch { throw Error("Save the CSV as UTF-8, then try again."); }
    return [parseInventoryCsv(file.name, text)];
  }
  if (shopify || !/\.xlsx$/i.test(file.name))
    throw Error(shopify ? "Choose a Shopify CSV export." : "Choose a CSV or XLSX file.");
  const XLSX = await import("xlsx");
  const book = XLSX.read(await file.arrayBuffer(), { type: "array", sheetRows: MAX_ROWS + 2 });
  const sheets: Grid[] = [], errors: string[] = [];
  for (const name of book.SheetNames) {
    try {
      const sheet = book.Sheets[name];
      if (sheet["!fullref"] && XLSX.utils.decode_range(sheet["!fullref"]).e.r > MAX_ROWS)
        throw Error("Worksheet exceeds 120,000 rows. Split it into smaller batches.");
      if (sheet["!ref"] && XLSX.utils.decode_range(sheet["!ref"]).e.c >= 200)
        throw Error("Worksheet exceeds 200 columns.");
      // Preserve displayed SKU padding; reject non-integer on-hand cells in the engine.
      const grid = XLSX.utils.sheet_to_json<string[]>(sheet, {
        header: 1, raw: false, defval: "", blankrows: true,
      });
      const raw = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: true, blankrows: true });
      sheets.push(makeGrid(`${file.name} · ${name}`, grid, raw));
    } catch (e) { errors.push(`${name}: ${(e as Error).message}`); }
  }
  if (!sheets.length) throw Error(errors[0] || "No inventory worksheets found.");
  return sheets;
}

export function shopColumns(g: Grid) {
  const h = g.headers.map(optionHeading);
  const c = {
    handle: h.indexOf("handle"), o1: h.indexOf("option1 value"), o2: h.indexOf("option2 value"),
    o3: h.indexOf("option3 value"), sku: h.indexOf("sku"), location: h.indexOf("location"),
    current: h.indexOf("on hand (current)"), next: h.indexOf("on hand (new)"),
  };
  const missing = ([ ["Handle", c.handle], ["Option1 Value", c.o1], ["Location", c.location],
    ["On hand (current)", c.current], ["On hand (new)", c.next] ] as const)
    .filter(([, i]) => i < 0).map(([name]) => name);
  if (missing.length) throw Error(`Use Shopify Inventory → Export → All states. Missing: ${missing.join(", ")}. The Available and product CSV formats are not supported.`);
  return c;
}

export const whLabels = {
  sku: "Warehouse SKU", location: "Warehouse location", qty: "Warehouse on-hand quantity", bin: "Warehouse bin (optional)",
} as const;
export type WhField = keyof typeof whLabels;
export type WhMap = Record<WhField, number>;
const aliases: Record<WhField, string[]> = {
  sku: ["sku", "variantsku", "itemsku", "itemcode", "itemnumber", "productsku"],
  location: ["shopifylocation", "location", "locationname", "warehouse", "warehousename", "store", "site"],
  qty: ["onhand", "onhandqty", "qtyonhand", "onhandquantity", "quantityonhand", "countedquantity", "countedqty", "physicalcount", "newonhand"],
  bin: ["bin", "binname", "bincode", "binlocation", "storagebin", "shelf"],
};
export function autoWarehouse(g: Grid): WhMap {
  const headers = g.headers.map(warehouseHeading);
  return Object.fromEntries(Object.entries(aliases).map(([k, names]) => {
    const matches = headers.flatMap((header, i) => names.includes(header) ? [i] : []);
    return [k, matches.length === 1 ? matches[0] : -1];
  })) as WhMap;
}
export function warehouseMapIssue(map: WhMap): string {
  if ([map.sku, map.location, map.qty].some((i) => i < 0))
    return "Map an SKU, location, and physical on-hand quantity column to continue.";
  const columns = Object.values(map).filter((i) => i >= 0);
  if (new Set(columns).size !== columns.length) return "Use a different column for each warehouse field.";
  return "";
}
export function cell(r: GridRow, i: number): string { return i < 0 ? "" : r.cells[i] ?? ""; }
export function extraCells(r: GridRow): boolean { return r.cells.slice(r.width).some((v) => v.trim() !== ""); }
