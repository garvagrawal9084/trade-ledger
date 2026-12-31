# Crate packaging and piece conversion

## What it is

Wholesale bakery and FMCG bills commonly list products in **crates** (packages) while pricing and counting stock per **piece** (for example: `2 crates × 12 pcs/crate + 4 loose pcs = 28 pcs`, `28 pcs × ₹20.00/pc = ₹560.00`).

## Why this design is used

1. **Single authoritative pricing unit (per piece):** Keeping `unitPriceMinor`, `defaultPurchasePriceMinor`, and `perUnit` LESS per piece avoids rounding surprises, keeps damaged piece counts (`damagedQuantity <= quantity`) unambiguous, and preserves compatibility with existing money calculation helpers.
2. **Server-side authoritative calculation:** The backend reads `product.piecesPerCrate` from MongoDB inside the purchase transaction and computes total pieces with `BigInt` rather than trusting client totals.
3. **Immutable historical snapshots:** Purchase lines store `piecesPerCrate`, `crateCount`, and `loosePieces` alongside total `quantity` (pieces). If a supplier changes pack size from 12 to 10 pieces per crate later, old bills keep their exact original figures.
4. **Backward-compatible migrations:** Non-crate products leave crate fields `null`, old idempotency fingerprints remain unchanged, and `initializeDatabaseSchema()` recognizes previous JSON Schema validators so `collMod` upgrades safely.

## Where it lives in the codebase

- Backend models & validators:
  - `backend/src/models/fields.ts` (`optionalPositiveIntegerField`, `optionalNonnegativeIntegerField`)
  - `backend/src/models/product.ts` (`piecesPerCrate` and crate validation)
  - `backend/src/models/purchase.ts` (`piecesPerCrate`, `crateCount`, `loosePieces`, exact `BigInt` check)
  - `backend/src/models/collection-validator.ts` (`minimum` / `multipleOf` constraints)
  - `backend/src/config/initialize-schema.ts` (`previousProductValidator`, `previousPurchaseValidators`)
  - `backend/src/validators/master-data.ts` (`parseProductInput`)
  - `backend/src/services/product-service.ts` and `backend/src/services/supplier-product-service.ts`
  - `backend/src/services/purchase-service.ts` (`parseSupplierPurchase`, `prepareSuppliers`, `makeFingerprint`)
- Shared frontend helpers:
  - `src/utils/quantity.ts` (`isCrateUnit`, `computeCrateTotalPieces`, `cratePriceMinor`, `formatCrateBreakdown`, `formatPriceUnitLabel`, `formatDamageUnitLabel`)
- Mobile UI & printing:
  - `src/features/products/form.ts`, `product-form.tsx`, `product-list.tsx`
  - `src/features/purchases/supplier-pricing-api.ts`, `supplier-pricing-screen.tsx`
  - `src/features/purchases/draft.ts`, `purchase-line-editor.tsx`, `purchase-api.ts`, `purchase-invoice-screen.tsx`
  - `src/app/purchases/invoice/[id].tsx`
  - `src/features/printing/purchase-invoice-html.ts`, `invoice-paper-preview.tsx`

## Example

Product: `Perfect Bread 450g`, `unit: "crate"`, `piecesPerCrate: 12`, `defaultPurchasePriceMinor: 2000` (`₹20.00 / pc`, preview `₹240.00 / crate`).

Purchase line input:
- `crateCount: 2`
- `loosePieces: 4`
- `damagedQuantity: "3"` (always in pieces)

Server calculates:
- `quantity = 2 × 12 + 4 = "28"` pcs
- `grossAmountMinor = 28 × 2000 = 56000` (`₹560.00`)
- Validates `3 <= 28`
- Saves snapshot `{ piecesPerCrate: 12, crateCount: 2, loosePieces: 4, quantity: "28", damagedQuantity: "3" }`
