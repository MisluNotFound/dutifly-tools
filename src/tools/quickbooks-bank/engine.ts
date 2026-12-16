import type { Line, Prepared } from "./input";
import { abs, dollars } from "../../lib/money";

import {
  clean,
  ref,
  agrees,
  checkNo,
  classify,
  disagreement,
  batchCodes,
  merchantKey,
  sameMerchant,
} from "./evidence";
export const names = {
  duplicate: "Possible duplicate",
  bank: "Bank only",
  amount: "Amount mismatch",
  fee: "Bank fee",
  books: "QuickBooks only",
  timing: "Timing differences",
  batch: "Net payout",
  conflict: "Unclear match",
  likely: "Likely matches",
  matched: "Matched",
};
export type Kind = keyof typeof names;
export type Finding = {
  kind: Kind;
  bank: Line[];
  books: Line[];
  why: string;
  action: string;
  extra: number;
};
export const pretty = (n: bigint, currency: string) => {
  const unit = currency === "USD" ? "$" : currency + " ";
  return (
    (n < 0n ? "−" : "") +
    unit +
    dollars(abs(n)).replace(/\B(?=(\d{3})+\.)/g, ",")
  );
};
const label = (l: Line) => clean(l.name || l.memo);
type Pair = { bank: Line[]; books: Line[] };
type Bucket = Pair & { day: number; parent?: Bucket };
function root(b: Bucket): Bucket {
  while (b.parent) {
    b.parent = b.parent.parent ?? b.parent;
    b = b.parent;
  }
  return b;
}
// Join date buckets instead of expanding thousands of identical charges into all possible pairs.
function groups(
  bank: Line[],
  books: Line[],
  days: number,
  byRef: boolean,
  source = false,
) {
  const index = new Map<string, Map<number, Bucket>>();
  function add(side: keyof Pair, l: Line) {
    const id = byRef ? ref(l, source) : "";
    if (byRef && !id) return;
    const k = l.cents + "|" + id;
    let dates = index.get(k);
    if (!dates) {
      dates = new Map();
      index.set(k, dates);
    }
    let b = dates.get(l.day);
    if (!b) {
      b = { day: l.day, bank: [], books: [] };
      dates.set(l.day, b);
    }
    b[side].push(l);
  }
  bank.forEach((l) => add("bank", l));
  books.forEach((l) => add("books", l));
  const result = new Map<Bucket, Pair>();
  for (const dates of index.values()) {
    for (const b of dates.values()) {
      for (let n = 1; n <= days; n++) {
        const other = dates.get(b.day - n);
        if (
          other &&
          (byRef ||
            (b.bank.length && other.books.length) ||
            (b.books.length && other.bank.length))
        ) {
          const x = root(b),
            y = root(other);
          if (x !== y) x.parent = y;
        }
      }
    }
    for (const b of dates.values()) {
      const k = root(b);
      let g = result.get(k);
      if (!g) {
        g = { bank: [], books: [] };
        result.set(k, g);
      }
      for (const l of b.bank) g.bank.push(l);
      for (const l of b.books) g.books.push(l);
    }
  }
  return [...result.values()];
}
const check = "Compare payees, references and dates";
function conflict(g: Pair, why: string): Finding {
  return { ...g, kind: "conflict", why, action: check, extra: 0 };
}
function matched(g: Pair, why: string): Finding {
  return { ...g, kind: "matched", why, action: "", extra: 0 };
}
function extraMerchant(g: Pair, days: number) {
  if (g.bank.length !== 1 || g.books.length < 2) return false;
  const only = g.bank[0];
  return (
    g.books.every(
      (l) =>
        Math.abs(l.day - only.day) <= days &&
        !disagreement(only, l) &&
        sameMerchant(only, l),
    ) && new Set(g.books.map(label)).size === 1
  );
}
function reusedReference(lines: Line[]) {
  for (const source of [false, true]) {
    const ids = new Set<string>();
    for (const l of lines) {
      const id = ref(l, source);
      if (!id) continue;
      if (ids.has(id)) return true;
      ids.add(id);
    }
  }
  return false;
}
// Only split an ambiguous amount group when each distinct payee can be
// accounted for exactly once on both sides. Never infer by elimination.
function byPayee(g: Pair, days: number): Finding[] {
  const only = g.bank[0];
  if (extraMerchant(g, days))
    return [
      duplicate(g, "Same merchant and signed amount within the posting window"),
    ];
  const other = new Map(g.books.map((l) => [label(l), l]));
  if (g.bank.length === g.books.length && other.size === g.books.length) {
    const pairs: Finding[] = [];
    for (const a of g.bank) {
      const b = other.get(label(a));
      if (
        !b ||
        !agrees(a, b) ||
        Math.abs(a.day - b.day) > days ||
        classify(a, b).kind !== "matched"
      )
        break;
      pairs.push(
        matched(
          { bank: [a], books: [b] },
          "Same signed amount, unique matching payee and date in range.",
        ),
      );
      other.delete(label(a));
    }
    if (!other.size) return pairs;
  }
  const counts = new Map<string, number>();
  for (const l of g.books)
    if (label(l) && agrees(l, l))
      counts.set(label(l), (counts.get(label(l)) ?? 0) + 1);
  const repeated = [...counts].find(([, n]) => n > 1);
  const hint = repeated ? `Check repeated payee “${repeated[0]}”. ` : "";
  if (
    g.bank.length === g.books.length &&
    g.bank.length > 1 &&
    g.bank.every((l) => label(l) === label(only)) &&
    g.books.every((l) => sameMerchant(only, l))
  ) {
    return [
      {
        ...conflict(
          g,
          `${g.bank.length} bank and ${g.books.length} QuickBooks transactions. Both counts agree, but individual receipts are ambiguous.`,
        ),
        action: "Check receipts and cardholders",
      },
    ];
  }
  return [
    conflict(
      g,
      hint + "Several rows share an amount and date window. No unique pairing.",
    ),
  ];
}
function duplicate(
  g: Pair,
  basis = "Same reference and signed amount",
): Finding {
  const b = g.bank.length,
    q = g.books.length;
  const extra = b && q ? Math.abs(q - b) : Math.max(q, b) - 1;
  return {
    ...g,
    kind: "duplicate",
    extra,
    why: `${basis} · ${b} bank vs ${q} QuickBooks. ${extra} possible extra in ${q > b ? "QuickBooks" : "the bank file"}.`,
    action:
      q > b
        ? "Check for a duplicate import"
        : "Check for overlapping bank exports",
  };
}
function one(l: Line, side: keyof Pair): Finding {
  const bank = side === "bank";
  if (
    bank &&
    l.cents < 0n &&
    /\b(?:(?:monthly|bank|account|wire|service|maintenance|overdraft|nsf|atm|foreign transaction) (?:service )?(?:charges?|fees?)|bank charges?)\b|银行手续费|账户管理费/i.test(
      l.name + " " + l.memo,
    )
  )
    return {
      kind: "fee",
      bank: [l],
      books: [],
      extra: 0,
      why: "Bank charge with no corresponding entry.",
      action: "Check bank fees and pending feed",
    };
  const check = checkNo(l);
  const deposit =
    /^deposit$|^存款$/i.test(l.type) ||
    /deposit slip|deposit in transit/i.test(l.memo);
  if (!bank && ((check && l.cents < 0n) || (deposit && l.cents > 0n)))
    return {
      kind: "timing",
      bank: [],
      books: [l],
      extra: 0,
      why: check
        ? "Outstanding check #" + check + " may have cleared later."
        : "Possible deposit in transit.",
      action: "Verify clearing date on next statement",
    };
  return {
    kind: side,
    bank: bank ? [l] : [],
    books: bank ? [] : [l],
    extra: 0,
    why: bank
      ? "No matching QuickBooks entry in range."
      : "No matching bank transaction in range.",
    action: bank
      ? "Check register or pending feed"
      : "Check next statement for clearing",
  };
}
function specialGroups(
  bank: Line[],
  books: Line[],
  days: number,
  taken: Set<Line>,
  findings: Finding[],
) {
  function add(f: Finding) {
    findings.push(f);
    for (const l of [...f.bank, ...f.books]) taken.add(l);
  }
  const pending = (l: Line) => !taken.has(l);
  function index(rows: Line[], keys: (l: Line) => string[]) {
    const result = new Map<string, Line[]>();
    for (const l of rows)
      if (pending(l))
        for (const id of keys(l))
          if (id) {
            const list = result.get(id) ?? [];
            list.push(l);
            result.set(id, list);
          }
    return result;
  }
  const key = (l: Line) =>
    checkNo(l) && l.cents < 0n ? [checkNo(l) + "|" + l.cents] : [];
  const checks = index(books, key);
  for (const [id, rows] of index(bank, key)) {
    const other = checks.get(id);
    if (rows.length !== 1 || other?.length !== 1) continue;
    const a = rows[0],
      b = other[0],
      lag = a.day - b.day;
    if (lag < 0 || lag > Math.max(days, 31) || disagreement(a, b)) continue;
    const why =
      "Check #" +
      checkNo(a) +
      " and amount agree. Cleared " +
      lag +
      " days after entry.";
    if (lag <= days) add(matched({ bank: rows, books: other }, why));
    else
      add({
        kind: "timing",
        bank: rows,
        books: other,
        why,
        action: "Confirm the clearing date",
        extra: 0,
      });
  }
  const payouts = index(bank, batchCodes),
    parts = index(books, batchCodes);
  const proposals: Finding[] = [];
  const uses = new Map<Line, number>();
  for (const [code, rows] of payouts) {
    const list = parts.get(code);
    if (rows.length !== 1 || !list || list.length < 2 || list.length > 200)
      continue;
    const a = rows[0];
    if (
      a.cents <= 0n ||
      !/payout|deposit|batch|settlement|merchant|结算|入账/i.test(
        a.name + " " + a.memo + " " + a.codeType,
      )
    )
      continue;
    if (list.some((l) => Math.abs(l.day - a.day) > days || l.cents === a.cents))
      continue;
    const net = list.reduce((s, l) => s + l.cents, 0n);
    if (net !== a.cents) continue;
    for (const l of [a, ...list]) uses.set(l, (uses.get(l) ?? 0) + 1);
    proposals.push({
      kind: "batch",
      bank: rows,
      books: list,
      extra: 0,
      why:
        "Batch " +
        code +
        " · " +
        list.length +
        " signed QuickBooks lines total the bank deposit.",
      action: "Verify payout total after fees",
    });
  }
  for (const f of proposals)
    if ([...f.bank, ...f.books].every((l) => uses.get(l) === 1)) add(f);
}
// Only examine residual one-sided rows. Require a unique candidate in both
// directions. A dense day with many purchases stays open instead of guessing.
function amountCandidates(rows: Pair, days: number): Finding[] {
  const window = Math.min(days, 2);
  const index = new Map<string, Line[]>();
  function key(l: Line, day: number) {
    return [merchantKey(l), day, l.cents < 0n].join("|");
  }
  for (const l of rows.books) {
    const id = key(l, l.day),
      bucket = index.get(id) ?? [];
    bucket.push(l);
    index.set(id, bucket);
  }
  const options = new Map<Line, Line[]>();
  const contenders = new Map<Line, number>();
  for (const a of rows.bank) {
    const choices: Line[] = [];
    let dense = false;
    for (let day = a.day - window; day <= a.day + window; day++) {
      const list = index.get(key(a, day)) ?? [];
      if (list.length > 60) {
        dense = true;
        continue;
      }
      for (const b of list) {
        const gap = abs(a.cents - b.cents);
        if (
          !gap ||
          gap > 10000n ||
          gap * 5n > (abs(a.cents) > abs(b.cents) ? abs(a.cents) : abs(b.cents))
        )
          continue;
        if (disagreement(a, b) || !sameMerchant(a, b)) continue;
        choices.push(b);
        contenders.set(b, (contenders.get(b) ?? 0) + 1);
      }
    }
    if (!dense && choices.length === 1) options.set(a, choices);
  }
  const findings: Finding[] = [];
  for (const [a, [b]] of options) {
    if (contenders.get(b) !== 1) continue;
    findings.push({
      bank: [a],
      books: [b],
      kind: "amount",
      extra: 0,
      why: "Same merchant and direction, nearby dates, different amounts.",
      action: "Check receipt, tax and tip",
    });
  }
  return findings;
}
export function difference(f: Finding) {
  return abs(f.bank[0].cents - f.books[0].cents);
}
export function reconcile(bank: Line[], books: Line[], days: number) {
  if (!Number.isInteger(days) || days < 0 || days > 31)
    throw Error("Choose 0–31 days.");
  const findings: Finding[] = [];
  const taken = new Set<Line>();
  // Reserve an entire 1:N merchant collision before a shared receipt can
  // consume the only statement row and hide the second posting.
  for (const g of groups(bank, books, days, false)) {
    // Reused receipts must not turn two balanced sets into a spurious 2:1 duplicate.
    if (
      g.bank.length > 1 &&
      g.bank.length === g.books.length &&
      (reusedReference(g.bank) || reusedReference(g.books)) &&
      g.books.every((l) => label(l) === label(g.books[0])) &&
      g.bank.every((l) => sameMerchant(l, g.books[0]))
    ) {
      findings.push(
        conflict(
          g,
          "The counts agree, but a reference was reused. Check the separate receipts or cardholders.",
        ),
      );
      for (const l of [...g.bank, ...g.books]) taken.add(l);
      continue;
    }
    if (!extraMerchant(g, days)) continue;
    const shared =
      ref(g.bank[0]) && g.books.every((l) => ref(l) === ref(g.bank[0]));
    findings.push(
      duplicate(
        g,
        shared
          ? "Same reference and signed amount"
          : "Same merchant and signed amount within the posting window",
      ),
    );
    for (const l of [...g.bank, ...g.books]) taken.add(l);
  }
  for (const source of [false, true]) {
    for (const g of groups(
      bank.filter((l) => !taken.has(l)),
      books.filter((l) => !taken.has(l)),
      days,
      true,
      source,
    )) {
      const b = g.bank.length,
        q = g.books.length;
      // Reserve references shared by both exports first. Repeated IDs on one side
      // stay in the amount pass so missing references on the other side stay visible.
      if (
        !b ||
        !q ||
        (source && (b === q || g.bank.concat(g.books).every((l) => l.ref)))
      )
        continue;
      if (b === 1 && q === 1 && disagreement(g.bank[0], g.books[0])) continue;
      const lines = g.bank.concat(g.books);
      let min = Infinity,
        max = -Infinity;
      for (const l of lines) {
        min = Math.min(min, l.day);
        max = Math.max(max, l.day);
      }
      if (max - min > days) continue;
      if (b !== q) findings.push(duplicate(g));
      else if (b > 1)
        findings.push(
          conflict(g, "Repeated reference. Several pairings are possible."),
        );
      else findings.push(matched(g, "Reference, direction and amount agree."));
      lines.forEach((l) => taken.add(l));
    }
  }
  specialGroups(bank, books, days, taken, findings);
  const remaining = (l: Line) => !taken.has(l);
  const unpaired: Pair = { bank: [], books: [] };
  for (const g of groups(
    bank.filter(remaining),
    books.filter(remaining),
    days,
    false,
  )) {
    const [a] = g.bank,
      [b] = g.books;
    if (!a || !b) {
      for (const side of ["bank", "books"] as const)
        for (const l of g[side]) unpaired[side].push(l);
    } else if (g.bank.length > 1 || g.books.length > 1) {
      for (const finding of byPayee(g, days)) findings.push(finding);
    } else {
      const evidence = classify(a, b);
      if (evidence.kind === "matched") findings.push(matched(g, evidence.why));
      else if (evidence.kind === "likely")
        findings.push({
          ...g,
          ...evidence,
          action: "Compare descriptions and confirm",
          extra: 0,
        });
      else findings.push(conflict(g, evidence.why));
    }
  }
  for (const g of groups(unpaired.bank, unpaired.books, days, true)) {
    const lines = g.bank.concat(g.books);
    if (lines.length > 1 && lines.every((l) => l.day === lines[0].day)) {
      findings.push(duplicate(g));
      lines.forEach((l) => taken.add(l));
    }
  }
  for (const f of amountCandidates(
    {
      bank: unpaired.bank.filter(remaining),
      books: unpaired.books.filter(remaining),
    },
    days,
  )) {
    findings.push(f);
    taken.add(f.bank[0]);
    taken.add(f.books[0]);
  }
  for (const side of ["bank", "books"] as const)
    for (const l of unpaired[side])
      if (remaining(l)) findings.push(one(l, side));
  const order = Object.keys(names);
  const first = (g: Finding) => g.bank[0] ?? g.books[0];
  return findings.sort(
    (a, b) =>
      order.indexOf(a.kind) - order.indexOf(b.kind) ||
      first(a).day - first(b).day ||
      first(a).row - first(b).row,
  );
}
export function scopeError(bank: Prepared, books: Prepared) {
  if (bank.currency && books.currency && bank.currency !== books.currency)
    return "Currencies differ. Choose exports in the same currency.";
  if (
    bank.config.grid.file === books.config.grid.file &&
    bank.config.grid.sheet === books.config.grid.sheet &&
    bank.config.grid.rows.length === books.config.grid.rows.length &&
    bank.config.grid.rows.every(
      (r, i) =>
        r.length === books.config.grid.rows[i].length &&
        r.every((cell, j) => cell === books.config.grid.rows[i][j]),
    )
  )
    return "Both inputs contain the same file and worksheet. Choose the other export.";
  return "";
}
export function directionEvidence(bank: Line[], books: Line[], days: number) {
  const index = new Set(books.map((l) => l.day + "|" + l.cents));
  function hit(l: Line, c: bigint) {
    for (let i = -days; i <= days; i++)
      if (index.has(l.day + i + "|" + c)) return true;
    return false;
  }
  let same = 0,
    opposite = 0;
  for (const l of bank) {
    if (hit(l, l.cents)) same++;
    else if (hit(l, -l.cents)) opposite++;
  }
  return {
    same,
    opposite,
    reverse:
      opposite > same && opposite >= Math.min(bank.length, books.length) * 0.5,
  };
}
export function oppositeRisk(bank: Line[], books: Line[], days: number) {
  return directionEvidence(bank, books, days).reverse;
}
