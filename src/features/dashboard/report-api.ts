import { ApiError, apiRequest, apiScreenRead, readObject } from "@/services/api";
import { getPurchase, type PurchaseDetail } from "@/features/purchases/purchase-api";
import { getDriverSale, type DriverSaleDetail } from "@/features/sales/driver-sale-api";
import {
  aggregateClientDailyReport,
  decodeDailyReport,
  type DailyReportResult,
} from "./daily-report";

const MAX_FALLBACK_PAGES = 5;
const DETAIL_CONCURRENCY = 4;

async function mapWithConcurrency<T, R>(
  items: readonly T[],
  limit: number,
  task: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let cursor = 0;

  async function worker() {
    while (cursor < items.length) {
      const index = cursor++;
      results[index] = await task(items[index]);
    }
  }

  const workers = Array.from({ length: Math.min(limit, items.length) }, () => worker());
  await Promise.all(workers);
  return results;
}

async function fetchPurchasesForDate(businessDate: string, signal?: AbortSignal) {
  const matchingIds: string[] = [];
  let truncated = false;

  for (let page = 1; page <= MAX_FALLBACK_PAGES; page++) {
    const result = await apiRequest(
      `/purchases?page=${page}&limit=100`,
      (payload) => {
        const root = readObject(payload);
        const pagination = readObject(root.pagination);
        if (!Array.isArray(root.data) || typeof pagination.totalPages !== "number") {
          throw new ApiError("Invalid purchase list.", "INVALID_RESPONSE");
        }
        return {
          rows: root.data.map((entry) => {
            const row = readObject(entry);
            if (typeof row.id !== "string" || typeof row.businessDate !== "string") {
              throw new ApiError("Invalid purchase record.", "INVALID_RESPONSE");
            }
            return { id: row.id, businessDate: row.businessDate };
          }),
          totalPages: pagination.totalPages,
        };
      },
      { signal },
    );

    let passedDate = false;
    for (const row of result.rows) {
      if (row.businessDate === businessDate) {
        matchingIds.push(row.id);
      } else if (row.businessDate < businessDate) {
        passedDate = true;
      }
    }

    if (passedDate || page >= result.totalPages || result.rows.length === 0) break;
    if (page === MAX_FALLBACK_PAGES && page < result.totalPages) truncated = true;
  }

  const details: PurchaseDetail[] = matchingIds.length
    ? await mapWithConcurrency(matchingIds, DETAIL_CONCURRENCY, (id) => getPurchase(id, signal))
    : [];

  return { details, truncated };
}

async function fetchPaymentsForDate(businessDate: string, signal?: AbortSignal) {
  const payments: { status: string; amountMinor: number }[] = [];
  let truncated = false;

  for (let page = 1; page <= MAX_FALLBACK_PAGES; page++) {
    const result = await apiRequest(
      `/payments?businessDate=${encodeURIComponent(businessDate)}&page=${page}&limit=100`,
      (payload) => {
        const root = readObject(payload);
        const pagination = readObject(root.pagination);
        if (!Array.isArray(root.data) || typeof pagination.totalPages !== "number") {
          throw new ApiError("Invalid payment list.", "INVALID_RESPONSE");
        }
        return {
          rows: root.data.map((entry) => {
            const row = readObject(entry);
            if (
              typeof row.status !== "string" ||
              typeof row.amountMinor !== "number" ||
              !Number.isSafeInteger(row.amountMinor) ||
              row.amountMinor < 0
            ) {
              throw new ApiError("Invalid payment record.", "INVALID_RESPONSE");
            }
            return { status: row.status, amountMinor: row.amountMinor };
          }),
          totalPages: pagination.totalPages,
        };
      },
      { signal },
    );

    payments.push(...result.rows);
    if (page >= result.totalPages || result.rows.length === 0) break;
    if (page === MAX_FALLBACK_PAGES && page < result.totalPages) truncated = true;
  }

  return { payments, truncated };
}

async function fetchDriverSalesForDate(businessDate: string, signal?: AbortSignal) {
  const matchingIds: string[] = [];
  let truncated = false;

  for (let page = 1; page <= MAX_FALLBACK_PAGES; page++) {
    const result = await apiRequest(
      `/driver-sales?businessDate=${encodeURIComponent(businessDate)}&page=${page}&limit=100`,
      (payload) => {
        const root = readObject(payload);
        const pagination = readObject(root.pagination);
        if (!Array.isArray(root.data) || typeof pagination.totalPages !== "number") {
          throw new ApiError("Invalid dispatch list.", "INVALID_RESPONSE");
        }
        return {
          rows: root.data.map((entry) => {
            const row = readObject(entry);
            if (typeof row.id !== "string") {
              throw new ApiError("Invalid dispatch record.", "INVALID_RESPONSE");
            }
            return row.id;
          }),
          totalPages: pagination.totalPages,
        };
      },
      { signal },
    );

    matchingIds.push(...result.rows);
    if (page >= result.totalPages || result.rows.length === 0) break;
    if (page === MAX_FALLBACK_PAGES && page < result.totalPages) truncated = true;
  }

  const details: DriverSaleDetail[] = matchingIds.length
    ? await mapWithConcurrency(matchingIds, DETAIL_CONCURRENCY, (id) => getDriverSale(id, signal))
    : [];

  return { details, truncated };
}

async function fetchDailyReportFallback(businessDate: string, signal?: AbortSignal): Promise<DailyReportResult> {
  const [purchases, payments, sales] = await Promise.all([
    fetchPurchasesForDate(businessDate, signal),
    fetchPaymentsForDate(businessDate, signal),
    fetchDriverSalesForDate(businessDate, signal),
  ]);

  const { report, missingPurchaseBreakdown } = aggregateClientDailyReport({
    businessDate,
    purchases: purchases.details,
    payments: payments.payments,
    driverSales: sales.details,
  });

  return {
    report,
    source: "client-fallback",
    truncated: purchases.truncated || payments.truncated || sales.truncated,
    missingPurchaseBreakdown,
  };
}

export async function getDailyReport(businessDate: string, signal?: AbortSignal): Promise<DailyReportResult> {
  const query = `businessDate=${encodeURIComponent(businessDate)}`;
  const decode = (payload: unknown) => {
    try {
      const report = decodeDailyReport(payload);
      if (report.businessDate !== businessDate) throw new Error("The server returned a report for a different date.");
      return report;
    } catch (error) {
      throw new ApiError(error instanceof Error ? error.message : "Invalid daily report returned.", "INVALID_RESPONSE");
    }
  };
  try {
    let report;
    try {
      report = await apiScreenRead(`/reports/daily/summary?${query}`, decode, signal);
    } catch (error) {
      if (signal?.aborted || !(error instanceof ApiError) || error.status !== 404) throw error;
      report = await apiScreenRead(`/reports/daily?${query}`, decode, signal);
    }
    return { report, source: "server", truncated: false, missingPurchaseBreakdown: false };
  } catch (error) {
    if (signal?.aborted) throw error;
    // Older deployed backends do not yet expose GET /reports/daily.
    if (error instanceof ApiError && error.status === 404) {
      return fetchDailyReportFallback(businessDate, signal);
    }
    throw error;
  }
}
