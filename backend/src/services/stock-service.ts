import { Types } from "mongoose";
import { DriverSale, Product, Purchase } from "../models/index.ts";
import { addDecimalQuantities } from "../utils/daily-report.ts";

// Packaged transactions store pieces. Older transactions without a crate size
// retain their original unit, so incompatible quantities are never combined.
function stockUnit(path: string) {
  return {
    $cond: [
      { $gt: [{ $ifNull: [`${path}piecesPerCrate`, 0] }, 0] },
      "piece",
      { $let: {
        vars: { unit: { $toLower: { $trim: { input: { $ifNull: [`${path}unit`, ""] } } } } },
        in: { $cond: [{ $eq: ["$$unit", ""] }, "unspecified", "$$unit"] },
      } },
    ],
  };
}

type Quantity = Types.Decimal128 | number;
type StockTotal = {
  productId: Types.ObjectId;
  productName: string;
  active: boolean;
  unit: string;
  purchased: Quantity;
  purchaseDamaged: Quantity;
  dispatched: Quantity;
  returned: Quantity;
  available: Quantity;
};

function quantityText(value: Quantity) {
  const text = value.toString();
  const negative = text.startsWith("-");
  const magnitude = addDecimalQuantities(negative ? text.slice(1) : text, "0");
  return negative && magnitude !== "0" ? `-${magnitude}` : magnitude;
}

export async function getStock() {
  const totals = await Product.aggregate<StockTotal>([
    // Seed untouched products with zero on hand.
    { $project: { productId: "$_id", unit: stockUnit("$") } },
    { $unionWith: {
      coll: Purchase.collection.name,
      pipeline: [
        { $match: { status: "finalized" } },
        { $unwind: "$items" },
        { $project: {
          productId: "$items.productId", unit: stockUnit("$items."),
          purchased: "$items.quantity", purchaseDamaged: "$items.damagedQuantity",
        } },
      ],
    } },
    { $unionWith: {
      coll: DriverSale.collection.name,
      pipeline: [
        { $match: { status: { $in: ["dispatched", "finalized"] } } },
        { $unwind: "$items" },
        { $project: {
          productId: "$items.productId", unit: stockUnit("$items."),
          dispatched: "$items.dispatchedQuantity",
          returned: { $cond: [{ $eq: ["$status", "finalized"] }, "$items.returnedQuantity", 0] },
        } },
      ],
    } },
    { $group: {
      _id: { productId: "$productId", unit: "$unit" },
      purchased: { $sum: "$purchased" },
      purchaseDamaged: { $sum: "$purchaseDamaged" },
      dispatched: { $sum: "$dispatched" },
      returned: { $sum: "$returned" },
    } },
    { $lookup: { from: Product.collection.name, localField: "_id.productId", foreignField: "_id", as: "product" } },
    { $unwind: "$product" },
    { $project: {
      _id: 0, productId: "$_id.productId", unit: "$_id.unit",
      productName: "$product.name", active: "$product.active",
      purchased: 1, purchaseDamaged: 1, dispatched: 1, returned: 1,
      available: { $subtract: [{ $add: ["$purchased", "$returned"] }, { $add: ["$purchaseDamaged", "$dispatched"] }] },
    } },
    { $sort: { productName: 1, productId: 1, unit: 1 } },
  ]);

  return totals.map(row => ({
    productId: row.productId.toString(), productName: row.productName, active: row.active,
    unit: row.unit,
    purchased: quantityText(row.purchased), purchaseDamaged: quantityText(row.purchaseDamaged),
    dispatched: quantityText(row.dispatched), returned: quantityText(row.returned),
    available: quantityText(row.available),
  }));
}
