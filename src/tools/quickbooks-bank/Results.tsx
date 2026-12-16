import { useMemo, useState } from "react";
import { Search, CheckCircle2, ArrowRight, ChevronDown } from "lucide-react";
import { Export } from "./Export";
import {
  names,
  difference,
  pretty,
  reconcile,
  oppositeRisk,
  type Finding,
  type Kind,
} from "./engine";
import {
  reviewBook,
  groupId,
  groupLabel,
  type SavedMark,
  type Mark,
} from "./report";
import { scopeName, type Line, type Prepared } from "./input";
import { abs, dollars } from "../../lib/money";

type Tab = Kind | "review" | "done";
const pageSize = 30;
function Evidence({
  lines,
  title,
  headers,
  money,
}: {
  lines: Line[];
  title: string;
  headers: string[];
  money: (n: bigint) => string;
}) {
  const [expanded, expand] = useState(false);
  return (
    <div className="qb-evidence">
      <small className="qb-col">{title}</small>
      {!lines.length && <p>No counterpart</p>}
      {lines.slice(0, expanded ? undefined : 4).map((l) => (
        <details key={l.row}>
          <summary>
            <strong>{l.name || l.memo || "No payee"}</strong>
            <span>
              Row {l.row} · {l.date}
            </span>
            <span>
              {money(l.cents)}
              {l.ref && " · " + l.ref}
              {l.account && " · " + l.account}
            </span>
            {l.memo && l.name && <span>{l.memo}</span>}
          </summary>
          <dl>
            {l.raw.map(
              (v, i) =>
                v && (
                  <div key={i}>
                    <dt>{headers[i] || "Column " + (i + 1)}</dt>
                    <dd>{v}</dd>
                  </div>
                ),
            )}
          </dl>
        </details>
      ))}
      {lines.length > 4 && (
        <button className="qb-link" onClick={() => expand(!expanded)}>
          {expanded ? "Show fewer" : "See all " + lines.length + " rows"}
        </button>
      )}
    </div>
  );
}
const source = (p: Prepared) =>
  [
    ...new Set(
      [
        p.config.grid.file,
        p.config.grid.sheet === "CSV" ? "" : p.config.grid.sheet,
        scopeName(p),
      ].filter(Boolean),
    ),
  ].join(" · ");
export function Results({
  bank,
  books,
  days,
  ccy,
  sample,
  edit,
  history,
  product,
  embedded,
  setHistory,
}: {
  bank: Prepared;
  books: Prepared;
  days: number;
  ccy: string;
  sample: boolean;
  edit: () => void;
  history: Map<string, SavedMark>;
  product: string;
  embedded: boolean;
  setHistory: (h: Map<string, SavedMark>) => void;
}) {
  const findings = useMemo(
    () => reconcile(bank.valid, books.valid, days),
    [bank, books, days],
  );
  const reversed = useMemo(
    () => oppositeRisk(bank.valid, books.valid, days),
    [bank, books, days],
  );
  const keys = useMemo(
    () => new Map(findings.map((f) => [f, groupId(f, bank, books)])),
    [findings, bank, books],
  );
  const marks = new Map<Finding, Mark>();
  const active = new Set<string>();
  for (const [f, id] of keys) {
    const saved = history.get(id);
    if (saved) {
      marks.set(f, saved);
      active.add(id);
    }
  }
  const prior = [...history]
    .filter(([id]) => !active.has(id))
    .map(([, m]) => m);
  const [undo, setUndo] = useState<Finding[]>([]);
  const [details, showDetails] = useState(false);
  const [expanded, setExpanded] = useState(!embedded || !sample);
  const [filter, setTab] = useState<Tab>(
    findings.some((f) => f.kind === "likely") &&
      findings.every((f) => f.kind === "likely" || f.kind === "matched")
      ? "likely"
      : "review",
  );
  const [q, search] = useState("");
  const [page, setPage] = useState(0);

  const issues = findings.filter((f) => f.kind !== "matched");
  const done = (f: Finding) => !!marks.get(f)?.done;
  const queue = issues.filter((f) => f.kind !== "likely" && !done(f));
  const remaining = queue.length;
  const likely = issues.filter((f) => f.kind === "likely" && !done(f)).length;
  const money = (n: bigint) => pretty(n, ccy);
  const bad = bank.invalid.length + books.invalid.length;
  const diff = bank.net - books.net;
  const tabs: [Tab, string, number][] = [
    ["review", "To review", remaining],
    ...(Object.keys(names) as Kind[])
      .filter((k) => findings.some((f) => f.kind === k) || k === "matched")
      .map((kind): [Kind, string, number] => [
        kind,
        names[kind],
        kind === "likely"
          ? likely
          : findings.filter((f) => f.kind === kind).length,
      ]),
    ["done", "Reviewed", issues.length - remaining - likely],
  ];
  const visibleTabs = tabs.filter(
    ([key, , count]) => count > 0 || key === "review" || key === "matched",
  );
  const tab = visibleTabs.some(([key]) => key === filter)
    ? filter
    : remaining
      ? "review"
      : likely
        ? "likely"
        : issues.length
          ? "done"
          : "matched";
  const query = q.toLowerCase().trim().replaceAll(",", "");
  const selected = findings.filter((f) => {
    const visible =
      tab === "review"
        ? f.kind !== "matched" && f.kind !== "likely" && !done(f)
        : tab === "done"
          ? done(f)
          : tab === f.kind && (tab !== "likely" || !done(f));
    if (!visible || !query) return visible;
    return (
      [f.bank, f.books].some((lines) =>
        lines.some((l) =>
          [l.date, dollars(l.cents), String(l.row), ...l.raw].some((t) =>
            t.toLowerCase().replaceAll(",", "").includes(query),
          ),
        ),
      ) || marks.get(f)?.note.toLowerCase().includes(query)
    );
  });
  const current = Math.min(
    page,
    Math.max(0, Math.ceil(selected.length / pageSize) - 1),
  );
  function updateMany(groups: Finding[], patch: Partial<Mark>) {
    const next = new Map(history);
    for (const f of groups) {
      const id = keys.get(f)!;
      const mark = {
        done: false,
        note: "",
        group: groupLabel(f, bank, books),
        ...next.get(id),
        ...patch,
      };
      if (!mark.done && !mark.note) next.delete(id);
      else next.set(id, mark);
    }
    setHistory(next);
  }
  function update(f: Finding, patch: Partial<Mark>) {
    setUndo([]);
    updateMany([f], patch);
  }
  const shown = selected.slice(current * pageSize, (current + 1) * pageSize);
  function amount(k: "bank" | "books" | "duplicate" | "fee" | "amount") {
    const items = queue.filter((f) => f.kind === k);
    if (!items.length) return null;
    const sum = items.reduce(
      (v, f) =>
        v +
        (k === "amount"
          ? difference(f)
          : abs((f.bank[0] ?? f.books[0]).cents) * BigInt(f.extra || 1)),
      0n,
    );
    return (
      <span>
        {k === "duplicate"
          ? "Possible extras"
          : k === "amount"
            ? "Amount differences"
            : k === "fee"
              ? "Fees"
              : k === "bank"
                ? "Missing"
                : "Uncleared"}{" "}
        <b>{money(sum)}</b>
      </span>
    );
  }
  const title = remaining
    ? `${remaining} ${remaining === 1 ? "group" : "groups"} to review`
    : likely
      ? "Confirm likely matches"
      : issues.length
        ? "All groups reviewed"
        : bad
          ? "Check unreadable rows"
          : "All transactions paired";
  return (
    <section className="qb-results" aria-label="Reconciliation results">
      <div className="report-head qb-result-head">
        <div aria-live="polite">
          <h2>
            {title} · {money(diff)} net difference
          </h2>
          <p>
            {bad ? "Partial totals · " : ""}
            {bank.valid.length} bank ({money(bank.net)}) · {books.valid.length}{" "}
            QuickBooks ({money(books.net)}) · {findings.length - issues.length}{" "}
            matched · ±{days} days{" "}
            <button
              className="qb-link"
              aria-expanded={details}
              aria-controls="qb-details"
              onClick={() => showDetails(!details)}
            >
              Details <ChevronDown />
            </button>
          </p>
        </div>
        <Export
          edit={edit}
          make={() =>
            reviewBook(bank, books, days, ccy, findings, marks, prior)
          }
        />
      </div>
      <div id="qb-details" hidden={!details}>
        <small>
          {ccy} · Net difference = bank − QuickBooks
          {bank.config.combine
            ? " · " + bank.accounts.length + " cards combined"
            : ""}
        </small>
        <div className="qb-totals">
          {[bank, books].map((p, i) => (
            <div key={i}>
              <div className="qb-bar">
                <strong>
                  {i ? "QuickBooks" : "Bank"} · {p.valid.length} rows
                </strong>
                <code>{money(p.net)}</code>
              </div>
              <small>{source(p)}</small>
              <small>
                {p.first} – {p.last} · {p.config.dmy ? "DMY" : "MDY"} ·{" "}
                {p.config.split
                  ? p.config.flip
                    ? "Swapped in/out"
                    : "In/out columns"
                  : p.config.map.direction >= 0
                    ? p.config.flip
                      ? "Credit out"
                      : "Debit out"
                    : p.config.flip
                      ? "Positive out"
                      : "Negative out"}
              </small>
              {p.skipped + p.excluded > 0 && (
                <small>
                  {[
                    p.skipped ? p.skipped + " headings / totals skipped" : "",
                    p.excluded
                      ? p.excluded + " other-account rows excluded"
                      : "",
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </small>
              )}
            </div>
          ))}
        </div>

        <div className="qb-amounts">
          {amount("duplicate")}
          {amount("bank")}
          {amount("amount")}
          {amount("fee")}
          {amount("books")}
        </div>
      </div>
      {!!prior.length && (
        <details className="qb-warning">
          <summary>
            {prior.length} previous reviews saved separately after regrouping
          </summary>
          <p>
            These groups changed. Check the new rows before marking them
            reviewed. See Prior review in Excel.
          </p>
          {prior.map((m, i) => (
            <p key={i}>
              {m.group} · {m.done ? "Reviewed" : "Open"} · {m.note}
            </p>
          ))}
        </details>
      )}
      {!!bank.excluded && (
        <p className="qb-warning">
          Selected account only · {bank.excluded} statement rows excluded.{" "}
          <button onClick={edit}>Change scope</button>
        </p>
      )}
      {reversed && (
        <div className="qb-warning">
          Many amounts have opposite signs. Check how card charges and deposits
          are recorded. <button onClick={edit}>Check direction</button>
        </div>
      )}
      {(bank.first > books.last! || books.first > bank.last!) && (
        <p className="qb-warning">
          The transaction date ranges do not overlap. Check the period and date
          order.
        </p>
      )}
      {!!bad && (
        <details className="qb-warning" open>
          <summary>{bad} unreadable rows excluded · totals are partial</summary>
          {[bank, books].map((p, i) =>
            p.invalid.slice(0, 5).map((l) => (
              <p key={i + "-" + l.row}>
                {i ? "QuickBooks" : "Bank"} row {l.row} · {l.why}{" "}
                {l.raw.join(" ")}
              </p>
            )),
          )}
          <small>
            See Input issues in Excel for all rows. Correct the source or
            mapping before acting on differences.
          </small>
        </details>
      )}
      {embedded && sample && (
        <button
          className="qb-link"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? "Hide transaction details" : "Show transaction details"}
        </button>
      )}
      {expanded && (
        <>
          <div
            className="tabs qb-tabs"
            role="group"
            aria-label="Filter results"
          >
            {visibleTabs.map(([k, label, n]) => (
              <button
                key={k}
                aria-pressed={tab === k}
                onClick={() => {
                  setTab(k);
                  setPage(0);
                  search("");
                }}
              >
                {label} <b>{n}</b>
              </button>
            ))}
            <label>
              <Search size={15} />
              <input
                type="search"
                aria-label="Search results"
                placeholder="Payee, amount, ref…"
                value={q}
                onChange={(e) => {
                  search(e.target.value);
                  setPage(0);
                }}
              />
            </label>
          </div>
          {tab === "likely" && !!shown.length && (
            <div className="qb-bar qb-bulk">
              <p>Check names and dates before confirming.</p>
              <button
                onClick={() => {
                  setUndo(shown);
                  search("");
                  updateMany(shown, { done: true });
                  setPage(0);
                }}
              >
                Confirm {shown.length} on this page
              </button>
            </div>
          )}
          {!!undo.length && (
            <div role="status">
              Confirmed {undo.length} pairs.{" "}
              <button
                onClick={() => {
                  updateMany(undo, { done: false });
                  setTab("likely");
                  search("");
                  setUndo([]);
                }}
              >
                Undo batch
              </button>
            </div>
          )}
          {!!selected.length && (
            <div className="qb-row qb-headings eyebrow">
              <div>Finding / amount</div>
              <div>Bank statement</div>
              <div>QuickBooks</div>
              <div>Next step</div>
            </div>
          )}
          {shown.map((f) => {
            const value = (f.bank[0] ?? f.books[0]).cents;
            return (
              <article
                className={"qb-row " + f.kind}
                key={f.kind + "-" + f.bank[0]?.row + "-" + f.books[0]?.row}
              >
                <div>
                  <strong className="qb-status">{names[f.kind]}</strong>
                  <code>
                    {f.kind === "amount"
                      ? money(difference(f)) + " apart"
                      : money(value)}
                    {f.kind === "batch"
                      ? " net"
                      : Math.max(f.bank.length, f.books.length) > 1
                        ? " each"
                        : ""}
                  </code>
                  <p>{f.why}</p>
                </div>
                <Evidence
                  money={money}
                  lines={f.bank}
                  title="Bank statement"
                  headers={bank.config.grid.rows[bank.config.grid.header]}
                />
                <Evidence
                  money={money}
                  lines={f.books}
                  title="QuickBooks"
                  headers={books.config.grid.rows[books.config.grid.header]}
                />
                <div>
                  {f.kind === "matched" ? (
                    <small>
                      <CheckCircle2 size={15} /> Paired once
                    </small>
                  ) : (
                    <>
                      <p>{f.action}</p>
                      <input
                        aria-label={
                          "Review note for " +
                          names[f.kind] +
                          " row " +
                          (f.bank[0] ?? f.books[0]).row
                        }
                        placeholder="Add note…"
                        maxLength={500}
                        value={marks.get(f)?.note ?? ""}
                        onChange={(e) => update(f, { note: e.target.value })}
                      />
                      <button
                        className="qb-link"
                        onClick={() => update(f, { done: !done(f) })}
                      >
                        <CheckCircle2 /> {done(f) ? "Reopen" : "Mark reviewed"}
                      </button>
                    </>
                  )}
                </div>
              </article>
            );
          })}
          {!selected.length && (
            <div className="qb-empty">
              {q ? (
                "No results for this search."
              ) : tab === "review" && !remaining && likely ? (
                <button onClick={() => setTab("likely")}>
                  Review {likely} likely pairs
                </button>
              ) : tab === "review" && !remaining ? (
                <>
                  {bad
                    ? "Resolve the input issues above."
                    : "No open review groups."}{" "}
                  <button
                    onClick={() => setTab(issues.length ? "done" : "matched")}
                  >
                    {issues.length
                      ? "See reviewed groups"
                      : "See matched pairs"}
                  </button>
                </>
              ) : (
                "No groups in this view."
              )}
            </div>
          )}
          {selected.length > pageSize && (
            <div className="qb-bar">
              <button disabled={!current} onClick={() => setPage(current - 1)}>
                Previous
              </button>
              <small>
                Page {current + 1} / {Math.ceil(selected.length / pageSize)}
              </small>
              <button
                disabled={(current + 1) * pageSize >= selected.length}
                onClick={() => setPage(current + 1)}
              >
                Next
              </button>
            </div>
          )}
        </>
      )}
      <div className="cta">
        <span>
          {title} ({money(diff)} net difference). Run this check every month
          with dutifly.
        </span>
        <a href={product} target="_blank" rel="noopener noreferrer">
          Explore Dutifly <ArrowRight size={15} />
        </a>
      </div>
    </section>
  );
}
