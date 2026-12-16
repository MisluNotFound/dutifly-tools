import { dollars, usd } from "../../lib/money";
import { iso, type Line, type Reconciliation } from "./engine";
import type { Paid } from "./input";

export function receiptEquation(line: Line) {
  const reversal = line.events.reduce(
    (sum, event) => sum - Math.min(event.qty, 0),
    0,
  );
  const detail = reversal ? ` (${line.received + reversal} − ${reversal})` : "";
  const received = `${line.received} received${detail}`;
  if (line.excess)
    return `${received} − ${line.shipped} shipped = ${line.excess} overage`;
  const credited = line.missingGross - line.missing;
  const deduction = credited ? ` − ${credited} reimbursed` : "";
  const balance =
    line.received < 0
      ? `${line.shipped} shipped · ${received} · ${line.missing} missing (capped at shipped units)`
      : `${line.shipped} shipped − ${received}${deduction} = ${line.missing} missing`;
  return line.damage
    ? `${balance} · ${line.damaged} inbound-damaged unpaid`
    : balance;
}

export function paymentDetail(payment: Paid) {
  const { id, qty, cash, inventory, amount } = payment;
  const value = amount === undefined ? "" : usd(amount / 100n);
  const parts = [
    cash && `${cash} cash${value ? ` ${value}` : ""}`,
    inventory && `${inventory} inventory`,
  ].filter(Boolean);
  const split =
    parts.length && (cash ?? 0) + (inventory ?? 0) === qty
      ? parts.join(" + ")
      : value;
  return `${id || "ID not listed"} · ${qty} ${Math.abs(qty) === 1 ? "unit" : "units"}${split ? ` (${split})` : ""}`;
}

export function totals(lines: Line[]) {
  const shipments = new Set(lines.map((line) => line.shipment)).size;
  const missing = lines.reduce((sum, line) => sum + line.missing, 0);
  const damaged = lines.reduce((sum, line) => sum + line.damaged, 0);
  return { shipments, missing, damaged, units: missing + damaged };
}

const reports = {
  full: { label: "Full reconciliation", file: "fba-inbound-reconciliation" },
  ready: { label: "Claim candidates only", file: "fba-claim-pack" },
  review: { label: "Needs review only", file: "fba-needs-review" },
};

export function selectReport(
  result: Reconciliation,
  scope: keyof typeof reports,
) {
  const lines =
    scope === "full"
      ? result.lines
      : result.lines.filter((line) => line.stage === scope);
  const { shipments, missing, damaged, units } = totals(lines);
  const counts = `${shipments} ${shipments === 1 ? "shipment" : "shipments"} · ${missing} missing${damaged ? ` + ${damaged} inbound-damaged` : ""}`;
  return {
    ...reports[scope],
    scope,
    lines,
    counts,
    units,
    gross: result.gross,
    asOf: result.asOf,
  };
}
export type Report = ReturnType<typeof selectReport>;

export function caseDraft(
  lines: Line[],
  gross = false,
  investigationOnly = false,
) {
  const first = lines[0];
  const count = lines.reduce((n, l) => n + l.claim, 0);
  const bols = [...new Set(lines.map((l) => l.bol).filter(Boolean))];
  const tracking = [...new Set(lines.map((l) => l.tracking).filter(Boolean))];
  const details = lines.map((l) =>
    [
      `FNSKU / MSKU / ASIN: ${[l.fnsku || "—", l.msku || "—", l.asin || "—"].join(" / ")}`,
      ...(l.title ? [`Product: ${l.title}`] : []),
      `Units shipped: ${l.shipped}; net units received per Inventory Ledger: ${l.received}.`,
      ...l.events.map(
        (e) =>
          `  ${iso(e.date)} at ${e.fc || "FC not shown"}: ${e.qty > 0 ? "+" : ""}${e.qty} units (${e.qty < 0 ? "negative receipt adjustment; " : "receipt; "}${e.disposition}).`,
      ),
      ...(!l.events.length
        ? ["  No associated receipt events were found in the supplied report."]
        : []),
      gross
        ? "Prior reimbursements have not been checked against a supplied report."
        : `Inbound units reimbursed in supplied records: ${l.reimbursed}${l.payments.length ? ` (${[...new Set(l.payments.map((p) => p.id).filter(Boolean))].join(", ") || "ID not listed"})` : ""}.`,
      `Units requested for investigation: ${l.missing} missing; ${l.damaged} inbound-damaged.`,
      ...(l.offset
        ? [
            `Please also review these same-shipment SKU overages: ${l.offset.siblings}.`,
          ]
        : []),
    ].join("\n"),
  );
  return [
    `Subject: Inbound Shipment Discrepancy — ${first.shipment} (${count} units)`,
    "Hello Seller Support,",
    investigationOnly
      ? `Please confirm the verified delivery date and investigation eligibility for shipment ${first.shipment}. The units below are provisional and are provided for investigation only.`
      : `Please investigate the inbound quantity discrepancy for shipment ${first.shipment}.`,
    ...(first.fc ? [`Destination FC: ${first.fc}`] : []),
    ...(bols.length ? [`Carrier BOL: ${bols.join(" / ")}`] : []),
    ...(tracking.length
      ? [`Carrier PRO / tracking: ${tracking.join(" / ")}`]
      : []),
    ...details,
    "Supporting documents to attach: signed carrier BOL/POD and proof of inventory ownership (supplier invoice or packing slip as applicable).",
    "Thank you.",
  ].join("\n\n");
}

export function reportGrids(result: Report): [string, string[][]][] {
  const { lines } = result;
  const rows = [
    [
      "Shipment ID",
      "FNSKU",
      "MSKU",
      "ASIN",
      "Product",
      "Status",
      "Queue",
      "Rules",
      "Destination FC",
      "BOL / tracking",
      "Box rows",
      "Shipped",
      "Net receipts",
      "Sellable or unspecified",
      "Inbound damaged",
      "Other disposition",
      "Overage",
      "Missing before reimbursements",
      "Reimbursed units",
      "Reimbursements USD",
      "Unpaid missing",
      "Unpaid inbound damaged",
      "Units to review",
      "Unit cost USD",
      "Uses default cost",
      "Est. USD",
      "Sibling SKU overages",
      "Est. after possible offset USD",
      "Date basis",
      "Basis date",
      "Internal review date",
      "As of",
      "Notes",
      "BOL",
      "Carrier PRO / tracking",
      "Reimbursement report",
    ],
    ...lines.map((l) =>
      [
        l.shipment,
        l.fnsku,
        l.msku,
        l.asin,
        l.title,
        l.status,
        l.stage,
        l.flags.join(", "),
        l.fc,
        [l.bol, l.tracking].filter(Boolean).join(" / "),
        l.boxRows,
        l.shipped,
        l.received,
        l.sellable,
        l.damage,
        l.other,
        l.excess,
        l.missingGross,
        result.gross ? "" : l.reimbursed,
        result.gross ? "" : dollars(l.reimbursedAmount),
        l.missing,
        l.damaged,
        l.claim,
        dollars(l.cost / 100n),
        l.defaultCost ? "Yes" : "No",
        dollars(l.amount),
        l.offset?.siblings ?? "",
        l.offset ? dollars(l.offset.amount) : "",
        l.basis,
        iso(l.anchor),
        iso(l.reviewDate),
        iso(result.asOf),
        l.notes.join("; "),
        l.bol,
        l.tracking,
        result.gross ? "Not supplied" : "Supplied",
      ].map(String),
    ),
  ];
  return [
    [result.scope === "ready" ? "Claim pack" : result.label, rows],
    [
      "Receipt evidence",
      [
        [
          "Shipment ID",
          "Matched SKU",
          "Date",
          "FC",
          "Quantity",
          "Disposition",
          "Source",
        ],
        ...lines.flatMap((l) =>
          l.events.map((r) => [
            l.shipment,
            l.sku,
            iso(r.date),
            r.fc,
            String(r.qty),
            r.disposition,
            r.source,
          ]),
        ),
      ],
    ],
    [
      "Reimbursements",
      [
        [
          "Shipment ID",
          "Matched SKU",
          "Reimbursement ID",
          "Original ID",
          "Approval date",
          "Case ID",
          "Type",
          "Quantity",
          "USD",
          "Source",
          "Cash units",
          "Inventory units",
        ],
        ...lines.flatMap((l) =>
          l.payments.map((p) => [
            l.shipment,
            l.sku,
            p.id,
            p.original,
            iso(p.date),
            p.case,
            p.kind,
            String(p.qty),
            p.amount === undefined ? "" : dollars(p.amount / 100n),
            p.source,
            String(p.cash ?? ""),
            String(p.inventory ?? ""),
          ]),
        ),
      ],
    ],
  ];
}
