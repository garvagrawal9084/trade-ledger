import type { PaymentDetail } from "../payments/payment-api";
import { formatBusinessDate } from "../purchases/business-date.ts";
import type { DriverSaleDetail } from "../sales/driver-sale-api";
import { formatMoney } from "../../utils/money.ts";
import { formatCrateBreakdown } from "../../utils/quantity.ts";
import { formatCrateBreakdown, formatDamageUnitLabel } from "../../utils/quantity.ts";
import type { A4Document } from "./a4-document-html";

export function paymentReceiptDocument(receipt: PaymentDetail): A4Document {
  const cancelled = receipt.status === "cancelled";
  const money = (value: number) => formatMoney(value, receipt.currency);
  const details = [
    { label: "Status", value: cancelled ? "Cancelled" : "Recorded" },
    { label: "Supplier", value: receipt.supplierName ?? "Unavailable" },
  ];
  if (receipt.reference) details.push({ label: "Payment reference", value: receipt.reference });

  return {
    title: "Payment receipt",
    reference: receipt.receiptNumber,
    date: formatBusinessDate(receipt.businessDate),
    currency: receipt.currency,
    details,
    notice: cancelled ? [
      "CANCELLED - Excluded from paid totals.",
      receipt.cancellation?.reason,
    ].filter(Boolean).join("\n") : undefined,
    notes: receipt.notes ? [`Notes: ${receipt.notes}`] : undefined,
    tables: [
      {
        title: "Allocated purchase invoices",
        columns: ["Purchase invoice", "Supplier reference", "Invoice date", "Allocated amount"],
        rows: receipt.allocations.map(allocation => ({
          cells: [
            allocation.invoiceNumber ?? allocation.purchaseId,
            allocation.supplierInvoiceNumber ?? "—",
            allocation.businessDate ? formatBusinessDate(allocation.businessDate) : "—",
            money(allocation.amountMinor),
          ],
        })),
      },
      {
        title: "Receipt total",
        columns: ["Description", "Amount"],
        rows: [{ cells: [cancelled ? "Original amount (cancelled)" : "Amount paid", money(receipt.amountMinor)] }],
      },
    ],
  };
}

export function driverSaleDocument(sale: DriverSaleDetail): A4Document {
  const pending = sale.status === "dispatched";
  const cancelled = sale.status === "cancelled";
  const finalized = sale.status === "finalized";
  const money = (value: number | null | undefined) => value == null ? "—" : formatMoney(value, sale.currency);
  const settlement = (value: string) => pending ? "Pending" : value;
  const details = [
    { label: "Status", value: cancelled ? "Cancelled" : pending ? "Pending returns" : "Finalized" },
    { label: "Driver", value: sale.driverName },
    { label: "Revision", value: `v${sale.version + 1}` },
  ];
  if (sale.areaName) details.push({ label: "Area", value: sale.areaName });
  const cancellation = sale.auditLogs.find(entry => entry.action === "cancelled");

  return {
    title: cancelled ? "Cancelled driver transaction" : pending ? "Driver dispatch" : "Finalized sales statement",
    reference: sale.dispatchNumber,
    date: formatBusinessDate(sale.businessDate),
    currency: sale.currency,
    details,
    notice: cancelled
      ? ["CANCELLED - Excluded from sales totals.", cancellation?.reason].filter(Boolean).join("\n")
      : pending ? "PENDING RETURNS - Final sales are awaiting settlement." : undefined,
    tables: [
      {
        title: "Dispatch items",
        columns: ["Product", "Unit", "Unit price", "Dispatched", "Good returned", "Damaged", "Sold", "Gross", "Good return value", "Damage return value", "Net sales"],
        rows: sale.items.map(item => ({
          cells: [
            item.piecesPerCrate ? `${item.productName}\n${formatCrateBreakdown({
              quantity: item.dispatchedQuantity,
              piecesPerCrate: item.piecesPerCrate,
              crateCount: item.crateCount,
              loosePieces: item.loosePieces,
              unit: item.unit,
            })}` : item.productName,
            item.piecesPerCrate ? "pcs" : item.unit ?? "units",
            money(item.saleUnitPriceMinor),
            item.dispatchedQuantity,
            settlement(item.returnedQuantity ?? "—"),
            settlement(item.damagedQuantity ?? (finalized ? "0" : "—")),
            settlement(item.soldQuantity ?? "—"),
            money(item.grossAmountMinor),
            settlement(money(item.returnAmountMinor)),
            settlement(money(item.damageReturnAmountMinor ?? (finalized ? 0 : null))),
            settlement(money(item.netSalesAmountMinor)),
          ],
        })),
      },
      {
        title: cancelled ? "Original values (cancelled)" : "Dispatch totals",
        columns: ["Description", "Amount"],
        rows: [
          { cells: ["Gross dispatch value", money(sale.grossTotalMinor)] },
          { cells: ["Good return value", settlement(money(sale.returnTotalMinor))] },
          { cells: ["Damage return value", settlement(money(sale.damageReturnTotalMinor ?? (finalized ? 0 : null)))] },
          { cells: [pending ? "Net sales awaiting settlement" : "Net sales", settlement(money(sale.netSalesTotalMinor))] },
        ],
      },
    ],
  };
}
