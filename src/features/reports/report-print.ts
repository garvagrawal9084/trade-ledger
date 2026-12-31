import { buildA4DocumentHtml } from "../printing/a4-document-html.ts";
import type { PrintSettings } from "@/features/printing/print-settings";
import type { TableData } from "./report-tables";

export function buildReportHtml(title: string, date: string, settings: PrintSettings, tables: TableData[]) {
  return buildA4DocumentHtml({
    title,
    date,
    currency: "INR",
    orientation: "landscape",
    notes: ["Outstanding balances reflect recorded allocations at the time of reporting. Return rates use finalized dispatches and compatible units."],
    tables,
  }, settings);
}
