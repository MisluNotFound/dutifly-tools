import type { Sheet, Slot } from "./input";

export const sampleAsOf = Date.UTC(2026, 11, 10);
const shipped = [
  [
    "Shipment ID",
    "MSKU",
    "FNSKU",
    "ASIN",
    "Title",
    "Shipped Qty",
    "Unit Cost",
    "Status",
    "Ship Date",
    "Delivery Date",
    "Destination FC",
    "BOL #",
  ],
  [
    "FBA1889M2Q4K",
    "TUM-32OZ-NVY",
    "X003B8K19A",
    "B0TUM32NAV",
    "Insulated Tumbler 32oz",
    "60",
    "22",
    "CLOSED",
    "2026-10-11",
    "2026-10-16",
    "ONT8",
    "PRO-884920",
  ],
  [
    "FBA1889M2Q4K",
    "TUM-32OZ-NVY",
    "X003B8K19A",
    "B0TUM32NAV",
    "Insulated Tumbler 32oz",
    "60",
    "22",
    "CLOSED",
    "2026-10-11",
    "2026-10-16",
    "ONT8",
    "PRO-884920",
  ],
  [
    "FBA1891P7X2A",
    "CHAIR-01",
    "X003CH0100",
    "B0CAMPCHA1",
    "Folding Camp Chair",
    "40",
    "23",
    "CLOSED",
    "2026-11-07",
    "2026-11-12",
    "FTW1",
    "EST-774109",
  ],
  [
    "FBA1893K5D8V",
    "MAT-SAND",
    "X003MAT001",
    "B0MATSA001",
    "Weatherproof Mat",
    "100",
    "20",
    "CLOSED",
    "2026-10-27",
    "2026-11-02",
    "ABE8",
    "EST-771802",
  ],
  [
    "FBA1894T3C9L",
    "STRAP-GRN",
    "X003STR001",
    "B0STRAPGRN",
    '24" Heavy Strap, Green',
    "80",
    "18",
    "CLOSED",
    "2026-11-09",
    "2026-11-14",
    "CLT2",
    "PRO-884922",
  ],
  [
    "FBA1895W8N1D",
    "CADDY-WHT",
    "X003CADWHT",
    "B0CADDYWHT",
    "Camp Caddy, White",
    "50",
    "18",
    "CLOSED",
    "2026-11-03",
    "2026-11-08",
    "ONT8",
    "PRO-884923",
  ],
  [
    "FBA1895W8N1D",
    "CADDY-BLK",
    "X003CADBLK",
    "B0CADDYBLK",
    "Camp Caddy, Black",
    "50",
    "11.87",
    "CLOSED",
    "2026-11-03",
    "2026-11-08",
    "ONT8",
    "PRO-884923",
  ],
  [
    "FBA1898R2Y7Z",
    "BLANKET",
    "X003BLANKT",
    "B0BLANKT01",
    "Outdoor Blanket",
    "150",
    "16",
    "RECEIVING",
    "2026-12-01",
    "2026-12-04",
    "SMF3",
    "PRO-884924",
  ],
  [
    "FBA1897A6K1T",
    "HOOK-4PK",
    "X003HOOK04",
    "B0HOOKS004",
    "Camping Hook 4-Pack",
    "200",
    "12",
    "CLOSED",
    "2026-11-10",
    "2026-11-14",
    "ONT8",
    "PRO-884925",
  ],
  [
    "FBA1899E4R3H",
    "MUG-12OZ",
    "B0MUG00012",
    "B0MUG00012",
    "Camp Mug 12oz",
    "60",
    "8",
    "CLOSED",
    "2026-11-14",
    "2026-11-21",
    "ABE8",
    "PRO-884926",
  ],
];
const ledger = [
  [
    "Date",
    "Reference ID",
    "MSKU",
    "FNSKU",
    "ASIN",
    "Event Type",
    "Quantity",
    "Fulfillment Center",
    "Disposition",
  ],
];
function event(
  index: number,
  date: string,
  fc: string,
  qty: number,
  disposition = "SELLABLE",
  type = "Receipts",
) {
  ledger.push([
    date,
    ...shipped[index].slice(0, 4),
    type,
    String(qty),
    fc,
    disposition,
  ]);
}
event(1, "2026-10-16", "ONT8", 120);
event(1, "2026-10-24", "SMF3", -24);
event(4, "2026-11-02", "ABE8", 82);
event(5, "2026-11-14", "CLT2", 74);
event(5, "2026-11-14", "CLT2", 6, "WAREHOUSE_DAMAGED");
event(6, "2026-11-08", "ONT8", 35);
event(7, "2026-11-08", "ONT8", 65);
event(8, "2026-12-04", "SMF3", 90);
event(9, "2026-11-14", "ONT8", 80);
event(9, "2026-11-16", "ABE8", 70);
event(9, "2026-11-18", "TEB9", 50);
event(10, "2026-11-21", "ABE8", 60);
for (const i of [1, 4, 5, 6, 7, 9, 10, 1]) {
  event(i, "2026-12-05", "ONT8", -5, "SELLABLE", "Shipments");
  event(i, "2026-12-06", "ABE8", 5, "SELLABLE", "WhseTransfers");
  event(i, "2026-12-06", "ONT8", -5, "SELLABLE", "WhseTransfers");
  event(i, "2026-12-07", "ABE8", 1, "SELLABLE", "CustomerReturns");
}
event(1, "2026-12-08", "ONT8", -1, "SELLABLE", "Adjustments");
event(9, "2026-12-08", "ONT8", 2, "SELLABLE", "Adjustments");
const paid = [
  [
    "approval-date",
    "reimbursement-id",
    "fba-shipment-id",
    "reason",
    "fnsku",
    "quantity-reimbursed-total",
    "amount-total",
  ],
  [
    "2026-11-23",
    "R-27401",
    "FBA1893K5D8V",
    "Lost_Inbound",
    "X003MAT001",
    "12",
    "240.00",
  ],
  [
    "2026-11-25",
    "R-27402",
    "FBA1893K5D8V",
    "Lost:Inbound",
    "X003MAT001",
    "6",
    "120.00",
  ],
  [
    "2026-11-26",
    "R-27403",
    "FBA1897A6K1T",
    "Lost_Warehouse",
    "X003HOOK04",
    "2",
    "24.00",
  ],
];
export const sampleSheets: Record<Slot, Sheet> = {
  shipped: { name: "sample-shipped.csv", grid: shipped },
  ledger: { name: "sample-inventory-ledger.csv", grid: ledger },
  paid: { name: "sample-reimbursements.csv", grid: paid },
};
