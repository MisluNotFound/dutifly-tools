# December 8 AP check run — expected results

The invoice export has 16 lines across 13 AP vouchers. Of the 12 open vouchers, **3 are ready to pay, 8 have exceptions, and 1 needs a manual line allocation**. One additional voucher was already paid.

| AP voucher | PO / line | Expected disposition | What to check |
|---|---|---|---|
| AP-26-1621 | PO-2611-138 / 10 | Already paid | The 50 units count toward billed-to-date. Keep this voucher off the check run. |
| AP-26-1668 | PO-2611-138 / 10, 20 | Ready to pay | Line 10 was received in two batches (50 + 30); 50 were billed earlier and 30 are on this invoice. Line 20 was received and billed for 40. |
| AP-26-1671 | PO-2611-140 / 10 | Hold — price variance | The vendor billed 60 at $50.50 against a PO price of $48.00. The difference is $150.00 before tax. |
| AP-26-1673 and AP-26-1683 | PO-2611-142 / 10 | Hold both — duplicate invoice | The same vendor invoice BM-261204-09 was entered as two separate $3,440.00 vouchers. Confirm which entry to keep. |
| AP-26-1676 | PO-2611-139 / 10, 20 | Hold — billed ahead of receipt | The vendor billed 100 bearings but receiving posted only 72. The 28-unit gap is $481.60 before tax. Line 20 matches. |
| AP-26-1678 | PO-2611-141 / 10 | Hold — return not reflected | Receiving posted 100 ft and returned 10 ft. Net receipt is 90 ft; the invoice still bills 100 ft, a $126.00 difference. |
| AP-26-1680 | PO-2611-144 / 10, 20 | Hold — freight variance | The item line matches. The PO allows $180.00 for freight; the vendor billed $230.00. |
| AP-26-1686 | PO-2611-143 / blank line | Review allocation | The vendor combined three PO lines into one. All 150 brackets were received (30 + 60 + 60) and the $2,910.00 total matches. Confirm the split across lines 10, 20, and 30 before paying. |
| AP-26-1690 | PO-2611-146 / 10 | Hold — receipt not posted | The warehouse has a draft receipt for 12 units. Posted quantity is zero. |
| AP-26-1693 | PO-2611-147 / 90 | Hold — invalid PO line | The invoice references line 90. The PO and receipt show the same item on line 10. Ask the buyer to verify the reference. |
| AP-26-1695 | PO-2611-148 / 10 | Ready to pay | Ordered, received, and billed for 80 at $1.35. |
| AP-26-1697 | PO-2611-149 / 10 | Ready to pay | Ordered 50; received and billed for 20. The remaining 30 are still open. |

PO-2611-145, line 10, has a posted receipt for 20 units and no invoice. Put it on the missing-invoice follow-up list, outside the check run.
