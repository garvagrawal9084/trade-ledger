import type { TableData } from "../reports/report-tables";
import { escapeHtml } from "./purchase-invoice-html.ts";
import type { PrintSettings } from "./print-settings";

export type A4Document = {
  title: string;
  date: string;
  currency: string;
  orientation?: "portrait" | "landscape";
  reference?: string;
  details?: { label: string; value: string }[];
  notice?: string;
  notes?: string[];
  tables: TableData[];
};

function renderTable(table: TableData) {
  const heading = `<h3>${escapeHtml(table.title)}</h3>`;
  if (!table.rows.length) return `${heading}<p>No records.</p>`;

  const isSummary = table.columns.length === 2 && table.columns[1] === "Amount";
  const tableClass = table.columns.length > 6 ? "wide" : isSummary ? "summary" : "";
  const headers = table.columns.map(column => `<th>${escapeHtml(column)}</th>`).join("");
  const rows = table.rows.map(row => {
    const cells = row.cells.map(cell => `<td>${escapeHtml(cell)}</td>`).join("");
    return `<tr>${cells}</tr>`;
  }).join("");
  return `${heading}<table class="${tableClass}"><thead><tr>${headers}</tr></thead><tbody>${rows}</tbody></table>`;
}

export function buildA4DocumentHtml(document: A4Document, settings: PrintSettings) {
  const { title, date, currency, reference, details, notice, notes, tables, orientation } = document;
  const contact = [settings.address, settings.phone].filter(Boolean).map(escapeHtml).join(" · ");

  return `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><title>${escapeHtml([title, reference].filter(Boolean).join(" · "))}</title><style>
    @page { size: A4${orientation === "landscape" ? " landscape" : ""}; margin: 12mm; }
    body { font: 10pt Arial, sans-serif; color: #111; margin: 0; overflow-wrap: anywhere; }
    header { border-bottom: 1px solid #333; padding-bottom: 8pt; }
    h1 { font-size: 20pt; margin: 0 0 4pt; } h2 { font-size: 15pt; margin: 8pt 0 4pt; }
    h3 { font-size: 11pt; margin: 14pt 0 4pt; break-after: avoid; page-break-after: avoid; }
    p { margin: 4pt 0; white-space: pre-wrap; }
    .reference { font-size: 12pt; font-weight: bold; }
    .notice { border: 1px solid #555; padding: 6pt; font-weight: bold; }
    table { border-collapse: collapse; width: 100%; table-layout: fixed; font-size: 9pt; font-variant-numeric: tabular-nums; }
    table.wide { font-size: 8pt; }
    table.wide th:first-child { width: 14%; }
    table.summary th:first-child { width: 65%; }
    table.summary th:last-child, table.summary td:last-child { text-align: right; }
    th, td { border: 1px solid #bbb; text-align: left; padding: 3pt; overflow-wrap: anywhere; vertical-align: top; white-space: pre-line; }
    th { background: #eee; } thead { display: table-header-group; } tr { break-inside: avoid; page-break-inside: avoid; }
  </style></head><body><header><h1>${escapeHtml(settings.businessName)}</h1>${contact ? `<p>${contact}</p>` : ""}
  <h2>${escapeHtml(title)}</h2>${reference ? `<p class="reference">${escapeHtml(reference)}</p>` : ""}
  <p>${escapeHtml(date)} · ${escapeHtml(currency)}</p>
  ${(details ?? []).map(detail => `<p><strong>${escapeHtml(detail.label)}</strong> ${escapeHtml(detail.value)}</p>`).join("")}</header>
  ${notice ? `<p class="notice">${escapeHtml(notice)}</p>` : ""}
  ${(notes ?? []).map(note => `<p>${escapeHtml(note)}</p>`).join("")}
  ${tables.map(renderTable).join("")}
  </body></html>`;
}
