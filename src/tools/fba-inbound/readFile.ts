import * as XLSX from "xlsx";
import { textSheet, type Sheet } from "./input";

export async function readSheets(file: File): Promise<Sheet[]> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (/\.(csv|tsv|txt)$/i.test(file.name)) {
    const encoding =
      bytes[0] === 255 && bytes[1] === 254
        ? "utf-16le"
        : bytes[0] === 254 && bytes[1] === 255
          ? "utf-16be"
          : "utf-8";
    let text: string;
    try {
      text = new TextDecoder(encoding, { fatal: true }).decode(bytes);
    } catch {
      text = new TextDecoder("windows-1252").decode(bytes);
    }
    return [textSheet(file.name, text)];
  }
  if (!/\.xlsx?$/i.test(file.name))
    throw Error("Choose a CSV, TSV, TXT, XLSX or XLS file.");
  const book = XLSX.read(bytes, {
    type: "array",
    dateNF: "yyyy-mm-dd",
    sheetRows: 200_002,
  });
  const sheets = book.SheetNames.flatMap((name): Sheet[] => {
    const w = book.Sheets[name];
    if (!w["!ref"]) return [];
    const range = XLSX.utils.decode_range(w["!fullref"] || w["!ref"]);
    if (range.e.r - range.s.r > 200_000 || range.e.c - range.s.c > 255)
      return [];
    const grid = XLSX.utils.sheet_to_json<string[]>(w, {
      header: 1,
      defval: "",
      raw: false,
      blankrows: true,
    });
    const raw = XLSX.utils
      .sheet_to_json<
        unknown[]
      >(w, { header: 1, defval: "", raw: true, blankrows: true })
      .map((r) => r.map((v) => (typeof v === "number" ? String(v) : "")));
    return [{ name: `${file.name} · ${name}`, grid, raw }];
  });
  if (!sheets.length)
    throw Error(
      `${file.name}: no usable worksheets (limit: 200,000 rows or 256 columns per sheet).`,
    );
  return sheets;
}
