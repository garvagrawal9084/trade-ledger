import { Router } from "express";
import { getAnalytics, getDailyReport, getDailySummary, type ReportMode } from "../services/report-service.ts";
import { parseDailyReportQuery } from "../utils/daily-report.ts";
import { parseAnalyticsQuery } from "../utils/report-range.ts";

export const reportRouter = Router();
reportRouter.get("/daily/summary", async (request, response) => {
  const { businessDate } = parseDailyReportQuery(request.query);
  response.json({ data: await getDailySummary(businessDate) });
});
for (const mode of ["daily", "purchases", "sales"] as const satisfies readonly ReportMode[]) {
  reportRouter.get(`/${mode}`, async (request, response) => {
    const { businessDate } = parseDailyReportQuery(request.query);
    response.json({ data: await getDailyReport(businessDate, mode) });
  });
}

export const analyticsRouter = Router();
analyticsRouter.get("/", async (request, response) => {
  const { startDate, endDate, dates } = parseAnalyticsQuery(request.query);
  response.json({ data: await getAnalytics(startDate, endDate, dates) });
});
