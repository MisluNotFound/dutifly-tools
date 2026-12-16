import { bankFeed } from "./bankFeed";
import Papa from "papaparse";
import * as XLSX from "xlsx";
import { dateValue, dayFirst } from "../../lib/dates";
import { abs, fixedSigned } from "../../lib/money";

export type Side = "bank" | "books";
export const labels = {
  date: "Posting date",
  amount: "Signed amount",
  out: "Money out",
  in: "Money in",
  name: "Payee / description",
  memo: "Memo",
  ref: "Reference / number",
  type: "Transaction type",
  code: "Check / invoice / batch ID",
  account: "Source account",
  currency: "Currency",
  direction: "Debit / credit indicator",
};
export type Field = keyof typeof labels;
export const fields = Object.keys(labels) as Field[];
type Mapping = Record<Field, number>;
const aliases: Record<Field, string[]> = {
  type: ["transactiontype", "txntype", "type", "交易类型", "交易类别", "类型"],
  code: [
    "checknumber",
    "checkno",
    "checknum",
    "checkorslip",
    "checkorslipnumber",
    "chequenumber",
    "batchid",
    "batchnumber",
    "payoutid",
    "settlementid",
    "invoicenumber",
    "invoiceno",
    "invoice",
    "支票号",
    "发票号",
    "批次号",
  ],
  date: [
    "入账日期",
    "记账日期",
    "交易日期",
    "过账日期",
    "交易时间",
    "日期",
    "postedondate",
    "dateoftransaction",
    "transactiondatetime",
    "postingdate",
    "posteddate",
    "posted",
    "postedon",
    "bookdate",
    "bookingdate",
    "transdt",
    "transactiondateposted",
    "dateposted",
    "postdate",
    "transactiondate",
    "date",
    "transdate",
    "valuedate",
    "effectivedate",
    "txndate",
    "cleareddate",
  ],
  amount: [
    "交易金额",
    "金额",
    "发生额",
    "本币金额",
    "收支金额",
    "amountinaccountcurrency",
    "transactionamt",
    "net",
    "amountinlocalcurrency",
    "amount",
    "transactionamount",
    "signedamount",
    "netamount",
    "amt",
    "amountusd",
    "amountinusd",
    "transactionamountusd",
    "amountcad",
    "amountgbp",
    "amounteur",
    "usdamount",
    "value",
  ],
  out: [
    "支出",
    "支出金额",
    "付款金额",
    "借方发生额",
    "借方金额",
    "借方",
    "withdrawalamt",
    "debitamt",
    "paymentsout",
    "debitusd",
    "withdrawal",
    "withdrawals",
    "moneyout",
    "payment",
    "payments",
    "charge",
    "charges",
    "debit",
    "debitamount",
    "paidout",
    "spent",
    "outflow",
    "debits",
    "withdrawalamount",
  ],
  in: [
    "收入",
    "收入金额",
    "收款金额",
    "贷方发生额",
    "贷方金额",
    "贷方",
    "depositamt",
    "creditamt",
    "paymentsin",
    "creditusd",
    "deposit",
    "deposits",
    "moneyin",
    "credit",
    "creditamount",
    "paidin",
    "received",
    "inflow",
    "credits",
    "depositamount",
  ],
  name: [
    "交易对方",
    "对方户名",
    "商户名称",
    "收款人",
    "付款人",
    "名称",
    "摘要",
    "描述",
    "payeeorpayer",
    "payeename",
    "vendor",
    "customer",
    "banktext",
    "transactiondetails",
    "payee",
    "name",
    "description",
    "transactiondescription",
    "merchant",
    "merchantname",
    "details",
    "bankdescription",
    "payorpayee",
    "originaldescription",
    "narrative",
    "payeeaccount",
  ],
  memo: [
    "备注",
    "附言",
    "用途",
    "备忘录",
    "交易摘要",
    "摘要",
    "memodesc",
    "bankdetail",
    "bankdetails",
    "additionalinformation",
    "memodescription",
    "memo",
    "bankmemo",
    "note",
    "notes",
    "extendeddescription",
  ],
  ref: [
    "交易流水号",
    "银行流水号",
    "流水号",
    "参考号",
    "凭证号",
    "单据号",
    "编号",
    "bankreference",
    "bankref",
    "banktransactionid",
    "transactionreference",
    "traceid",
    "tracenumber",
    "referencenum",
    "docnum",
    "documentnumber",
    "reference",
    "referenceno",
    "referencenumber",
    "referenceid",
    "refno",
    "refnumber",
    "checknum",
    "ref",
    "checknumber",
    "checkno",
    "check",
    "checkorslip",
    "checkorslipnumber",
    "checkorrefno",
    "chequenumber",
    "num",
    "no",
    "transactionid",
    "transactionnumber",
    "id",
  ],
  account: [
    "本方账号",
    "本方账户",
    "账户名称",
    "银行账号",
    "账号",
    "账户",
    "bankaccountnumber",
    "bankaccountname",
    "cardending",
    "bankaccount",
    "accountnumber",
    "accountno",
    "accountnum",
    "bankaccountnumber",
    "accountname",
    "distributionaccount",
    "accountfullname",
    "account",
    "cardno",
    "cardnumber",
    "card",
    "last4",
    "cardlast4",
    "卡号",
    "信用卡号",
    "accountid",
  ],
  currency: [
    "币种",
    "货币",
    "currency",
    "currencycode",
    "transactioncurrency",
    "ccy",
  ],
  direction: [
    "借贷标志",
    "收支方向",
    "收支",
    "借贷方向",
    "transactiondirection",
    "debitcredit",
    "creditdebit",
    "drcr",
    "crdr",
    "debitcreditindicator",
    "creditdebitindicator",
    "direction",
  ],
};
const key = (s: string) =>
  s.toLowerCase().replace(/[^a-z0-9\u3400-\u9fff]/g, "");
export type Grid = {
  file: string;
  sheet: string;
  rows: string[][];
  header: number;
  synthetic?: boolean;
  skippedSheets?: string[];
};
export type Config = {
  combine?: boolean;
  grid: Grid;
  map: Mapping;
  split: boolean;
  flip: boolean;
  dmy: boolean;
  account: string;
};
export type Line = {
  row: number;
  raw: string[];
  account: string;
  ccy: string;
  name: string;
  memo: string;
  ref: string;
  type: string;
  code: string;
  codeType: string;
  sourceRef: string;
  refType: string;
  date: string;
  day: number;
  cents: bigint;
};
export type Invalid = { row: number; raw: string[]; why: string };
export const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
export function mapping(headers: string[], side: Side) {
  const keys = headers.map((v) =>
    key(v).replace(
      /^(交易金额|金额|支出金额|收入金额|借方发生额|贷方发生额)(?:元|人民币|美元|usd|cny)$/,
      "$1",
    ),
  );
  const map = {} as Mapping;
  for (const f of fields)
    map[f] = aliases[f].map((s) => keys.indexOf(s)).find((n) => n >= 0) ?? -1;
  if (map.code === map.ref) map.code = -1;
  if (map.name === map.memo) map.memo = -1;

  // In a register the Account column commonly identifies the other side of the entry.
  if (
    side === "books" &&
    keys[map.account] === "account" &&
    (keys.includes("reconciliationstatus") ||
      keys.includes("reconcilestatus") ||
      (keys.includes("balance") && map.out >= 0 && map.in >= 0))
  )
    map.account = -1;
  if (
    keys.some((k) => /^charges?$/.test(k)) &&
    keys.some((k) => /^payments?$/.test(k)) &&
    !keys.includes("deposit")
  ) {
    map.out = keys.findIndex((k) => /^charges?$/.test(k));
    map.in = keys.findIndex((k) => /^payments?$/.test(k));
  }
  return map;
}
function headerRank(row: string[]) {
  const m = mapping(row, "bank");
  return (
    Number(m.date >= 0) * 5 +
    Number(m.amount >= 0 || m.out >= 0 || m.in >= 0) * 5 +
    Number(m.name >= 0) +
    Number(m.ref >= 0) +
    Number(m.memo >= 0)
  );
}
function bestHeader(rows: string[][]) {
  return rows.slice(0, 60).reduce(
    (best, r, i) => (headerRank(r) > headerRank(rows[best]) ? i : best),
    Math.max(
      0,
      rows.findIndex((r) => r.filter(Boolean).length >= 2),
    ),
  );
}
export function grid(file: string, sheet: string, rows: string[][]): Grid {
  if (rows.length > 50000 || rows.some((r) => r.length > 256))
    throw Error("Choose a shorter period (up to 50,000 rows and 256 columns).");
  if (rows.filter((r) => r.some(Boolean)).length < 2)
    throw Error(
      "Choose a transaction export with a header and at least one transaction.",
    );
  return { file, sheet, rows, header: bestHeader(rows) };
}
export function csvGrid(file: string, text: string): Grid {
  const input = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const ranked = [",", "\t", ";", "|"]
    .map((delimiter) => {
      const { data } = Papa.parse<string[]>(input, { delimiter, preview: 60 });
      const r = data[bestHeader(data)] ?? [];
      return {
        delimiter,
        rank: headerRank(r) * 1000 + Math.min(r.length, 256),
      };
    })
    .sort((a, b) => b.rank - a.rank);
  const { data, errors } = Papa.parse<string[]>(input, {
    delimiter: ranked[0].delimiter,
  });
  if (errors.length)
    throw Error(
      "Check the CSV quotation marks near row " +
        ((errors[0].row ?? 0) + 1) +
        ".",
    );
  if (!data.some((r) => r.length > 1))
    throw Error(
      "No columns found. Export the transactions as a CSV or Excel file.",
    );
  const rows = data.map((r) => r.map((v) => v.trim()));
  // Headerless bank exports can start on the very first row. Keep that row and
  // only name fields for layouts whose first row has a date and a valid amount.
  const first = rows.find((r) => r.some(Boolean));
  if (
    first &&
    /^\d{1,4}[./-]\d{1,2}[./-]\d{1,4}$/.test(first[0]) &&
    headerRank(rows[bestHeader(rows)]) < 10
  ) {
    const numeric = (s: string) => {
      try {
        cents(s);
        return true;
      } catch {
        return false;
      }
    };
    const headers = first.map((_, i) => "Column " + (i + 1));
    headers[0] = "Date";
    if (
      (first.length === 5 || first.length === 3 || first.length === 2) &&
      numeric(first[1])
    ) {
      headers[1] = "Amount";
      if (first.length >= 3) headers[first.length - 1] = "Description";
    } else if (first.length === 3 && numeric(first[2])) {
      headers[1] = "Description";
      headers[2] = "Amount";
    }
    return {
      ...grid(file, "CSV", [headers, ...rows]),
      synthetic: true,
      header: 0,
    };
  }
  return grid(file, "CSV", rows);
}
export async function read(file: File): Promise<Grid[]> {
  if (!/\.(csv|tsv|txt|xlsx?|xlsm|qbo|qfx|ofx)$/i.test(file.name))
    throw Error(
      "Use CSV, Excel or a bank Web Connect file (.qbo, .qfx, .ofx). For a PDF or screenshot, download transaction activity from the bank. For a reconciliation summary, export the account register.",
    );
  if (file.size > 15 * 1024 ** 2)
    throw Error("Choose a file under 15 MB or export a shorter period.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (/\.(csv|tsv|txt|qbo|qfx|ofx)$/i.test(file.name)) {
    const enc =
      bytes[0] === 255 && bytes[1] === 254
        ? "utf-16le"
        : bytes[0] === 254 && bytes[1] === 255
          ? "utf-16be"
          : "utf-8";
    let text: string;
    try {
      text = new TextDecoder(enc, { fatal: true }).decode(bytes);
    } catch {
      const chinese = new TextDecoder("gb18030").decode(bytes);
      text =
        /交易日期|交易金额|入账日期|记账日期|收款人|借方|银行流水|交易时间/.test(
          chinese,
        )
          ? chinese
          : new TextDecoder("windows-1252").decode(bytes);
    }
    if (/\.(qbo|ofx|qfx)$/i.test(file.name)) {
      return bankFeed(text).map((rows, i) =>
        grid(
          file.name,
          "Bank feed " +
            (i + 1) +
            (rows[0][6] === "Account" ? " · …" + rows[1][6].slice(-4) : ""),
          rows,
        ),
      );
    }
    return [csvGrid(file.name, text)];
  }
  let book: XLSX.WorkBook;
  try {
    book = XLSX.read(bytes, {
      type: "array",
      cellNF: true,
      cellFormula: false,
    });
  } catch {
    throw Error(
      "Excel could not be read. Save a copy without password protection or export the transaction sheet as CSV.",
    );
  }
  const grids: Grid[] = [];
  const skippedSheets: string[] = [];
  for (const sheet of book.SheetNames) {
    const ws = book.Sheets[sheet];
    if (!ws?.["!ref"]) continue;
    const range = XLSX.utils.decode_range(ws["!ref"]);
    if (
      range.e.r >= 50000 ||
      range.e.c >= 256 ||
      (range.e.r + 1) * (range.e.c + 1) > 2000000
    ) {
      skippedSheets.push(sheet);
      continue;
    }
    const rows: string[][] = [];
    for (let i = 0; i <= range.e.r; i++) {
      const row: string[] = [];
      for (let j = 0; j <= range.e.c; j++) {
        const cell = ws[XLSX.utils.encode_cell({ r: i, c: j })];
        let value = String(cell?.v ?? "").trim();
        if (cell?.t === "n") {
          if (XLSX.SSF.is_date(String(cell.z ?? ""))) {
            const d = XLSX.SSF.parse_date_code(cell.v, {
              date1904: !!book.Workbook?.WBProps?.date1904,
            });
            if (d)
              value = [
                d.y,
                String(d.m).padStart(2, "0"),
                String(d.d).padStart(2, "0"),
              ].join("-");
          } else if (/^0+$/.test(String(cell.z))) value = cell.w ?? value;
        }
        row.push(value);
      }
      rows.push(row);
    }
    if (rows.filter((r) => r.some(Boolean)).length >= 2)
      grids.push(grid(file.name, sheet, rows));
  }
  if (!grids.length && skippedSheets.length)
    throw Error("Excel range too large. Export the account tab as CSV.");
  if (!grids.length)
    throw Error(
      "No transactions found. Export a detailed report with dates and amounts.",
    );
  for (const g of grids) g.skippedSheets = skippedSheets;
  return grids.sort(
    (a, b) => headerRank(b.rows[b.header]) - headerRank(a.rows[a.header]),
  );
}
function dateText(s: string) {
  return s
    .replace(/^(\d{4})年(\d{1,2})月(\d{1,2})日/, "$1/$2/$3")
    .replace(/^(\d{4})(\d{2})(\d{2})$/, "$1/$2/$3")
    .replace(/([0-9])(?:T|\s+)\d+:.*$/, "$1")
    .replace(/[.]|-/g, "/")
    .replace(/^(\d{4})\/(\d{1,2})\/(\d{1,2})$/, "$1-$2-$3");
}
export function setup(g: Grid, side: Side, header = g.header): Config {
  const map = mapping(g.rows[header], side);
  if (
    side === "bank" &&
    !g.sheet.startsWith("Bank feed ") &&
    map.direction === -1 &&
    map.type >= 0 &&
    map.amount >= 0
  ) {
    const types = g.rows
      .slice(header + 1, header + 31)
      .map((r) => key(r[map.type] || ""))
      .filter(Boolean);
    if (
      types.length &&
      types.every((t) => ["cr", "dr", "credit", "debit", "d", "c"].includes(t))
    ) {
      map.direction = map.type;
      map.type = -1;
    }
  }
  return {
    grid: { ...g, header },
    map,
    split: map.amount < 0 && (map.out >= 0 || map.in >= 0),
    flip: false,
    dmy: dayFirst(
      g.rows.slice(header + 1).map((r) => dateText(r[map.date] || "")),
    ),
    account: "",
  };
}
function cents(s: string) {
  if (
    /\d\s+\d/.test(s) &&
    !/^[-(+$€£¥ ]*\d{1,3}(?:\s\d{3})+([.,]\d{1,2})?\)?$/.test(s)
  )
    throw Error();
  const n = fixedSigned(
    s.replace(/^(?:CNY|RMB|￥)\s*|\s*(?:CNY|RMB|元)$/gi, ""),
  );
  if (n % 100n !== 0n) throw Error();
  return n / 100n;
}
function amount(get: (f: Field) => string, c: Config) {
  let value: bigint;
  if (c.split) {
    const debit = get("out"),
      credit = get("in");
    const read = (s: string) => (!s || s === "-" ? 0n : abs(cents(s)));
    const d = read(debit),
      k = read(credit);
    if (d && k) throw Error();
    value = k - d;
  } else {
    value = cents(get("amount"));
    const dir = key(get("direction"));
    if (c.map.direction >= 0) {
      if (
        [
          "debit",
          "dr",
          "d",
          "withdrawal",
          "out",
          "借",
          "借方",
          "支出",
          "付款",
        ].includes(dir)
      )
        value = -abs(value);
      else if (
        [
          "credit",
          "cr",
          "c",
          "deposit",
          "in",
          "贷",
          "贷方",
          "收入",
          "收款",
        ].includes(dir)
      )
        value = abs(value);
      else throw Error();
    }
  }
  if (!value) throw Error();
  return c.flip ? -value : value;
}
const summary =
  /^(?:合计|总计|期初余额|期末余额|小计|(?:grand |sub[ -]?)?total\b|(?:beginning|opening|ending|closing|starting|previous) balance\b|balance (?:forward|brought forward)\b|(?:cash|accrual) basis\b)/i;
export function prepare(c: Config) {
  const { grid: g, map: m } = c;
  const headers = g.rows[g.header];
  const sourceRef = mapping(headers, "bank").ref;
  const used = fields
    .filter((f) =>
      c.split ? f !== "amount" && f !== "direction" : f !== "in" && f !== "out",
    )
    .map((f) => m[f])
    .filter((i) => i >= 0);
  let error =
    m.date < 0
      ? "Select the transaction date column."
      : (c.split ? m.in < 0 && m.out < 0 : m.amount < 0)
        ? "Choose the amount column or switch to separate money in and out columns."
        : new Set(used).size !== used.length
          ? "Use a different column for each field."
          : "";
  const valid: Line[] = [],
    invalid: Invalid[] = [],
    accounts = new Set<string>(),
    currencies = new Set<string>();
  let group = "",
    skipped = 0,
    excluded = 0;
  const body = g.rows.slice(g.header + 1);
  const totals = new Set(
    body
      .map((r) => r.find(Boolean) || "")
      .filter((v) => /^total for /i.test(v))
      .map((v) => v.slice(10).trim()),
  );
  const groupLabel = (r: string[]) =>
    r.filter(Boolean).length === 1 && totals.has(r.find(Boolean)!);
  const grouped = body.some(groupLabel);
  if (m.account < 0 && !grouped && totals.size === 1) group = [...totals][0];
  if (!error && m.account < 0 && !grouped && totals.size > 1)
    error =
      "Multiple account totals found. Export one account or map its source column.";
  if (!error)
    body.forEach((raw, i) => {
      const row = g.header + i + 2 - Number(!!g.synthetic);
      const get = (f: Field) => raw[m[f]] || "";
      const cells = raw.filter(Boolean);
      if (!cells.length) return;
      const date = get("date");
      const ms = dateValue(dateText(date), c.dmy);
      if (!Number.isFinite(ms)) {
        if (
          summary.test(cells[0]) ||
          (date === headers[m.date] && raw.every((v, k) => v === headers[k]))
        ) {
          skipped++;
          return;
        }
        if (grouped && groupLabel(raw)) {
          group = cells[0];
          skipped++;
          return;
        }
      }
      const account = grouped ? group : get("account") || group;
      if (account) accounts.add(account);
      if (!c.combine && c.account && account && account !== c.account) {
        excluded++;
        return;
      }
      const bad = (why: string) => invalid.push({ row, raw, why });
      if ((m.account >= 0 || grouped) && !account)
        return bad("Missing account. Check the source account column.");
      if (raw.slice(headers.length).some(Boolean))
        return bad(
          "Extra fields. Check CSV delimiters or quote amounts containing commas.",
        );
      if (!Number.isFinite(ms))
        return bad("Missing or invalid date. Check date order and header row.");
      let value: bigint;
      try {
        value = amount(get, c);
      } catch {
        return bad(
          "Check amount and direction. Use a nonzero amount with up to two decimals and only one active side.",
        );
      }
      const amt = c.split ? get("out") + " " + get("in") : get("amount");
      const code =
        amt.match(/USD|CAD|AUD|EUR|GBP|JPY|CNY/i)?.[0]?.toUpperCase() ||
        (amt.includes("€") ? "EUR" : amt.includes("£") ? "GBP" : "");
      const heading = c.split
        ? [headers[m.out], headers[m.in]].join(" ")
        : headers[m.amount];
      const headerCode = heading
        ?.match(/USD|CAD|AUD|EUR|GBP|JPY|CNY/i)?.[0]
        ?.toUpperCase();
      if (headerCode) currencies.add(headerCode);
      const aliases: Record<string, string> = {
        人民币: "CNY",
        美元: "USD",
        英镑: "GBP",
        欧元: "EUR",
        RMB: "CNY",
      };
      const unit = get("currency").toUpperCase();
      const ccy =
        (Object.hasOwn(aliases, unit) ? aliases[unit] : unit) ||
        code ||
        headerCode ||
        (/人民币/.test(heading) ? "CNY" : "");
      if (code) currencies.add(code);
      if (ccy) currencies.add(ccy);
      valid.push({
        row,
        raw,
        name: get("name"),
        memo: get("memo"),
        ref: get("ref"),
        sourceRef: raw[sourceRef] || "",
        refType: key(headers[m.ref] || ""),
        type: get("type"),
        code: get("code"),
        codeType: key(headers[m.code] || ""),
        date: iso(ms),
        day: ms / 86400000,
        cents: value,
        account,
        ccy,
      });
    });
  if (!error && accounts.size > 1 && !c.account && !c.combine)
    error = "Select one account to compare.";
  if (!error && currencies.size > 1)
    error = "Multiple currencies found. Export just one currency.";
  if (!error && !valid.length)
    error =
      "No usable transactions. Check the worksheet, header, date and amount columns.";
  const sorted = valid.map((l) => l.date).sort();
  return {
    config: c,
    valid,
    invalid,
    error,
    skipped,
    excluded,
    accounts: Array.from(accounts),
    currency: [...currencies][0],
    first: sorted[0],
    last: sorted.at(-1),
    net: valid.reduce((sum, l) => sum + l.cents, 0n),
  };
}
export type Prepared = ReturnType<typeof prepare>;

// Prefer the transaction tab for this side, even when a summary sheet has more headings.
function sheetScore(g: Grid) {
  const headers = g.rows[g.header],
    keys = headers.map(key);
  const m = mapping(headers, "bank");
  const usable = m.date >= 0 && (m.amount >= 0 || m.in >= 0 || m.out >= 0);
  const name = g.sheet.toLowerCase();
  const summary =
    /summary|reconcil|cover|dashboard|instructions|review|汇总|底稿|勾对|说明|调节表|核对|封面/.test(
      name,
    );
  const bank =
    Number(/bank|statement|银行|流水|信用卡|卡账/.test(name)) * 9 +
    Number(
      keys.some((k) =>
        [
          "cardmember",
          "cardholder",
          "appearsonyourstatementas",
          "postingdate",
          "postdate",
          "posteddate",
          "入账日期",
          "银行流水号",
        ].includes(k),
      ),
    ) *
      5 +
    Number(keys.includes("description") && keys.includes("reference")) * 2;
  const books =
    Number(
      /quickbooks|qbo|ledger|register|账簿|账本|账务|账册|明细账/.test(name),
    ) *
      9 +
    Number(
      (keys.includes("charge") && keys.includes("payment")) ||
        keys.includes("transactiontype") ||
        keys.includes("num") ||
        keys.includes("split") ||
        keys.includes("reconciliationstatus"),
    ) *
      5 +
    Number(keys.includes("payee") || keys.includes("name")) * 2;
  return {
    g,
    score: (usable ? 40 : 0) + headerRank(headers) - (summary ? 30 : 0),
    role: bank - books,
    usable: usable && !summary,
  };
}
export function chooseSheets(sheets: Grid[]) {
  const scored = sheets.map(sheetScore);
  function rank(side: number) {
    return [...scored].sort(
      (a, b) => b.score - a.score + side * (b.role - a.role),
    );
  }
  const bank = rank(1)[0],
    books = rank(-1)[0];
  const distinct = bank.g !== books.g;
  const clear =
    distinct &&
    bank.usable &&
    books.usable &&
    bank.role > 0 &&
    books.role < 0 &&
    scored.filter((s) => s.usable && s.role > 0).length === 1 &&
    scored.filter((s) => s.usable && s.role < 0).length === 1;
  return {
    role: bank.role + books.role,
    bank: bank.g,
    books: books.g,
    clear,
    distinct,
    ambiguous:
      scored.filter((s) => s.usable).length > 1 ||
      bank.g.sheet.startsWith("Bank feed "),
  };
}

export function scopeName(p: Prepared) {
  return p.config.combine
    ? "Combined cards · " + p.accounts.join(", ")
    : p.config.account || p.accounts[0] || "";
}
