import { cents, roundedDivide, S } from "../../lib/money";
import type {
  Inputs,
  Item,
  Paid,
  Receipt,
  Shipped,
  UnassignedReceipt,
} from "./input";

export const DAY = 86_400_000;
export const defaults = { reviewDays: 60, defaultCost: 15n * S };
export type Rules = typeof defaults;
export type Stage = "ready" | "wait" | "review" | "clean";
export type Rule = "F01" | "F02" | "F03" | "F04" | "F05" | "F06" | "F07";
const active = new Set([
  "WORKING",
  "IN_TRANSIT",
  "DELIVERED",
  "RECEIVING",
  "SHIPPED",
  "CHECKED_IN",
]);
const ineligible = new Set(["CANCELLED", "CANCELED", "DELETED", "ABANDONED"]);
const damageTypes = new Set(["WAREHOUSE_DAMAGED", "CARRIER_DAMAGED"]);
export const iso = (d?: number) =>
  d === undefined ? "" : new Date(d).toISOString().slice(0, 10);
export function today() {
  const now = new Date();
  return Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
}
function push<K, V>(m: Map<K, V[]>, k: K, v: V) {
  const old = m.get(k);
  if (old) old.push(v);
  else m.set(k, [v]);
}
function mapSet<K, V>(m: Map<K, Set<V>>, k: K, v: V) {
  const old = m.get(k);
  if (old) old.add(v);
  else m.set(k, new Set([v]));
}
const idFields = ["fnsku", "msku", "asin"] as const;
const ident = (k: (typeof idFields)[number], value: string) => `${k}:${value}`;
const days = (end: number, start?: number) =>
  start === undefined ? undefined : Math.floor((end - start) / DAY);
const minDate = (a?: number, b?: number) =>
  b === undefined ? a : a === undefined ? b : Math.min(a, b);
const maxDate = (a?: number, b?: number) =>
  b === undefined ? a : a === undefined ? b : Math.max(a, b);
function buildBridge(input: Inputs) {
  const catalog = new Map<string, Set<string>>(),
    local = new Map<string, Map<string, Set<string>>>();
  const known = new Map<string, Set<string>>();
  for (const r of [...input.ledgerItems, ...input.shipped]) {
    if (!r.fnsku) continue;
    for (const field of ["msku", "asin"] as const) {
      const value = r[field];
      if (!value) continue;
      const key = ident(field, value);
      mapSet(catalog, key, r.fnsku);
      if (!local.has(r.shipment)) local.set(r.shipment, new Map());
      mapSet(local.get(r.shipment)!, key, r.fnsku);
      mapSet(known, ident(field, r.fnsku), value);
    }
  }
  const forCode = (r: Item & { shipment: string }, field: "msku" | "asin") => {
    const k = ident(field, r[field]);
    return local.get(r.shipment)?.get(k) ?? catalog.get(k);
  };
  function bridge(r: Item & { shipment: string }) {
    if (r.fnsku) return r.fnsku;
    if (r.msku) {
      const hits = forCode(r, "msku");
      if (hits?.size === 1) return hits.values().next().value!;
      if (hits && hits.size > 1) return "";
      // A person's different MSKU with the same ASIN is not evidence of the same variant.
      return "";
    }
    if (r.asin) {
      const hits = forCode(r, "asin");
      if (hits?.size === 1) return hits.values().next().value!;
    }
    return "";
  }
  return { bridge, forCode, known };
}

type Working = {
  key: string;
  itemKey: string;
  shipment: string;
  shippedRows: Shipped[];
  events: Receipt[];
  payments: Paid[];
  fnskus: Set<string>;
  mskus: Set<string>;
  asins: Set<string>;
  notes: Set<string>;
  pooled: boolean;
};
type Shipment = {
  id: string;
  items: Working[];
  index: Map<string, Set<Working>>;
  notes: Set<string>;
  first?: number;
  last?: number;
  shipped?: number;
  created?: number;
  delivered?: number;
  statuses: Set<string>;
  hasReceipt: boolean;
};
export type Line = {
  key: string;
  shipment: string;
  sku: string;
  fnsku: string;
  msku: string;
  asin: string;
  title: string;
  fc: string;
  bol: string;
  tracking: string;
  stage: Stage;
  flags: Rule[];
  notes: string[];
  status: string;
  basis: string;
  anchor?: number;
  reviewDate?: number;
  left?: number;
  shipped: number;
  received: number;
  sellable: number;
  damage: number;
  other: number;
  excess: number;
  missingGross: number;
  missing: number;
  damaged: number;
  reimbursed: number;
  reimbursedAmount: bigint;
  claim: number;
  cost: bigint;
  amount: bigint;
  defaultCost: boolean;
  boxRows: number;
  events: Receipt[];
  payments: Paid[];
  offset?: { units: number; amount: bigint; siblings: string };
};
export type Reconciliation = {
  lines: Line[];
  warnings: string[];
  asOf: number;
  reviewDays: number;
  eventCount: number;
  gross: boolean;
};

export function reconcile(
  input: Inputs,
  rules: Rules = defaults,
  asOf = today(),
  prices: ReadonlyMap<string, bigint> = new Map(),
): Reconciliation {
  const { bridge, forCode, known } = buildBridge(input);
  const shipments = new Map<string, Shipment>(),
    grouped = new Map<string, Working>();
  const inboundByShip = new Map<string, Shipped[]>(),
    globalItems = new Map<string, Set<Working>>();
  const warnings = [...input.warnings];
  let unmatchedPaid = 0;
  for (const r of input.shipped) push(inboundByShip, r.shipment, r);
  for (const [id, rows] of inboundByShip) {
    const ship: Shipment = {
      id,
      items: [],
      index: new Map(),
      notes: new Set(),
      statuses: new Set(),
      hasReceipt: false,
    };
    shipments.set(id, ship);
    const byAsin = new Map<string, Shipped[]>();
    for (const r of rows) if (r.asin) push(byAsin, r.asin, r);
    const pooled = new Set(
      [...byAsin]
        .filter(
          ([, rs]) =>
            rs.every((r) => !r.fnsku) &&
            new Set(rs.map((r) => r.msku).filter(Boolean)).size > 1 &&
            rs.some((r) => !bridge(r)),
        )
        .map(([asin]) => asin),
    );
    for (const r of rows) {
      ship.shipped = minDate(ship.shipped, r.shipped);
      ship.created = minDate(ship.created, r.created);
      ship.delivered = minDate(ship.delivered, r.delivered);
      if (r.status) ship.statuses.add(r.status);
      const isPool = pooled.has(r.asin),
        f = isPool ? "" : bridge(r);
      const itemKey = f
        ? ident("fnsku", f)
        : !isPool && r.msku
          ? ident("msku", r.msku)
          : ident("asin", r.asin);
      const key = JSON.stringify([id, itemKey]);
      let g = grouped.get(key);
      if (!g) {
        g = {
          key,
          itemKey,
          shipment: id,
          shippedRows: [],
          events: [],
          payments: [],
          fnskus: new Set(),
          mskus: new Set(),
          asins: new Set(),
          notes: new Set(),
          pooled: isPool,
        };
        grouped.set(key, g);
        ship.items.push(g);
      }
      g.shippedRows.push(r);
      if (f) g.fnskus.add(f);
      if (r.msku) g.mskus.add(r.msku);
      if (r.asin) g.asins.add(r.asin);
      if (r.msku && !f && (forCode(r, "msku")?.size ?? 0) > 1)
        g.notes.add("MSKU maps to multiple FNSKUs; verify the product match.");
    }
    for (const g of ship.items) {
      if (g.pooled)
        g.notes.add(
          `Merged ${g.mskus.size} MSKUs sharing ASIN; verify per-SKU quantities before filing.`,
        );
      for (const f of g.fnskus) {
        if (!g.mskus.size) {
          const codes = known.get(ident("msku", f));
          if (codes?.size === 1) g.mskus.add(codes.values().next().value!);
        }
        if (!g.asins.size)
          for (const code of known.get(ident("asin", f)) ?? [])
            g.asins.add(code);
      }
      for (const [field, codes] of [
        ["fnsku", g.fnskus],
        ["msku", g.mskus],
        ["asin", g.asins],
      ] as const) {
        for (const value of codes) {
          mapSet(ship.index, ident(field, value), g);
          mapSet(globalItems, ident(field, value), g);
        }
      }
    }
  }
  function lookup(index: Map<string, Set<Working>>, r: Item) {
    const keys = idFields.filter((k) => r[k]).map((k) => ident(k, r[k]));
    for (const key of keys) {
      const hits = [...(index.get(key) ?? [])].filter(
        (g) =>
          (!r.fnsku || !g.fnskus.size || g.fnskus.has(r.fnsku)) &&
          (!key.startsWith("asin:") ||
            !r.msku ||
            !g.mskus.size ||
            g.mskus.has(r.msku) ||
            (r.fnsku && g.pooled)),
      );
      if (hits.length) return hits;
    }
    return [];
  }
  for (const r of input.receipts) {
    const ship = shipments.get(r.shipment);
    if (!ship) continue;
    if (r.date > asOf) {
      ship.notes.add("Receipt events after the as-of date were excluded.");
      continue;
    }
    if (r.qty) ship.hasReceipt = true;
    if (r.qty > 0) ship.first = minDate(ship.first, r.date);
    if (r.qty) ship.last = maxDate(ship.last, r.date);
    if (!r.qty) continue;
    const hits = lookup(ship.index, r);
    if (hits.length === 1) hits[0].events.push(r);
    else
      ship.notes.add(
        `Some receipts could not be uniquely tied to a shipped SKU (${r.fnsku || r.msku || r.asin}). Check the SKU crosswalk.`,
      );
  }
  const unassignedByItem = new Map<Working, UnassignedReceipt[]>();
  let unidentifiedReceipts = false;
  for (const r of input.unassignedReceipts) {
    if (r.qty === 0 || (r.date !== undefined && r.date > asOf)) continue;
    if (!idFields.some((field) => r[field])) {
      unidentifiedReceipts = true;
      continue;
    }
    for (const g of lookup(globalItems, r)) push(unassignedByItem, g, r);
  }
  const originals = new Map<string, { paid: Paid; group: Working }[]>(),
    seen = new Set<string>();
  const paid = input.paid ?? [];
  for (const p of [
    ...paid.filter((p) => !p.original),
    ...paid.filter((p) => p.original),
  ]) {
    if (!p.qty || (p.date !== undefined && p.date > asOf)) continue;
    const prev = p.original
      ? (originals.get(p.original) ?? []).filter(
          ({ group }) =>
            (!p.shipment || group.shipment === p.shipment) &&
            (!p.fnsku || !group.fnskus.size || group.fnskus.has(p.fnsku)) &&
            (!p.msku || !group.mskus.size || group.mskus.has(p.msku)) &&
            (!p.asin || !group.asins.size || group.asins.has(p.asin)),
        )
      : [];
    const kind = prev.length === 1 && p.qty < 0 ? prev[0].paid.kind : p.kind;
    if (kind === "other") continue;
    if (kind === "unknown") {
      if (p.shipment && shipments.has(p.shipment))
        shipments
          .get(p.shipment)!
          .notes.add(
            "An associated reimbursement has no supported inbound reason. Verify payment coverage.",
          );
      continue;
    }
    const tagged = p.shipment ? shipments.get(p.shipment) : undefined;
    let hits: Working[];
    if (prev.length === 1) hits = [prev[0].group];
    else if (tagged) hits = lookup(tagged.index, p);
    else if (!p.shipment) {
      hits = lookup(globalItems, p).filter((g) => {
        const ship = shipments.get(g.shipment)!;
        const age =
          p.date === undefined
            ? undefined
            : days(
                p.date,
                ship.delivered ?? ship.first ?? ship.shipped ?? ship.created,
              );
        return age !== undefined && age >= 0 && age <= rules.reviewDays;
      });
    } else continue; // Explicitly assigned to another shipment.
    if (hits.length !== 1) {
      unmatchedPaid++;
      if (tagged)
        tagged.notes.add(
          "An inbound reimbursement for this shipment could not be matched to a unique SKU.",
        );
      const possible =
        hits.length || p.shipment ? hits : lookup(globalItems, p);
      for (const g of possible)
        g.notes.add(
          "An inbound reimbursement could not be attributed safely. Verify the payment before filing.",
        );
      continue;
    }
    const g = hits[0];
    const fingerprint = p.id
      ? JSON.stringify([
          g.key,
          p.id,
          p.original,
          p.fnsku || p.msku || p.asin,
          kind,
          p.qty,
          p.date ?? null,
        ])
      : "";
    if (fingerprint && seen.has(fingerprint)) continue;
    if (fingerprint) seen.add(fingerprint);
    const record = { ...p, kind };
    if (!p.shipment && !prev.length)
      g.notes.add(
        "Payment attributed by a unique SKU and date-window match; verify against Seller Central.",
      );
    g.payments.push(record);
    if (p.id) push(originals, p.id, { paid: record, group: g });
  }
  if (unmatchedPaid)
    warnings.push(
      `${unmatchedPaid} inbound reimbursement row(s) could not be assigned uniquely; no units were deducted for these rows.`,
    );
  const lines: Line[] = [];
  for (const ship of shipments.values()) {
    const closed = ship.statuses.size === 1 && ship.statuses.has("CLOSED");
    const anchor = ship.delivered ?? ship.first ?? ship.shipped ?? ship.created;
    const basis =
      ship.delivered !== undefined
        ? "Delivery date from file"
        : ship.first !== undefined
          ? "First positive receipt"
          : ship.shipped !== undefined
            ? "Ship date (fallback)"
            : ship.created !== undefined
              ? "Shipment creation date (fallback)"
              : "No usable dates";
    const age = days(asOf, anchor),
      left = age === undefined ? undefined : rules.reviewDays - age;
    const shipAge = days(asOf, ship.shipped),
      quiet = days(asOf, ship.last ?? anchor);
    const noReceipts = !ship.hasReceipt;
    if (ship.statuses.size > 1)
      ship.notes.add("Conflicting shipment statuses in shipped files.");
    const shipmentLines: Line[] = [];
    for (const g of ship.items) {
      const shipped = g.shippedRows.reduce((n, r) => n + r.qty, 0);
      const events = g.events.sort((a, b) => a.date - b.date);
      const received = events.reduce((n, r) => n + r.qty, 0);
      const sellable = events.reduce(
        (n, r) =>
          n + (["SELLABLE", "UNSPECIFIED"].includes(r.disposition) ? r.qty : 0),
        0,
      );
      const damage = Math.max(
        0,
        events.reduce(
          (n, r) => n + (damageTypes.has(r.disposition) ? r.qty : 0),
          0,
        ),
      );
      const other = events.reduce(
        (n, r) =>
          n +
          (!damageTypes.has(r.disposition) &&
          !["SELLABLE", "UNSPECIFIED"].includes(r.disposition)
            ? r.qty
            : 0),
        0,
      );
      const missingGross = Math.min(shipped, Math.max(0, shipped - received));
      // A receipt can be damaged or missing, not both. Cap damage by units actually received against this line.
      const damageGross = Math.min(damage, shipped - missingGross);
      const reimbursedMissing = Math.max(
        0,
        g.payments.reduce((n, p) => n + (p.kind === "missing" ? p.qty : 0), 0),
      );
      const reimbursedDamage = Math.max(
        0,
        g.payments.reduce((n, p) => n + (p.kind === "damage" ? p.qty : 0), 0),
      );
      const missing = Math.max(0, missingGross - reimbursedMissing),
        damaged = Math.max(0, damageGross - reimbursedDamage);
      const claim = missing + damaged;
      const notes = [...ship.notes, ...g.notes];
      let unsafe =
        !!ship.notes.size ||
        [...g.notes].some((s) => !s.startsWith("Payment attributed"));
      const unassigned = unassignedByItem.get(g) ?? [];
      if (unassigned.length) {
        if (missingGross) unsafe = true;
        for (const r of unassigned.slice(0, 5))
          notes.push(
            `Unassigned receipt for this SKU: ${iso(r.date) || "date unknown"} · ${r.fc || "FC unknown"} · ${r.qty === undefined ? "quantity unknown" : `${r.qty > 0 ? "+" : ""}${r.qty} units`}. Missing shipment reference; excluded from net receipts.`,
          );
        if (unassigned.length > 5)
          notes.push(
            `${unassigned.length - 5} more unassigned receipts for this SKU; see data-quality notes and source file.`,
          );
      }
      if (unidentifiedReceipts && missingGross) {
        unsafe = true;
        notes.push(
          "The report contains receipts with no usable shipment reference or SKU. Confirm report coverage before filing.",
        );
      }
      if (received < 0) {
        unsafe = true;
        notes.push(
          "Net receipts are negative; check report coverage and earlier receipt events.",
        );
      }
      if (
        g.events.some(
          (r) =>
            !["SELLABLE", "UNSPECIFIED"].includes(r.disposition) &&
            !damageTypes.has(r.disposition),
        ) &&
        other < 0
      ) {
        unsafe = true;
        notes.push(
          "A non-sellable disposition has a negative balance. Verify receipt coverage.",
        );
      }
      if (other > 0)
        notes.push(
          `${other} non-sellable unit(s) excluded from the claim estimate (see disposition in the ledger).`,
        );
      if (!ship.hasReceipt && missing && (closed || (shipAge ?? -1) >= 21))
        notes.push(
          "No receipt events for this shipment. Confirm report coverage and attach a signed BOL/POD.",
        );
      if (closed && noReceipts && missing && anchor === undefined)
        notes.push(
          "No usable date. Verify the delivery date and investigation eligibility before submitting an investigation request.",
        );
      const prohibited = [...ship.statuses].some((s) => ineligible.has(s));
      if (prohibited)
        notes.push(
          "Canceled, deleted or abandoned shipments require eligibility review.",
        );
      const open = [...ship.statuses].some((s) => active.has(s));
      const matured =
        closed ||
        (!ship.statuses.size &&
          (noReceipts ? (shipAge ?? -1) >= 21 : (quiet ?? -1) >= 14));
      const verifyUnknownStatus =
        claim > 0 &&
        !ship.statuses.size &&
        !noReceipts &&
        !matured &&
        (age ?? -1) >= 14;
      if (verifyUnknownStatus)
        notes.push(
          "Shipment status is missing and receipt activity is recent. Confirm investigation eligibility in Seller Central.",
        );
      if (received > shipped)
        notes.push(
          "More units received than shipped; review potential SKU mis-scans.",
        );
      const stage: Stage =
        !claim && !unsafe && !prohibited && received <= shipped
          ? "clean"
          : open && claim
            ? "wait"
            : unsafe ||
                prohibited ||
                verifyUnknownStatus ||
                (received > shipped && !claim) ||
                age === undefined ||
                age < 0
              ? "review"
              : !matured
                ? "wait"
                : left! < 0
                  ? "review"
                  : "ready";
      const flags: Rule[] = [];
      if (missing && matured && !open) flags.push("F01");
      if (stage === "ready" && missing && left! <= 14) flags.push("F02");
      if (missing && noReceipts && matured && !open) flags.push("F03");
      if (damaged) flags.push("F04");
      if (claim && left !== undefined && left < 0) flags.push("F06");
      if (stage === "wait") flags.push("F07");
      const overridden = prices.get(g.key);
      const cost =
        overridden ??
        roundedDivide(
          g.shippedRows.reduce(
            (n, r) => n + BigInt(r.qty) * (r.cost ?? rules.defaultCost),
            0n,
          ),
          BigInt(shipped),
        );
      const fnsku = [...g.fnskus].join(" / "),
        msku = [...g.mskus].join(" / "),
        asin = [...g.asins].join(" / ");
      shipmentLines.push({
        key: g.key,
        shipment: g.shipment,
        sku: msku || fnsku || asin,
        fnsku,
        msku,
        asin,
        title: g.shippedRows.find((r) => r.title)?.title ?? "",
        fc: [...new Set(g.shippedRows.map((r) => r.fc).filter(Boolean))].join(
          " / ",
        ),
        bol: [...new Set(g.shippedRows.map((r) => r.bol).filter(Boolean))].join(
          " / ",
        ),
        tracking: [
          ...new Set(g.shippedRows.map((r) => r.tracking).filter(Boolean)),
        ].join(" / "),
        stage,
        flags,
        notes,
        status: [...ship.statuses].join(" / "),
        basis,
        anchor,
        reviewDate:
          anchor === undefined ? undefined : anchor + rules.reviewDays * DAY,
        left,
        shipped,
        received,
        sellable,
        damage,
        other,
        excess: Math.max(0, received - shipped),
        missingGross,
        missing,
        damaged,
        reimbursed: reimbursedMissing + reimbursedDamage,
        reimbursedAmount:
          g.payments.reduce((n, p) => n + (p.amount ?? 0n), 0n) / 100n,
        claim,
        cost,
        amount: cents(BigInt(claim) * S, cost),
        defaultCost:
          overridden === undefined &&
          g.shippedRows.some((r) => r.cost === undefined),
        boxRows: g.shippedRows.length,
        events,
        payments: g.payments,
      });
    }
    const excessLines = shipmentLines
      .filter((r) => r.excess)
      .map((line) => ({ line, left: line.excess }));
    let nextExcess = 0;
    for (const r of shipmentLines.filter((r) => r.missingGross)) {
      let allocated = 0,
        used = 0,
        value = 0n;
      const siblings: string[] = [];
      for (
        let missing = r.missingGross;
        missing > 0 && nextExcess < excessLines.length;

      ) {
        const source = excessLines[nextExcess],
          take = Math.min(missing, source.left),
          againstUnpaid = Math.min(take, r.missing - used);
        siblings.push(`${source.line.sku} +${take}`);
        value += cents(BigInt(againstUnpaid) * S, source.line.cost);
        used += againstUnpaid;
        allocated += take;
        missing -= take;
        source.left -= take;
        if (!source.left) nextExcess++;
      }
      if (allocated) {
        r.flags.push("F05");
        const missingAmount = cents(BigInt(r.missing) * S, r.cost);
        r.offset = {
          units: allocated,
          amount: r.amount - (value > missingAmount ? missingAmount : value),
          siblings: siblings.join(", "),
        };
      }
    }
    lines.push(...shipmentLines);
  }
  const rank = { ready: 0, review: 1, wait: 2, clean: 3 };
  lines.sort(
    (a, b) =>
      rank[a.stage] - rank[b.stage] ||
      Number(b.flags.includes("F02")) - Number(a.flags.includes("F02")) ||
      (a.left ?? Infinity) - (b.left ?? Infinity) ||
      Number(b.amount - a.amount) ||
      a.shipment.localeCompare(b.shipment),
  );
  return {
    lines,
    warnings,
    asOf,
    reviewDays: rules.reviewDays,
    eventCount: input.eventCount,
    gross: !input.paid,
  };
}
