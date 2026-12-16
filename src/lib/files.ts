import Papa from "papaparse";
import * as XLSX from "xlsx";
import { cleanCell, headerScore, type Sheet } from "../tools/three-way-match/schema";
export function sheet(name: string, grid: string[][], numeric?: string[][]): Sheet {
  const ranked = grid.slice(0, 20).map((r, i) => ({ i, ...headerScore(r) }));
  const header = ranked.filter((r) => r.hits >= 2)
    .sort((a, b) => b.score - a.score || a.i - b.i)[0]?.i ??
    grid.findIndex((r) => r.some(cleanCell));
  const values = (grid[header] || []).slice();
  while (values.length && !cleanCell(values.at(-1)!)) values.pop();
  const width = values.length;
  const headers = values.map(
    (s, i) => cleanCell(s) || `Column ${i + 1}`,
  );
  const entries = grid.map((r, i) => ({ r, i }))
    .filter(({ r, i }) => i > header && r.some(cleanCell));
  if (!headers.length || !entries.length)
    throw Error("The sheet needs a header row and at least one data row.");
  if (new Set(headers).size !== headers.length)
    throw Error(
      "Two columns have the same heading. Rename one in the source file.",
    );
  if (entries.some(({ r }) => r.slice(width).some(cleanCell) && r.slice(0, width).filter(cleanCell).length > 1 && !r.some((v) => /^(?:grand\s+)?total\b|^sub[\s-]?total\b|^sum\b/i.test(cleanCell(v)))))
    throw Error(
      "A row has more columns than the header. Check the delimiter or quote comma-separated amounts.",
    );
  return {
    name, headers, rows: entries.map(({ r }) => r),
    numericRows: numeric && entries.map(({ i }) => numeric[i] ?? []),
    rowNumbers: entries.map(({ i }) => i - header),
  };
}
export const parseCsv = (name: string, text: string) => {
  const input = text.replace(/^\uFEFF/, "");
  const delimiters = [",", "\t", ";", "|"];
  const options = delimiters.map((delimiter) => {
    const preview = Papa.parse<string[]>(input, { delimiter, preview: 20 });
    const score = Math.max(0, ...preview.data.map((r) => {
      const x = headerScore(r);
      return x.hits >= 2 ? x.score : 0;
    }));
    return { delimiter, score };
  }).sort((a, b) => b.score - a.score);
  const r = Papa.parse<string[]>(input, options[0].score
    ? { delimiter: options[0].delimiter }
    : { delimitersToGuess: delimiters });
  const e = r.errors.find((e) => e.code !== "UndetectableDelimiter");
  if (e) throw Error(e.message);
  return sheet(name, r.data);
};
export async function readFile(file: File): Promise<Sheet[]> {
  if (/\.csv$/i.test(file.name)) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const encoding = bytes[0] === 255 && bytes[1] === 254 ? "utf-16le" :
      bytes[0] === 254 && bytes[1] === 255 ? "utf-16be" : "utf-8";
    let text: string;
    try { text = new TextDecoder(encoding, { fatal: true }).decode(bytes); }
    catch { text = new TextDecoder("windows-1252").decode(bytes); }
    return [parseCsv(file.name, text)];
  }
  if (!/\.xlsx?$/i.test(file.name))
    throw Error("Choose a CSV, XLSX or XLS file.");
  const book = XLSX.read(await file.arrayBuffer(), {
    type: "array",
    cellDates: true,
    dateNF: "yyyy-mm-dd",
  });
  const sheets: Sheet[] = [];
  const errors: string[] = [];
  for (const name of book.SheetNames) {
    try {
      const grid = XLSX.utils.sheet_to_json<string[]>(book.Sheets[name], {
        header: 1,
        defval: "",
        raw: false,
        blankrows: true,
      });
      const raw = XLSX.utils
        .sheet_to_json<
          unknown[]
        >(book.Sheets[name], { header: 1, defval: "", raw: true, blankrows: true });
      sheets.push(sheet(`${file.name} · ${name}`, grid, raw.map((r) => r.map(String))));
    } catch (e) {
      errors.push(`${name}: ${(e as Error).message}`);
    }
  }
  if (!sheets.length) throw Error(errors.join("; ") || "No worksheets found.");
  return sheets;
}
export function download(name: string, data: BlobPart, type: string) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function saveTable(name: string, grid: (string | number | null)[][], excel = false) {
  if (excel) {
    const w = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(w, XLSX.utils.aoa_to_sheet(grid), "Report");
    download(
      name + ".xlsx",
      XLSX.write(w, { bookType: "xlsx", type: "array" }),
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
  } else
    download(
      name + ".csv",
      "\uFEFF" +
        Papa.unparse(grid, {
          // Allow plain negative numbers while still escaping spreadsheet formulas.
          escapeFormulae: /^(?!-\d+(?:\.\d+)?$)(?:\s*[=+\-@]|[\t\r])/,
        }),
      "text/csv;charset=utf-8",
    );
}

export function saveWorkbook(name: string, tabs: [string, string[][]][]) {
  const book = XLSX.utils.book_new();
  for (const [title, rows] of tabs)
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), title);
  download(
    name + ".xlsx",
    XLSX.write(book, { bookType: "xlsx", type: "array" }),
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  );
}
