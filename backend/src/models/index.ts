import { AuditLog } from "./audit-log.ts";
import { Counter } from "./counter.ts";
import { Driver } from "./driver.ts";
import { DriverSale } from "./driver-sale.ts";
import { Payment } from "./payment.ts";
import { Product } from "./product.ts";
import { Purchase } from "./purchase.ts";
import { Supplier } from "./supplier.ts";

export { AuditLog, Counter, Driver, DriverSale, Payment, Product, Purchase, Supplier };

export const databaseModels = [
  Product,
  Supplier,
  Driver,
  Purchase,
  Payment,
  DriverSale,
  Counter,
  AuditLog,
] as const;
