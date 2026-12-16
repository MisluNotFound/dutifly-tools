import React, { Fragment, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  Download,
  SlidersHorizontal,
  ArrowUpRight,
} from "lucide-react";
import { usd, fixed, fixedSigned, dec } from "../../lib/money";
import { saveTable } from "../../lib/files";
import { cost, receiptQuantity, type Bill, type Issue, type ReceiptWarning, type Rules, type UnbilledReceipt } from "./engine";
import {
  status,
  payable,
  report,
  type Decisions,
  type Decision,
} from "./reports";
import type { Row } from "./schema";

const findingLabels: Record<string, string> = {
  E01: "short receipt", E02: "over order quantity", E03: "price difference",
  E04: "merged PO lines", E05: "freight charge", E06: "possible duplicate",
  E07: "unmatched PO", E08: "line amount", PO_LINE: "PO line mismatch",
  CREDIT_LINK: "credit reference", CREDIT_SHORT: "credit shortfall",
};

function MoreFindings({ issues }: { issues: Issue[] }) {
  if (!issues.length) return null;
  const labels = new Set(issues.map(({ code }) => findingLabels[code] || "other finding"));
  return <small className="block">+{issues.length} more: {[...labels].join(", ")}</small>;
}

function ToVerify({ amount }: { amount: bigint }) {
  return <b className="warn">{usd(amount)} to verify</b>;
}

function Findings({ bill }: { bill: Bill }) {
  const unmatched = bill.issues.filter(({ code }) => code === "E07" || code === "PO_LINE");
  return (
    <ul>
      {bill.issues.map((issue, index) => (
        <li key={index}>
          {issue.message}{" "}
          {issue.risk > 0n && <b className="critical">{usd(issue.risk)}</b>}
          {bill.unverified > 0n && unmatched.length === 1 && issue === unmatched[0] && (
            <ToVerify amount={bill.unverified} />
          )}{" "}
          <small>{issue.code}</small>
        </li>
      ))}
      {bill.unverified > 0n && unmatched.length > 1 && (
        <li>Unmatched items total: <ToVerify amount={bill.unverified} /></li>
      )}
    </ul>
  );
}

function unitPrice(value: string) {
  const price = fixed(value);
  return price % 100n === 0n ? usd(price / 100n) : `$${dec(price)}`;
}

function evidenceText(kind: "po" | "receipt" | "bill", row: Row) {
  const line = row.po_line && `Line ${row.po_line}`;
  if (kind === "receipt") {
    return [row.receipt_id, row.receipt_date, `Qty ${dec(receiptQuantity(row))}`,
      row.receipt_status, line].filter(Boolean).join(" · ");
  }
  const quantity = dec(fixedSigned(kind === "po" ? row.ordered_qty : row.billed_qty));
  const units = row.uom ? `${quantity} ${row.uom}` : `Qty ${quantity}`;
  const price = unitPrice(row.unit_price);
  return [row.po_number, line, kind === "bill" && row.sku && row.description,
    kind === "po" ? `${units} @ ${price}` : `${units} × ${price} = ${usd(cost(row))}`,
    row.original_invoice && `Original invoice ${row.original_invoice}`].filter(Boolean).join(" · ");
}

function Evidence({
  title,
  rows,
  kind,
}: {
  title: string;
  rows: Row[];
  kind: "po" | "receipt" | "bill";
}) {
  return (
    <section>
      <h4>{title}</h4>
      {rows.length ? (
        rows.map((r, i) => (
          <p key={i}>
            <b>{r.sku || r.description || "Whole PO"}</b>
            <br />
            {evidenceText(kind, r)}
          </p>
        ))
      ) : (
        <p>No linked records</p>
      )}
    </section>
  );
}
function target() {
  const ua = navigator.userAgent,
    os = /windows/i.test(ua)
      ? "Windows"
      : /Macintosh/.test(ua) && navigator.maxTouchPoints < 2
        ? "macOS"
        : "";
  const url = new URL(
    import.meta.env.VITE_DOWNLOAD_URL || "https://www.dutifly.com/en#start",
  );
  const q = new URLSearchParams(location.search);
  for (const k of ["utm_source", "utm_medium"])
    if (q.get(k)) url.searchParams.set(k, q.get(k)!);
  url.searchParams.set("utm_campaign", "micro_tool");
  url.searchParams.set("utm_content", "3-way-match-checker");
  return {
    url: url.href,
    label: os ? "Get dutifly for " + os : "Explore dutifly desktop",
  };
}
export function Results({
  bills,
  receiptWarnings,
  unbilledReceipts,
  rules,
  onRules,
  three,
  decisions,
  edit,
}: {
  bills: Bill[];
  receiptWarnings: ReceiptWarning[];
  unbilledReceipts: UnbilledReceipt[];
  rules: Rules;
  onRules: (r: Rules) => void;
  three: boolean;
  decisions: Decisions;
  edit: (k: string, d: Decision) => void;
}) {
  const [tab, setTab] = useState<"exceptions" | "clean" | "paid" | "credits">("exceptions"),
    [expanded, expand] = useState(""),
    [page, paginate] = useState(0),
    [menu, setMenu] = useState("");
  const openBills = bills.filter((b) => !b.paid && !b.credit),
    credits = bills.filter((b) => !b.paid && b.credit),
    creditGap = credits.reduce((s, b) => s + b.creditGap, 0n),
    history = bills.filter((b) => b.paid),
    exceptions = openBills.filter((b) => b.issues.length),
    cleanBills = openBills.filter((b) => !b.issues.length),
    risk = exceptions.reduce((s, b) => s + b.risk, 0n),
    unverified = exceptions.reduce((s, b) => s + b.unverified, 0n),
    approved = openBills.filter((b) => payable(b, decisions[b.id])).length,
    shown = tab === "credits" ? credits : tab === "paid" ? history : tab === "clean" ? cleanBills : exceptions,
    limit = 30,
    offset = Math.min(page, Math.max(0, Math.ceil(shown.length / limit) - 1)),
    dest = target();
  const flip = (name: string) => setMenu(menu === name ? "" : name);
  function exportFile(ok: boolean | "credits", xlsx = false) {
    saveTable(
      ok === "credits" ? "credit-memos" : ok ? "approved-bills" : "exception-report",
      report(bills, decisions, ok, xlsx),
      xlsx,
    );
    setMenu("");
  }
  return (
    <>
      <div className="report-head">
        <div>
          <span className="eyebrow">02 / Review results</span>
          <h2>
            {exceptions.length}{" "}
            {exceptions.length === 1 ? "exception" : "exceptions"}{" "}
            <span className="subtitle">· {usd(risk)} at risk</span>
          </h2>
          <p>
            {openBills.length} {bills.some((b) => b.voucher) ? "open vouchers" : "invoices checked"}
            {history.length > 0 ? ` · ${history.length} already paid` : ""} ·{" "}
            {three
              ? "3-way match"
              : "2-way match · receipt quantities not checked"}{" "}
            · Select an invoice to see the evidence.
          </p>
          {creditGap > 0n && <p>{usd(creditGap)} additional credit requested</p>}
          {unverified > 0n && <p className="warn">{usd(unverified)} without a matching PO</p>}
        </div>
        <div className="actions">
          <button
            aria-expanded={menu === "rules"}
            onClick={() => flip("rules")}
          >
            <SlidersHorizontal /> Rules
          </button>
          <button
            className="primary"
            aria-expanded={menu === "export"}
            onClick={() => flip("export")}
          >
            <Download /> Export <ChevronDown />
          </button>
        </div>
      </div>
      {receiptWarnings.length > 0 && (
        <details className="panel receipt-warnings" open>
          <summary>
            <strong className="warn">
              Negative net receipts · {receiptWarnings.length}
            </strong>
          </summary>
          <p>
            Check the receiving and return ledger. Negative balances count as
            zero available to match.
          </p>
          <ul>
            {receiptWarnings.map(({ po, sku, quantity }) => (
              <li key={JSON.stringify([po, sku])}>
                {po || "No PO number"} · {sku || "No SKU"}: {dec(quantity)} net received
              </li>
            ))}
          </ul>
        </details>
      )}
      {unbilledReceipts.length > 0 && (
        <details className="panel receipt-warnings">
          <summary>
            <strong>Posted receipts with no linked bill · {unbilledReceipts.length}</strong>
          </summary>
          <p>Check whether these purchase orders have been invoiced. These receipts are outside the payment queue.</p>
          <ul>
            {unbilledReceipts.map(({ po, sku, quantity }) => (
              <li key={JSON.stringify([po, sku])}>
                {po} · {sku || "No SKU"}: {dec(quantity)} net received
              </li>
            ))}
          </ul>
        </details>
      )}
      {menu === "rules" && (
        <div className="panel">
          <label>
            Price tolerance{" "}
            <select
              value={rules.price}
              onChange={(e) =>
                onRules({ ...rules, price: e.target.value as Rules["price"] })
              }
            >
              {Object.entries({
                default: "Greater of $0.02 or 0.5%",
                strict: "Strict ($0.00)",
                "1%": "1%",
                "2%": "2%",
              }).map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          </label>
          <label>
            Freight tolerance ($){" "}
            <input
              type="number"
              min="0"
              step="0.01"
              value={rules.freight}
              onChange={(e) => {
                try {
                  fixed(e.target.value || "0");
                  onRules({ ...rules, freight: e.target.value || "0" });
                } catch {
                  /* keep last valid value */
                }
              }}
            />
          </label>
          <small>Changing rules clears previous approvals for review.</small>
        </div>
      )}
      {menu === "export" && (
        <div className="panel exports">
          <button
            disabled={approved === openBills.length}
            onClick={() => exportFile(false)}
          >
            Dispute report · CSV ({openBills.length - approved})
          </button>
          <button
            disabled={approved === openBills.length}
            onClick={() => exportFile(false, true)}
          >
            Dispute report · Excel
          </button>
          <button disabled={!approved} onClick={() => exportFile(true)}>
            Approved bills · CSV ({approved})
          </button>
          {!!credits.length && <button onClick={() => exportFile("credits")}>
            Credit memos · CSV ({credits.length})
          </button>}
        </div>
      )}
      <div className="tabs">
        {(["exceptions", "clean", ...(credits.length ? ["credits"] as const : []), ...(history.length ? ["paid"] as const : [])] as const).map((v) => (
          <button
            key={String(v)}
            aria-pressed={tab === v}
            onClick={() => {
              setTab(v);
              paginate(0);
            }}
          >
            {v === "credits" ? "Credit memos" : v === "paid" ? "Already paid" : v === "clean" ? "Matched & clean" : "Exceptions only"}{" "}
            <b>{v === "credits" ? credits.length : v === "paid" ? history.length : v === "clean" ? cleanBills.length : exceptions.length}</b>
          </button>
        ))}
      </div>
      <table className="report">
        <thead>
          <tr>
            <th>Invoice / vendor</th>
            <th>Finding</th>
            <th>At risk</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {shown.slice(offset * limit, (offset + 1) * limit).map((b) => {
            const open = expanded === b.id,
              d = decisions[b.id],
              main = b.issues.find((i) => i.critical) || b.issues[0];
            return (
              <Fragment key={b.id}>
                <tr>
                  <td>
                    <button
                      className="bill-open"
                      aria-expanded={open}
                      aria-label={`Review ${b.number}${b.voucher ? ` (${b.voucher})` : ""}`}
                      onClick={() => expand(open ? "" : b.id)}
                    >
                      {open ? <ChevronDown /> : <ChevronRight />}
                      <span>
                        <strong>{b.number}</strong>
                        {b.voucher && <small>{b.voucher}</small>}
                        <small>{b.vendor}</small>
                      </span>
                    </button>
                  </td>
                  <td>
                    <span
                      className={
                        main ? (main.critical ? "critical" : "warn") : "muted"
                      }
                    >
                      ●{" "}
                    </span>
                    {main?.message || (b.paid ? "Included in billed-to-date; excluded from this check run." : b.credit ? `Apply ${usd(b.total)} credit${b.lines[0].original_invoice ? ` against ${b.lines[0].original_invoice}` : ""}.` : "Price and quantity matched.")}
                    <MoreFindings issues={b.issues.filter((issue) => issue !== main)} />
                  </td>
                  <td className={"money " + (!b.paid && b.risk ? "critical" : "")}>
                    {b.paid ? "—" : b.risk === 0n && b.unverified > 0n
                      ? <ToVerify amount={b.unverified} />
                      : usd(b.risk)}
                  </td>
                  <td>{status(b, d)}</td>
                </tr>
                {open && (
                  <tr className="detail">
                    <td colSpan={4}>
                      <h3>
                        {main
                          ? "Why this invoice was flagged"
                          : "Matched invoice evidence"}
                      </h3>
                      <Findings bill={b} />
                      <div className="evidence">
                        <Evidence
                          title="Purchase order"
                          rows={b.orders}
                          kind="po"
                        />
                        <Evidence
                          title="Receipts"
                          rows={b.receipts}
                          kind="receipt"
                        />
                        <Evidence
                          title="Vendor bill"
                          rows={b.lines}
                          kind="bill"
                        />
                      </div>
                      {!b.paid && !b.credit && <div className="triage">
                        <label>
                          Audit note{" "}
                          <input
                            value={d?.note || ""}
                            placeholder="Add context for the report…"
                            onChange={(e) =>
                              edit(b.id, { ...d, note: e.target.value })
                            }
                          />
                        </label>
                        <label>
                          Review decision{" "}
                          <select
                            value={d?.state || ""}
                            onChange={(e) =>
                              edit(b.id, {
                                ...d,
                                state: e.target.value as Decision["state"],
                              })
                            }
                          >
                            <option value="">Default: {status(b)}</option>
                            <option value="hold">Hold / Dispute</option>
                            <option value="approved">Approve variance</option>
                          </select>
                        </label>
                      </div>}
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
      {!shown.length && (
        <p className="empty">
          {tab === "clean"
            ? "No clean invoices in this batch."
            : "No exceptions found with these rules."}
        </p>
      )}
      {shown.length > limit && (
        <div className="panel">
          <button disabled={!offset} onClick={() => paginate(offset - 1)}>
            Previous
          </button>{" "}
          Page {offset + 1} of {Math.ceil(shown.length / limit)}{" "}
          <button
            disabled={(offset + 1) * limit >= shown.length}
            onClick={() => paginate(offset + 1)}
          >
            Next
          </button>
        </div>
      )}
      {!!exceptions.length && (
        <aside className="cta">
          <span>
            <b>{usd(risk)} flagged.</b> Run this check every week with dutifly.
          </span>
          <a href={dest.url} target="_blank" rel="noopener noreferrer">
            {dest.label} <ArrowUpRight size={14} />
          </a>
        </aside>
      )}
    </>
  );
}
