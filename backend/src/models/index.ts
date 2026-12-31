import { Area } from "./area.ts";
import { AreaProduct } from "./area-product.ts";
import { AuditLog } from "./audit-log.ts";
import { Counter } from "./counter.ts";
import { DamageHandover } from "./damage-handover.ts";
import { Driver } from "./driver.ts";
import { DriverSale } from "./driver-sale.ts";
import { Payment } from "./payment.ts";
import { Product } from "./product.ts";
import { Purchase } from "./purchase.ts";
import { Supplier } from "./supplier.ts";
import { SupplierProduct } from "./supplier-product.ts";
import { PurchaseCredit, SupplierCreditBalance } from "./supplier-credit.ts";

export { Area, AreaProduct, AuditLog, Counter, DamageHandover, Driver, DriverSale, Payment, Product, Purchase, Supplier, SupplierProduct, PurchaseCredit, SupplierCreditBalance };

export const databaseModels = [
  Product,
  Supplier,
  SupplierProduct,
  SupplierCreditBalance,
  PurchaseCredit,
  Area,
  AreaProduct,
  Driver,
  Purchase,
  Payment,
  DriverSale,
  DamageHandover,
  Counter,
  AuditLog,
] as const;
