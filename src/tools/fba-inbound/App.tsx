import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowDownToLine,
  ArrowRight,
  ArrowUpRight,
  Check,
  Clipboard,
  FileSpreadsheet,
  LockKeyhole,
  Package,
  Receipt,
  RotateCcw,
  Upload,
} from "lucide-react";
import "../../style.css";
import "./fba.css";
import { saveTable, saveWorkbook } from "../../lib/files";
import { dec, fixed, usd } from "../../lib/money";
import {
  columnInfo,
  parseInputs,
  reportKind,
  summaryHelp,
  slots,
  swapSlots,
  titles,
  type Columns,
  type Sheet,
  type Slot,
} from "./input";
import { readSheets } from "./readFile";
import {
  defaults,
  iso,
  reconcile,
  today,
  type Line,
  type Reconciliation,
  type Stage,
} from "./engine";
import { sampleAsOf, sampleSheets } from "./sampleData";
import {
  caseDraft,
  paymentDetail,
  receiptEquation,
  reportGrids,
  selectReport,
  totals,
  type Report,
} from "./reports";

const query = new URLSearchParams(location.search),
  embed = query.get("embed") === "1";
document.documentElement.classList.toggle("embed", embed);
const theme = document.querySelector<HTMLSelectElement>("#theme")!;
theme.value = ["dark", "light", "auto"].includes(query.get("theme") || "")
  ? query.get("theme")!
  : embed
    ? "light"
    : "auto";
theme.onchange = () => {
  document.documentElement.dataset.theme = theme.value;
};
theme.dispatchEvent(new Event("change"));

const hints = {
  shipped: "Packing lists or Amazon shipment exports",
  ledger: "Seller Central · Detailed View",
  paid: "Deduct eligible prior payments",
};
const labels = {
  ready: "Claim candidates",
  wait: "In receiving / Wait",
  review: "Needs review",
  clean: "Matched & reimbursed",
};
const queue: Stage[] = ["ready", "wait", "review", "clean"];
type Upload = {
  id: string;
  file: string;
  sheet: Sheet;
  options: Sheet[];
  columns?: Columns;
};
type Files = Partial<Record<Slot, Upload[]>>;
function ColumnMapping({
  slot,
  upload,
  change,
}: {
  slot: Slot;
  upload: Upload;
  change: (columns?: Columns) => void;
}) {
  const info = useMemo(
    () => columnInfo(slot, { ...upload.sheet, columns: upload.columns }),
    [slot, upload.sheet, upload.columns],
  );
  const [opened, setOpened] = useState(false);
  if (info.blocked) return null;
  const isOpen = !!info.issue || opened;
  return (
    <div className="fba-columns">
      <button
        type="button"
        onClick={() => setOpened(!isOpen)}
        aria-expanded={isOpen}
        disabled={!!info.issue}
      >
        Columns
      </button>
      {isOpen && (
        <>
          {info.issue && <p role="alert">{info.issue}</p>}
          {slot === "shipped" && (
            <small>
              Map quantities to individual units shipped. Use a carton, box or
              case column only if it contains the piece count.
            </small>
          )}
          {info.candidates.length > 1 && (
            <label>
              Header row
              <select
                aria-label="Header row"
                value={info.header}
                onChange={(e) => {
                  setOpened(true);
                  change({ header: Number(e.target.value) });
                }}
              >
                {info.candidates.map(({ i }) => (
                  <option key={i} value={i}>
                    Row {i + 1} ·{" "}
                    {upload.sheet.grid[i]
                      .filter(Boolean)
                      .slice(0, 4)
                      .join(", ")
                      .slice(0, 75)}
                  </option>
                ))}
              </select>
            </label>
          )}
          <div className="fba-column-fields">
            {info.fields.map(({ key, label }) => (
              <label key={key}>
                {label}
                <select
                  aria-label={label}
                  value={info.mapped[key] ?? ""}
                  onChange={(e) => {
                    setOpened(true);
                    change({
                      ...upload.columns,
                      fields: {
                        ...upload.columns?.fields,
                        [key]:
                          e.target.value === "" ? null : Number(e.target.value),
                      },
                    });
                  }}
                >
                  <option value="">Not mapped</option>
                  {info.headings.map((heading, i) => (
                    <option key={i} value={i}>
                      {i + 1}. {heading || "(blank heading)"}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>
          {upload.columns && (
            <button type="button" onClick={() => change(undefined)}>
              Reset column mapping
            </button>
          )}
        </>
      )}
    </div>
  );
}
function FileCard({
  slot,
  files,
  error,
  busy,
  load,
  update,
}: {
  slot: Slot;
  files?: Upload[];
  error?: string;
  busy?: boolean;
  load: (files: File[]) => void;
  update: (files: Upload[]) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);
  const Icon = { shipped: Package, ledger: FileSpreadsheet, paid: Receipt }[
    slot
  ];
  return (
    <div
      className={`slot ${drag ? "drag" : ""} ${files?.length ? "loaded" : ""}`}
      onDragOver={(e) => {
        e.preventDefault();
        setDrag(true);
      }}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDrag(false);
        load(Array.from(e.dataTransfer.files));
      }}
    >
      <button
        type="button"
        className="slot-main"
        onClick={() => input.current?.click()}
        aria-label={`Choose ${titles[slot]} files`}
      >
        <span className="slot-top">
          <span className="doc-icon">
            <Icon />
          </span>
          <small>{slot === "paid" ? "Optional" : "Required"}</small>
        </span>
        <strong>{titles[slot]}</strong>
        <span className="hint">{hints[slot]}</span>
        <span className="slot-action">
          {files?.length ? <Check size={14} /> : <Upload size={14} />}{" "}
          {busy
            ? "Reading…"
            : files?.length
              ? `${files.length} ${files.length === 1 ? "file" : "files"} · ${slot === "shipped" ? "Add files" : "Replace file"}`
              : "Choose or drop file"}
        </span>
      </button>
      <input
        hidden
        ref={input}
        aria-label={`${titles[slot]} upload`}
        type="file"
        accept=".csv,.tsv,.txt,.xlsx,.xls"
        multiple={slot === "shipped"}
        onChange={(e) => {
          load(Array.from(e.target.files ?? []));
          e.target.value = "";
        }}
      />
      {(files?.length || error) && (
        <div className="file-options">
          {error && (
            <p role="alert">
              {error}{" "}
              <button onClick={() => update(files || [])}>Dismiss</button>
            </p>
          )}
          {files?.map((u) => (
            <div className="fba-source" key={u.id}>
              <small>{u.file}</small>
              {u.options.length > 1 && (
                <label>
                  Worksheet
                  <select
                    value={u.options.indexOf(u.sheet)}
                    onChange={(e) =>
                      update(
                        files.map((f) =>
                          f !== u
                            ? f
                            : {
                                ...u,
                                sheet: u.options[Number(e.target.value)],
                                columns: undefined,
                              },
                        ),
                      )
                    }
                  >
                    {u.options.map((s, i) => (
                      <option value={i} key={i}>
                        {s.name.split(" · ").at(-1)}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <ColumnMapping
                key={u.sheet.name}
                slot={slot}
                upload={u}
                change={(columns) =>
                  update(files.map((f) => (f === u ? { ...u, columns } : f)))
                }
              />
              <button
                aria-label={`Remove ${u.file}`}
                onClick={() => update(files.filter((f) => f !== u))}
              >
                Remove
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
function NumberControl({
  label,
  value,
  onValue,
  note,
}: {
  label: string;
  value: bigint;
  onValue: (n: bigint) => void;
  note?: string;
}) {
  const description = useId();
  const [draft, text] = useState(dec(value));
  const [focus, setFocus] = useState(false);
  const [error, setError] = useState(false);
  return (
    <label>
      {label}
      <input
        type="text"
        inputMode="decimal"
        aria-label={label}
        value={focus ? draft : dec(value)}
        aria-invalid={error}
        aria-describedby={error || note ? description : undefined}
        onFocus={() => {
          text(dec(value));
          setFocus(true);
        }}
        onBlur={() => setFocus(false)}
        onChange={(e) => {
          const v = e.target.value;
          text(v);
          try {
            if (!/^(?:\d+(?:\.\d{0,4})?|\.\d{1,4})$/.test(v)) throw Error();
            onValue(fixed(v));
            setError(false);
          } catch {
            setError(true);
          }
        }}
      />
      {error ? (
        <small id={description} className="critical">
          Enter a valid USD value.
        </small>
      ) : (
        note && <small id={description}>{note}</small>
      )}
    </label>
  );
}
function lineFinding(l: Line) {
  return [
    l.missing ? `${l.missing} missing` : "",
    l.damaged ? `${l.damaged} inbound-damaged` : "",
    l.excess ? `+${l.excess} overage` : "",
    !l.claim && !l.excess
      ? l.reimbursed
        ? `✓ Reimbursed · ${l.reimbursed} units`
        : "No open discrepancy"
      : "",
  ]
    .filter(Boolean)
    .join(" · ");
}
function Review({
  result,
  onPrice,
  rules,
  updateRules,
}: {
  result: Reconciliation;
  onPrice: (l: Line, n: bigint) => void;
  rules: typeof defaults;
  updateRules: (r: typeof defaults) => void;
}) {
  const [tab, setTab] = useState<Stage>("ready"),
    [skuView, setSkuView] = useState(false);
  const [showRules, setRules] = useState(false);
  const [showExport, setExport] = useState(false);
  const exportButton = useRef<HTMLButtonElement>(null);
  const [expanded, expand] = useState<string[]>([]);
  const [feedback, setFeedback] = useState(""),
    [fallback, setFallback] = useState("");
  const [requestedTab, setRequestedTab] = useState(false);
  const reports = useMemo(
    () => ({
      full: selectReport(result, "full"),
      ready: selectReport(result, "ready"),
      review: selectReport(result, "review"),
    }),
    [result],
  );
  const byStage = {
    ready: reports.ready.lines,
    review: reports.review.lines,
    wait: result.lines.filter((line) => line.stage === "wait"),
    clean: result.lines.filter((line) => line.stage === "clean"),
  };
  const amounts = (lines: Line[]) => lines.reduce((n, r) => n + r.amount, 0n);
  const selected = requestedTab
    ? tab
    : ((["ready", "review", "wait", "clean"] as const).find(
        (k) => byStage[k].length,
      ) ?? tab);
  const ready = byStage.ready,
    amount = amounts(ready);
  const action = [...ready, ...byStage.review].filter((l) => l.claim > 0);
  const { shipments: actionShip, missing, damaged } = totals(action);
  const reviewUnits = reports.review.units;
  const overage = byStage.review.reduce((sum, line) => sum + line.excess, 0);
  const reviewSummary =
    reviewUnits || !byStage.review.length
      ? `${reviewUnits} ${reviewUnits === 1 ? "needs" : "need"} review`
      : overage
        ? `${overage} overage ${overage === 1 ? "unit" : "units"} to review`
        : `${byStage.review.length} SKU ${byStage.review.length === 1 ? "line" : "lines"} to review`;
  const findings = [
    missing && `${missing} missing`,
    damaged && `${damaged} inbound-damaged`,
  ]
    .filter(Boolean)
    .join(" + ");
  const shipmentTotals = useMemo(() => {
    const totals = new Map<
      string,
      { shipped: number; received: number; lines: number }
    >();
    for (const l of result.lines) {
      const total = totals.get(l.shipment) ?? {
        shipped: 0,
        received: 0,
        lines: 0,
      };
      total.shipped += l.shipped;
      total.received += l.received;
      total.lines++;
      totals.set(l.shipment, total);
    }
    return totals;
  }, [result.lines]);
  const adjusted = ready.reduce(
    (n, l) => n + (l.offset?.amount ?? l.amount),
    0n,
  );
  const groupMap = new Map<string, Line[]>();
  const canDraft = (l: Line) =>
    l.stage === "review" &&
    l.claim > 0 &&
    l.status === "CLOSED" &&
    l.flags.includes("F03") &&
    l.anchor === undefined;
  for (const l of byStage[selected]) {
    const key = skuView ? l.fnsku || l.msku || l.asin : l.shipment;
    const g = groupMap.get(key);
    if (g) g.push(l);
    else groupMap.set(key, [l]);
  }
  function exportFile(report: Report, format: string) {
    const grids = reportGrids(report);
    if (format === "Excel") saveWorkbook(report.file, grids);
    else saveTable(report.file, grids[0][1]);
    setFeedback(`${report.label} exported as ${format} (${report.counts}).`);
    setExport(false);
    exportButton.current?.focus();
  }
  async function copy(lines: Line[], investigationOnly = false) {
    const text = caseDraft(lines, result.gross, investigationOnly);
    const draftName = investigationOnly ? "Investigation draft" : "Case draft";
    setFallback("");
    try {
      if (!navigator.clipboard) throw Error();
      await navigator.clipboard.writeText(text);
      setFeedback(`${draftName} copied for ${lines[0].shipment}.`);
      return;
    } catch {
      /* LAN HTTP clipboard fallback */
    }
    const box = document.createElement("textarea");
    box.value = text;
    box.style.cssText = "position:fixed;left:-9999px;top:0";
    const before = document.activeElement as HTMLElement;
    document.body.append(box);
    box.select();
    let copied = false;
    try {
      copied = document.execCommand("copy");
    } catch {
      /* fallback below */
    }
    box.remove();
    before?.focus();
    if (copied) setFeedback(`${draftName} copied for ${lines[0].shipment}.`);
    else {
      setFeedback("Select and copy the case draft below.");
      setFallback(text);
    }
  }
  return (
    <section className="fba-results">
      <div className="report-head">
        <div>
          <span className="eyebrow">02 / REVIEW RESULTS</span>
          <h2>
            {actionShip > 0
              ? `${actionShip} ${actionShip === 1 ? "shipment" : "shipments"} ${ready.length ? "with discrepancies" : actionShip === 1 ? "needs manual review" : "need manual review"} · ${findings} · ${usd(amounts(action))} estimated`
              : "No open missing or inbound-damaged units outside the receiving queue"}
          </h2>
          <p>
            {shipmentTotals.size}{" "}
            {shipmentTotals.size === 1 ? "shipment" : "shipments"} audited
            {` · ${reports.ready.units} ready for a case · ${reviewSummary}`}
            {result.gross && (
              <span className="fba-gross"> · Reimbursements not checked</span>
            )}
          </p>
        </div>
        <div className="actions fba-report-actions">
          <button
            onClick={() => setRules(!showRules)}
            aria-expanded={showRules}
          >
            Rules ▾
          </button>
          <div
            className="fba-export"
            onBlur={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget))
                setExport(false);
            }}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                setExport(false);
                exportButton.current?.focus();
              }
            }}
          >
            <button
              ref={exportButton}
              className="primary"
              onClick={() => setExport(!showExport)}
              aria-expanded={showExport}
            >
              <ArrowDownToLine /> Export ▾
            </button>
            {showExport && (
              <div
                className="fba-export-options"
                role="group"
                aria-label="Export options"
              >
                {Object.values(reports).map((report) => {
                  if (report.scope === "review" && !report.lines.length)
                    return null;
                  const formats =
                    report.scope === "review" ? ["CSV"] : ["Excel", "CSV"];
                  return formats.map((format) => (
                    <button
                      key={report.scope + format}
                      disabled={!report.lines.length}
                      onClick={() => exportFile(report, format)}
                    >
                      {report.label} · {format} <small>({report.counts})</small>
                    </button>
                  ));
                })}
              </div>
            )}
          </div>
        </div>
      </div>
      {showRules && (
        <div className="panel">
          <label>
            Review reminder (days)
            <select
              value={rules.reviewDays}
              onChange={(e) =>
                updateRules({ ...rules, reviewDays: Number(e.target.value) })
              }
            >
              {[60, 90, 180].map((n) => (
                <option key={n} value={n}>
                  {n} days
                </option>
              ))}
            </select>
            <small>
              Used to prioritize your review, not as the Seller Central filing
              deadline.
            </small>
          </label>
          <NumberControl
            label="Default unit cost (USD)"
            value={rules.defaultCost}
            onValue={(n) => updateRules({ ...rules, defaultCost: n })}
          />
        </div>
      )}
      <div className="tabs" aria-label="Reconciliation queues">
        {queue.map((k) => (
          <button
            key={k}
            aria-pressed={k === selected}
            onClick={() => {
              setRequestedTab(true);
              setTab(k);
              expand([]);
            }}
          >
            {labels[k]} <b>{new Set(byStage[k].map((l) => l.shipment)).size}</b>
            {k !== "clean" && byStage[k].some((l) => l.claim > 0) && (
              <small>
                {byStage[k].reduce((n, l) => n + l.claim, 0)} units ·{" "}
                {usd(amounts(byStage[k]))}
              </small>
            )}
          </button>
        ))}
        <label className="fba-group-by">
          Group by{" "}
          <select
            value={skuView ? "sku" : "shipment"}
            onChange={(event) => {
              setSkuView(event.target.value === "sku");
              expand([]);
            }}
          >
            <option value="shipment">Shipment</option>
            <option value="sku">SKU</option>
          </select>
        </label>
      </div>
      {result.warnings.length > 0 && (
        <details className="receipt-warnings fba-notes">
          <summary>
            {result.warnings.length} data-quality{" "}
            {result.warnings.length === 1 ? "note" : "notes"}
          </summary>
          <ul>
            {result.warnings.map((warning, index) => (
              <li key={index}>{warning}</li>
            ))}
          </ul>
        </details>
      )}
      {selected === "ready" && adjusted !== amount && (
        <p className="fba-caption">
          {usd(adjusted)} after possible SKU offsets on candidates
        </p>
      )}
      {selected === "wait" && (
        <p className="fba-caption">
          Monitor open shipments until receiving stabilizes or Seller Central
          marks them eligible for investigation.
        </p>
      )}
      {!groupMap.size && <p className="empty">No shipments in this queue.</p>}
      <div className="fba-list">
        {[...groupMap].map(([key, lines]) => {
          const opened = expanded.includes(key),
            urgent = lines.find((l) => l.flags.includes("F02")),
            past = lines.some((l) => l.flags.includes("F06"));
          const whole = skuView ? undefined : shipmentTotals.get(key);
          const queueShipped = lines.reduce((n, l) => n + l.shipped, 0);
          const queueReceived = lines.reduce((n, l) => n + l.received, 0);
          return (
            <article className="fba-group" key={key}>
              <div className="fba-group-head">
                <button
                  className="fba-group-toggle"
                  aria-expanded={opened}
                  onClick={() =>
                    expand(
                      opened
                        ? expanded.filter((k) => k !== key)
                        : [...expanded, key],
                    )
                  }
                >
                  <span aria-hidden="true">{opened ? "▾" : "▸"}</span>
                  <span>
                    <strong>{key}</strong>
                    <small>
                      {skuView
                        ? [...new Set(lines.map((l) => l.shipment))].join(", ")
                        : [
                            ...new Set(lines.map((l) => l.fc).filter(Boolean)),
                          ].join(", ") || "Destination not listed"}
                    </small>
                  </span>
                  <span>
                    <b>
                      {lines.length === 1
                        ? lineFinding(lines[0])
                        : `${lines.reduce((n, l) => n + l.claim, 0)} open units · ${lines.length} SKU lines`}
                    </b>
                    <small>
                      {whole && "Entire shipment: "}
                      {whole?.shipped ?? queueShipped} shipped /{" "}
                      {whole?.received ?? queueReceived} net received
                    </small>
                    {whole && whole.lines !== lines.length && (
                      <small>
                        This queue: {lines.length}{" "}
                        {lines.length === 1 ? "SKU" : "SKUs"} · {queueShipped}{" "}
                        shipped / {queueReceived} net received
                      </small>
                    )}
                    <small>
                      {[
                        lines.some((line) =>
                          line.events.some((event) => event.qty < 0),
                        ) && "Negative receipt reversal",
                        lines.some((line) => line.offset) &&
                          "Possible SKU mis-scan",
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </small>
                  </span>
                  <strong>{usd(amounts(lines))}</strong>
                </button>
                <div className="fba-group-action">
                  {urgent && (
                    <span className="fba-badge fba-urgent">
                      {urgent.left}d to internal reminder
                    </span>
                  )}
                  {past && (
                    <span className="fba-badge">Past internal reminder</span>
                  )}
                  {selected === "ready" && !skuView && (
                    <button
                      aria-label={`Copy Case for ${key}`}
                      onClick={() => void copy(lines)}
                    >
                      <Clipboard size={15} /> Copy Case
                    </button>
                  )}
                  {selected === "review" &&
                    !skuView &&
                    lines.some(canDraft) && (
                      <button
                        onClick={() => void copy(lines.filter(canDraft), true)}
                      >
                        <Clipboard size={15} /> Copy investigation draft
                      </button>
                    )}
                </div>
              </div>
              {opened && (
                <div className="fba-detail">
                  {lines.map((l) => (
                    <section key={l.key}>
                      <h3>
                        {l.sku}
                        {l.title && ` · ${l.title}`}
                      </h3>
                      <p>
                        <b className="fba-equation">{receiptEquation(l)}</b>
                      </p>
                      {l.payments.map((payment) => (
                        <p key={payment.source}>{paymentDetail(payment)}</p>
                      ))}
                      <p>
                        {l.basis === "Delivery date from file"
                          ? "Delivered"
                          : l.basis}
                        {l.anchor !== undefined && `: ${iso(l.anchor)}`}
                      </p>
                      <p>
                        {[
                          skuView && l.shipment,
                          l.fnsku && `FNSKU ${l.fnsku}`,
                          l.asin && `ASIN ${l.asin}`,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                      <p>
                        {[
                          l.bol && `BOL ${l.bol}`,
                          l.tracking && `Carrier PRO / tracking ${l.tracking}`,
                          `${l.boxRows} shipped ${l.boxRows === 1 ? "row" : "rows"}`,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                      {(l.damage > 0 || l.other !== 0) && (
                        <p>
                          {l.sellable} sellable or unspecified · {l.damage}{" "}
                          inbound damaged · {l.other} other
                        </p>
                      )}
                      {l.offset && (
                        <p className="fba-badge">
                          Sibling overage: {l.offset.siblings}. Estimate after
                          possible offset: {usd(l.offset.amount)}.
                        </p>
                      )}
                      {l.notes.length > 0 && (
                        <ul>
                          {l.notes.map((s) => (
                            <li key={s}>{s}</li>
                          ))}
                        </ul>
                      )}
                      <details
                        className="fba-trail"
                        open={l.events.length <= 12 || undefined}
                      >
                        <summary>
                          Receipt evidence · {l.events.length}{" "}
                          {l.events.length === 1 ? "event" : "events"}
                        </summary>
                        {l.events.length ? (
                          <div className="fba-scroll">
                            <table>
                              <thead>
                                <tr>
                                  <th>Date</th>
                                  <th>FC</th>
                                  <th>Units</th>
                                  <th>Disposition</th>
                                </tr>
                              </thead>
                              <tbody>
                                {l.events.map((r, i) => (
                                  <tr key={i}>
                                    <td>{iso(r.date)}</td>
                                    <td>{r.fc || "—"}</td>
                                    <td className={r.qty < 0 ? "critical" : ""}>
                                      {r.qty > 0 ? "+" : ""}
                                      {r.qty}
                                    </td>
                                    <td>{r.disposition}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        ) : (
                          <p>
                            No matching receipt events in the supplied ledger.
                          </p>
                        )}
                      </details>
                      <div className="actions fba-inline-cost">
                        <NumberControl
                          label="Unit cost (USD)"
                          value={l.cost}
                          onValue={(n) => onPrice(l, n)}
                          note={
                            l.defaultCost ? "Uses estimated default" : undefined
                          }
                        />
                        {selected === "ready" && skuView && (
                          <button
                            aria-label={`Copy Case for ${l.shipment}`}
                            onClick={() => void copy([l])}
                          >
                            <Clipboard size={15} /> Copy Case
                          </button>
                        )}
                        {skuView && canDraft(l) && (
                          <button onClick={() => void copy([l], true)}>
                            <Clipboard size={15} /> Copy investigation draft
                          </button>
                        )}
                      </div>
                    </section>
                  ))}
                </div>
              )}
            </article>
          );
        })}
      </div>
      <p role="status" className="fba-caption">
        {feedback}
      </p>
      {fallback && (
        <label>
          Case draft (copy manually)
          <textarea
            className="fba-draft"
            autoFocus
            readOnly
            value={fallback}
            onFocus={(e) => e.currentTarget.select()}
          />
        </label>
      )}
      <aside className="cta">
        <span>
          <b>
            {findings || "0 missing"}{" "}
            {missing + damaged === 1 ? "unit" : "units"} ({usd(amounts(action))}
            ).
          </b>{" "}
          Run this check every week with dutifly.
        </span>
        <a
          href={
            import.meta.env.VITE_DOWNLOAD_URL ||
            "https://www.dutifly.com/en#start"
          }
          target="_blank"
          rel="noopener noreferrer"
        >
          Explore dutifly desktop <ArrowUpRight size={14} />
        </a>
      </aside>
    </section>
  );
}

function App() {
  const [files, setFiles] = useState<Files>({}),
    [busy, setBusy] = useState<Partial<Record<Slot, boolean>>>({}),
    [errors, setErrors] = useState<Partial<Record<Slot, string>>>({});
  const [demo, setDemo] = useState(false),
    [editing, setEditing] = useState(false),
    [notice, setNotice] = useState("");
  const [rules, setRules] = useState(defaults),
    [prices, setPrices] = useState(new Map<string, bigint>());
  const tickets = useRef<Record<Slot, number>>({
    shipped: 0,
    ledger: 0,
    paid: 0,
  });
  const blocked =
    Object.values(busy).some(Boolean) || Object.values(errors).some(Boolean);
  const swapped = swapSlots(files.shipped, files.ledger);
  const settled: Files = swapped
    ? { shipped: files.ledger, ledger: files.shipped, paid: files.paid }
    : files;
  const withColumns = (u: Upload) => ({ ...u.sheet, columns: u.columns });
  const prepare = useMemo(() => {
    if (
      Object.values(files).some((group) =>
        group?.some((f) => reportKind(f.sheet) === "summary"),
      )
    )
      return { error: summaryHelp };
    if (blocked || !files.shipped?.length || !files.ledger?.length) return {};
    const source = swapped
      ? { shipped: files.ledger!, ledger: files.shipped! }
      : { shipped: files.shipped, ledger: files.ledger };
    if (source.ledger.length > 1)
      return { error: "Choose one Inventory Ledger file." };
    try {
      return {
        inputs: parseInputs(
          source.shipped.map(withColumns),
          withColumns(source.ledger[0]),
          files.paid?.[0] ? withColumns(files.paid[0]) : undefined,
        ),
      };
    } catch (e) {
      return { error: (e as Error).message };
    }
  }, [blocked, files, swapped]);
  const asOf = demo ? sampleAsOf : today();
  const result = useMemo(
    () =>
      prepare.inputs && !editing
        ? reconcile(prepare.inputs, rules, asOf, prices)
        : undefined,
    [prepare.inputs, rules, asOf, prices, editing],
  );
  useEffect(() => {
    if (!embed || parent === window) return;
    let last = 0;
    const notify = () => {
      const height = Math.ceil(document.body.getBoundingClientRect().height);
      if (last !== height) {
        parent.postMessage({ type: "dutifly:resize", height }, "*");
        last = height;
      }
    };
    const observer = new ResizeObserver(notify);
    observer.observe(document.body);
    notify();
    return () => observer.disconnect();
  }, []);
  function invalidate() {
    for (const k of slots) tickets.current[k]++;
    setErrors({});
    setBusy({});
  }
  function reset() {
    invalidate();
    setFiles({});
    setRules(defaults);
    setPrices(new Map());
    setEditing(false);
    setDemo(false);
    setNotice("");
  }
  function sample() {
    invalidate();
    setRules(defaults);
    setPrices(new Map());
    setNotice("");
    setFiles(
      Object.fromEntries(
        slots.map((k) => [
          k,
          [
            {
              id: k,
              file: sampleSheets[k].name,
              sheet: sampleSheets[k],
              options: [sampleSheets[k]],
            },
          ],
        ]),
      ),
    );
    setDemo(true);
    setEditing(false);
  }
  async function load(slot: Slot, selection: File[]) {
    if (!selection.length) return;
    const ticket = ++tickets.current[slot];
    setNotice("");
    setPrices(new Map());
    setErrors((s) => ({ ...s, [slot]: undefined }));
    setBusy((s) => ({ ...s, [slot]: true }));
    try {
      const allowed = slot === "shipped" ? 50 : 1;
      if (selection.length > allowed)
        throw Error(
          `Choose up to ${allowed} ${allowed === 1 ? "file" : "files"} for this slot.`,
        );
      if (
        selection.some((f) => f.size > 30_000_000) ||
        selection.reduce((n, f) => n + f.size, 0) > 75_000_000
      )
        throw Error(
          "File limit: 30 MB per file and 75 MB per selection. Export a smaller batch.",
        );
      const next: Upload[] = [];
      for (const f of selection) {
        const options = await readSheets(f);
        if (tickets.current[slot] !== ticket) return;
        next.push({
          id: JSON.stringify([f.name, f.size, f.lastModified]),
          file: f.name,
          options,
          sheet: options.find((s) => reportKind(s) === slot) ?? options[0],
        });
      }
      if (
        slot === "shipped" &&
        new Set([...(files.shipped ?? []), ...next].map((x) => x.id)).size >
          allowed
      )
        throw Error(
          "Up to 50 shipped files are supported. Remove a file before adding more.",
        );
      setFiles((old) => {
        const isShippedOrCustom = (f: Upload) =>
          [undefined, "shipped"].includes(reportKind(f.sheet));
        if (
          slot !== "shipped" ||
          next.some((f) => !isShippedOrCustom(f)) ||
          old.shipped?.some((f) => !isShippedOrCustom(f))
        )
          return { ...old, [slot]: next };
        const uniq = new Map(
          [...(old.shipped ?? []), ...next].map((x) => [x.id, x]),
        );
        return { ...old, [slot]: [...uniq.values()] };
      });
    } catch (e) {
      if (tickets.current[slot] === ticket)
        setErrors((s) => ({ ...s, [slot]: (e as Error).message }));
    } finally {
      if (tickets.current[slot] === ticket)
        setBusy((s) => ({ ...s, [slot]: false }));
    }
  }
  const fileCount = slots.reduce(
    (count, slot) => count + (files[slot]?.length ?? 0),
    0,
  );
  return (
    <div className="surface fba-workbench">
      {result ? (
        <>
          <div className="filebar">
            <span>
              <Check size={15} /> {demo ? "Sample data" : "Your files"} ·{" "}
              {fileCount} files loaded · {result.eventCount} ledger events
            </span>
            <div>
              {!demo && (
                <button
                  onClick={() => {
                    if (swapped) setFiles(settled);
                    setNotice("");
                    setEditing(true);
                  }}
                >
                  Change files
                </button>
              )}
              <button onClick={reset}>
                <RotateCcw size={14} />{" "}
                {demo ? "Use my own files" : "Start over"}
              </button>
            </div>
          </div>
          {(swapped || notice) && (
            <p role="status" className="fba-caption">
              {swapped ? "Swapped file slots automatically." : notice}
            </p>
          )}
          <Review
            result={result}
            onPrice={(l, n) => setPrices((m) => new Map(m).set(l.key, n))}
            rules={rules}
            updateRules={setRules}
          />
        </>
      ) : (
        <>
          <div className="work-intro">
            <div>
              <span className="eyebrow">01 / ADD YOUR REPORTS</span>
              <h2>What shipped versus what was received?</h2>
            </div>
            <span className="formats">CSV / TSV / TXT / XLSX / XLS</span>
          </div>
          <div className="slots">
            {slots.map((slot) => (
              <FileCard
                key={slot}
                slot={slot}
                files={files[slot]}
                error={errors[slot]}
                busy={busy[slot]}
                load={(f) => void load(slot, f)}
                update={(f) => {
                  setPrices(new Map());
                  setFiles((s) => ({ ...s, [slot]: f }));
                  setErrors((s) => ({ ...s, [slot]: undefined }));
                }}
              />
            ))}
          </div>
          {notice && <p role="status">{notice}</p>}
          {swapped && (
            <div className="panel fba-swap">
              <span>Shipment and ledger files are in opposite slots.</span>
              <button
                type="button"
                disabled={blocked}
                onClick={() => {
                  setFiles(settled);
                  setNotice("Swapped file slots.");
                }}
              >
                Swap slots
              </button>
            </div>
          )}
          {prepare.error && !swapped && (
            <p className="critical" role="alert">
              {prepare.error}
            </p>
          )}
          <div className="sample-row">
            {!fileCount && !blocked ? (
              <>
                <div>
                  <b>No files handy?</b>
                  <small>
                    Try eight shipments with cross-warehouse receipt activity.
                  </small>
                </div>
                <button className="primary" onClick={sample}>
                  Try sample data <ArrowRight />
                </button>
              </>
            ) : (
              <>
                <span aria-live="polite">
                  {Object.values(busy).some(Boolean)
                    ? "Reading files…"
                    : blocked || prepare.error
                      ? "Check the highlighted files."
                      : !files.shipped?.length
                        ? "Next: add your shipment export."
                        : !files.ledger?.length
                          ? "Next: add the detailed Inventory Ledger."
                          : "Ready to compare your files."}
                </span>
                <div className="actions">
                  {editing && (
                    <button
                      className="primary"
                      disabled={!prepare.inputs}
                      onClick={() => setEditing(false)}
                    >
                      View results <ArrowRight />
                    </button>
                  )}
                  <button onClick={reset}>Clear files</button>
                </div>
              </>
            )}
          </div>
        </>
      )}
      <div className="privacy">
        <LockKeyhole size={15} />
        <span>
          Processed in your browser · <b>0 bytes uploaded</b>
        </span>
      </div>
      <details className="templates">
        <summary>
          <ArrowDownToLine size={14} /> Download sample files
        </summary>
        <div>
          {slots.map((k) => (
            <button
              key={k}
              onClick={() =>
                saveTable(
                  sampleSheets[k].name.replace(".csv", ""),
                  sampleSheets[k].grid,
                )
              }
            >
              {titles[k]} CSV ↓
            </button>
          ))}
        </div>
      </details>
    </div>
  );
}
createRoot(document.getElementById("workbench")!).render(<App />);
