import p from "./samples/purchase-orders.csv?raw";
import r from "./samples/goods-receipts.csv?raw";
import b from "./samples/vendor-bills.csv?raw";
import { parseCsv } from "../../lib/files";
export const samples = {
  po: parseCsv("sample-purchase-orders.csv", p),
  receipts: parseCsv("sample-goods-receipts.csv", r),
  bills: parseCsv("sample-vendor-bills.csv", b),
};
