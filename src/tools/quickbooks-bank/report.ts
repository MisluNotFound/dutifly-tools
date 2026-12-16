import * as XLSX from "xlsx";
import { dollars } from "../../lib/money";
import { names, difference, type Finding } from "./engine";
import { fields, labels, scopeName, type Prepared } from "./input";
type Cell = string | number;
export const sampleBank = [
  ["Posting Date", "Description", "Reference", "Amount"],
  ["11/16/2026", "Oak Street Print", "ACH-401", "-120.00"],
  ["11/16/2026", "Harbor Freight Co", "ACH-402", "-120.00"],
];
export const sampleBooks = [
  ["Maple Studio · Fictional example"],
  ["Transaction Detail by Account"],
  ["November 2026"],
  [],
  [
    "Date",
    "Transaction Type",
    "Num",
    "Name",
    "Memo/Description",
    "Amount",
    "Balance",
  ],
  [
    "11/16/2026",
    "Expense",
    "ACH-401",
    "Oak Street Print",
    "Print run",
    "-120.00",
    "880.00",
  ],
  [
    "11/16/2026",
    "Expense",
    "ACH-401",
    "Oak Street Print",
    "Bank feed",
    "-120.00",
    "760.00",
  ],
  ["Total for Checking", "", "", "", "", "-240.00"],
];
export function addSheet(
  book: XLSX.WorkBook,
  name: string,
  rows: Cell[][],
  filter = true,
) {
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws["!cols"] = Array.from(
    { length: Math.max(...rows.slice(0, 100).map((r) => r.length)) },
    (_, i) => ({
      wch: Math.min(
        65,
        Math.max(
          12,
          ...rows.slice(0, 100).map((r) => String(r[i] ?? "").length + 3),
        ),
      ),
    }),
  );
  if (filter && rows.length > 1) ws["!autofilter"] = { ref: ws["!ref"]! };
  XLSX.utils.book_append_sheet(book, ws, name);
}
const money = (n: bigint) =>
  String(Number(dollars(n)).toFixed(2)) === dollars(n)
    ? Number(dollars(n))
    : dollars(n);
export type Mark = { done: boolean; note: string };
export function reviewBook(
  bank: Prepared,
  books: Prepared,
  days: number,
  ccy: string,
  findings: Finding[],
  marks: Map<Finding, Mark>,
  prior: SavedMark[] = [],
) {
  const book = XLSX.utils.book_new();
  const issues = findings.filter((f) => f.kind !== "matched");
  const summary: Cell[][] = [
    ["QuickBooks bank review", ccy],
    ["Date tolerance (± days)", days],
    ["Investigate / verify", issues.filter((f) => f.kind !== "likely").length],
    [
      "Likely pairs for confirmation",
      issues.filter((f) => f.kind === "likely").length,
    ],
    ["Payouts to verify", issues.filter((f) => f.kind === "batch").length],
    ["Timing checks", issues.filter((f) => f.kind === "timing").length],
    [
      "Reviewed groups including confirmations",
      issues.filter((f) => marks.get(f)?.done).length,
    ],
    ["Matched pairs", findings.length - issues.length],
    ["Invalid source rows", bank.invalid.length + books.invalid.length],
    ["Net difference · bank minus QuickBooks", money(bank.net - books.net)],
    ["Scope", "Valid rows only. Check input issues before editing your books."],
    [
      "Possible extra amount",
      "Absolute amount × possible extra count. Verify the full group.",
    ],
    [],
    [
      "Input",
      "File",
      "Sheet",
      "Account",
      "Start",
      "End",
      "Rows",
      "Net",
      "Invalid",
      "Other accounts",
      "Report labels / totals",
      "Date order",
      "Reverse sign",
      "Header row",
    ],
  ];
  const detail: Cell[][] = [
    [
      "Group",
      "Finding",
      "Reviewed",
      "Notes",
      "Source",
      "Row",
      "Date",
      "Amount (" + ccy + ")",
      "Payee / description",
      "Memo",
      "Reference",
      "Account",
      "Reason",
      "Next step",
    ],
  ];
  const matched: Cell[][] = [detail[0]];
  const rowList = (lines: Prepared["valid"]) =>
    lines.length > 1000
      ? lines.length + " rows · see Evidence"
      : lines.map((l) => l.row).join(", ");
  const values = (
    lines: Prepared["valid"],
    field: "date" | "account" | "name",
  ) => {
    const list = [...new Set(lines.map((l) => l[field]).filter(Boolean))];
    const value = list.join(" · ");
    return value.length > 1000 ? list.length + " values · see Evidence" : value;
  };
  const review: Cell[][] = [
    [
      "Group",
      "Finding",
      "Reviewed",
      "Notes",
      "Bank rows",
      "QuickBooks rows",
      "Bank net",
      "QuickBooks net",
      "Possible extra count",
      "Possible extra amount",
      "Reason",
      "Next step",
      "Amount mismatch (absolute)",
      "Statement merchant",
      "QuickBooks payee",
      "Statement date",
      "QuickBooks date",
      "Statement account / card",
    ],
  ];
  const likely: Cell[][] = [review[0]];
  const bad: Cell[][] = [["Source", "Row", "Issue", "Source fields →"]];
  for (const p of [bank, books]) {
    const c = p.config,
      g = c.grid,
      side = p === bank ? "Bank" : "QuickBooks";
    summary.push([
      side,
      g.file,
      g.sheet,
      scopeName(p) || "Single account assumed",
      p.first,
      p.last!,
      p.valid.length,
      money(p.net),
      p.invalid.length,
      p.excluded,
      p.skipped,
      c.dmy ? "DMY" : "MDY",
      c.flip ? "Yes" : "No",
      g.synthetic ? "None" : g.header + 1,
    ]);
    for (const l of p.invalid) bad.push([side, l.row, l.why, ...l.raw]);
  }
  summary.push([], ["Mapping", "Bank", "QuickBooks"]);
  for (const f of fields)
    summary.push([
      labels[f],
      ...[bank, books].map(({ config: c }) =>
        (c.split ? ["amount", "direction"] : ["out", "in"]).includes(f)
          ? ""
          : (c.grid.rows[c.grid.header][c.map[f]] ?? ""),
      ),
    ]);
  findings.forEach((f, i) => {
    const mark = marks.get(f);
    const key = [
      i + 1,
      names[f.kind],
      mark?.done ? "Yes" : "No",
      mark?.note ?? "",
    ];
    const amt = (f.bank[0] ?? f.books[0]).cents;
    if (f.kind !== "matched")
      (f.kind === "likely" ? likely : review).push([
        ...key,
        rowList(f.bank),
        rowList(f.books),
        money(f.bank.reduce((n, l) => n + l.cents, 0n)),
        money(f.books.reduce((n, l) => n + l.cents, 0n)),
        f.extra,
        f.extra ? money(BigInt(f.extra) * (amt < 0n ? -amt : amt)) : "",
        f.why,
        f.action,
        f.kind === "amount" ? money(difference(f)) : "",
        values(f.bank, "name"),
        values(f.books, "name"),
        values(f.bank, "date"),
        values(f.books, "date"),
        values(f.bank, "account"),
      ]);
    for (const side of ["bank", "books"] as const)
      for (const l of f[side]) {
        (f.kind === "matched" ? matched : detail).push([
          ...key,
          side === "bank" ? "Bank" : "QuickBooks",
          l.row,
          l.date,
          money(l.cents),
          l.name,
          l.memo,
          l.ref,
          l.account,
          f.why,
          f.action,
        ]);
      }
  });
  addSheet(book, "Review", review);
  if (likely.length > 1) addSheet(book, "Likely matches", likely);
  if (prior.length)
    addSheet(book, "Prior review", [
      ["Original group", "Was reviewed", "Note", "Status"],
      ...prior.map((m) => [
        m.group,
        m.done ? "Yes" : "No",
        m.note,
        "Scope or grouping changed · verify again",
      ]),
    ]);
  addSheet(book, "Evidence", detail);
  addSheet(book, "Summary", summary, false);
  addSheet(book, "Input issues", bad);
  addSheet(book, "Matched", matched);
  for (const p of [bank, books]) {
    const g = p.config.grid;
    addSheet(book, p === bank ? "Bank source" : "QuickBooks source", [
      ["Row", ...g.rows[g.header]],
      ...p.valid.map((l) => [l.row, ...l.raw]),
    ]);
  }
  return book;
}

export type SavedMark = Mark & { group: string };
export function groupId(f: Finding, bank: Prepared, books: Prepared) {
  return JSON.stringify([
    f.kind,
    ...([bank, books] as const).map((p, i) => [
      p.config.grid.sheet,
      ...(i ? f.books : f.bank).map((l) => [
        l.row,
        l.date,
        l.cents.toString(),
        l.account,
      ]),
    ]),
  ]);
}
export function groupLabel(f: Finding, bank: Prepared, books: Prepared) {
  return [
    names[f.kind],
    ...[bank, books].map((p, i) =>
      [
        i ? "QuickBooks" : "Bank",
        p.config.grid.sheet,
        (i ? f.books : f.bank).map((l) => l.row).join(", ") || "—",
      ].join(" "),
    ),
  ]
    .join(" · ")
    .slice(0, 30000);
}
export function forExcel(book: XLSX.WorkBook, tab: string) {
  const data = XLSX.utils.sheet_to_json<Cell[]>(book.Sheets[tab], {
    header: 1,
    defval: "",
  });
  return data
    .map((row) =>
      row
        .map((value) => {
          if (typeof value === "number") return String(value);
          const text = value.replace(/[\r\n\t]+/g, " ");
          return /^\s*[=+@-]|^0\d+$|^\d{15,}$/.test(text) ? "'" + text : text;
        })
        .join("\t"),
    )
    .join("\n");
}
