import { AuditLog } from "./audit-log.ts";
import { Counter } from "./counter.ts";
import { Driver } from "./driver.ts";
import { DriverSale } from "./driver-sale.ts";
import { Payment } from "./payment.ts";
import { Product } from "./product.ts";
import { Purchase } from "./purchase.ts";
import { Supplier } from "./supplier.ts";
import { SupplierProduct } from "./supplier-product.ts";
import { PurchaseCredit, SupplierCreditBalance } from "./supplier-credit.ts";

export { AuditLog, Counter, Driver, DriverSale, Payment, Product, Purchase, Supplier, SupplierProduct, PurchaseCredit, SupplierCreditBalance };

export const databaseModels = [
  Product,
  Supplier,
  SupplierProduct,
  SupplierCreditBalance,
  PurchaseCredit,
  Driver,
  Purchase,
  Payment,
  DriverSale,
  Counter,
  AuditLog,
] as const;
