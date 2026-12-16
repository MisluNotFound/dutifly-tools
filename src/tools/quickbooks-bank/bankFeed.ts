// Read only posted statement records. Older Web Connect files omit closing
// tags on scalar values, so do not require well-formed XML or resolve entities.
export function bankFeed(text: string) {
  const unescape = (v: string) =>
    v.replace(
      /&(amp|lt|gt|quot|apos);/gi,
      (_, k: string) =>
        ({ amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" })[
          k.toLowerCase()
        ]!,
    );
  const value = (s: string, tag: string) =>
    unescape(
      new RegExp("<" + tag + ">\\s*([^<\\r\\n]*)", "i").exec(s)?.[1]?.trim() ||
        "",
    );
  const statements = text.split(/<(?:CC)?STMTRS>/i).slice(1);
  const tables: string[][][] = [];
  for (const stmt of statements) {
    const rows = [
      [
        "Posting Date",
        "Description",
        "Amount",
        "Reference",
        "Memo",
        "Check Number",
        "Account",
        "Currency",
        "Type",
      ],
    ];
    const account = value(stmt, "ACCTID"),
      currency = value(stmt, "CURDEF");
    const transactions = stmt.split(/<STMTTRN>/i).slice(1);
    for (const raw of transactions) {
      const tr = raw.split(/<\/(?:STMTTRN|BANKTRANLIST)>/i, 1)[0];
      if (value(tr, "CORRECTFITID") || value(tr, "CORRECTACTION"))
        throw Error(
          "This feed contains bank corrections. Use the current posted statement CSV to avoid double counting.",
        );
      const date = value(tr, "DTPOSTED");
      rows.push([
        /^\d{8}/.test(date) ? date.slice(0, 8) : date,
        value(tr, "NAME"),
        value(tr, "TRNAMT"),
        value(tr, "FITID") || value(tr, "REFNUM"),
        value(tr, "MEMO"),
        value(tr, "CHECKNUM"),
        account,
        currency,
        value(tr, "TRNTYPE"),
      ]);
    }
    if (!account) for (const row of rows) row.splice(6, 1);
    if (rows.length > 1) tables.push(rows);
  }
  if (!tables.length)
    throw Error(
      "No posted bank or credit card transactions found. Choose a bank statement export with posted activity.",
    );
  return tables;
}
