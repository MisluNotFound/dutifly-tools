import { parseInventoryCsv } from "./input";
const header = "Handle,Title,Option1 Name,Option1 Value,Option2 Name,Option2 Value,Option3 Name,Option3 Value,SKU,Location,Bin name,Incoming (not editable),Unavailable (not editable),Committed (not editable),Available (not editable),On hand (current),On hand (new)";
const inv = (handle: string, title: string, option: string, sku: string, location: string, current: string, next = "") =>
  [handle, title, option === "Default Title" ? "Title" : "Color", option, "", "", "", "", sku, location, "", "0", "0", "0", current === "Not stocked" ? "" : current, current, next].join(",");
const rows = [
  inv("trail-bottle", "Trail bottle", "Slate", "0017", "Brooklyn", "9"),
  inv("trail-bottle", "Trail bottle", "Slate", "0017", "Austin", "12"),
  inv("canvas-tote", "Canvas tote", "Default Title", "TOTE-02", "Brooklyn", "5"),
  inv("day-pack", "Day pack", "Cedar", "PK-04", "Brooklyn", "14"),
  inv("camp-cap", "Camp cap", "Moss", "CAP-03", "Austin", "8"),
  inv("soft-shell", "Soft shell", "Moss", "DUP-01", "Brooklyn", "3"),
  inv("soft-shell", "Soft shell", "Black", "DUP-01", "Brooklyn", "4"),
  inv("trail-mug", "Trail mug", "Default Title", "MUG-08", "Brooklyn", "Not stocked"),
  inv("spare-cap", "Spare cap", "Default Title", "SP-11", "Austin", "18"),
];
export const sampleShop = [header, ...rows].join("\r\n");
const fresh = [...rows];
fresh[0] = inv("trail-bottle", "Trail bottle", "Slate", "0017", "Brooklyn", "13");
fresh[1] = inv("trail-bottle", "Trail bottle", "Slate", "0017", "Austin", "11");
fresh[2] = inv("canvas-tote", "Canvas tote", "Default Title", "TOTE-02", "Brooklyn", "5");
fresh[7] = inv("trail-mug", "Trail mug", "Default Title", "MUG-08", "Brooklyn", "6");
export const sampleFresh = [header, ...fresh].join("\r\n");
export const sampleWarehouse = `SKU,Warehouse,Bin,On hand\r
0017,Brooklyn,A-01,7\r
0017,Brooklyn,A-02,6\r
0017,Austin,B-01,11\r
TOTE-02,Brooklyn,C-01,0\r
PK-04,Brooklyn,C-02,14\r
CAP-03,Austn,D-01,4\r
DUP-01,Brooklyn,C-04,2\r
MUG-08,Brooklyn,C-05,6\r
GLOVE-08,Austin,D-02,3`;
export const samples = {
  shop: () => parseInventoryCsv("sample-shopify-all-states.csv", sampleShop),
  warehouse: () => parseInventoryCsv("sample-warehouse-counts.csv", sampleWarehouse),
  fresh: () => parseInventoryCsv("sample-shopify-after-import.csv", sampleFresh),
};
