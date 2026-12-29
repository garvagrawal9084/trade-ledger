# MongoDB schema validation and indexes

MongoDB stores documents in collections. A schema defines which document fields and types the application expects. Database validators also reject invalid inserts and updates independently of the application's schema layer.

## How Trade Ledger uses them

The schema initializer converts the Mongoose definitions in `backend/src/models/` to MongoDB JSON Schema syntax. It adds numeric constraints for integer minor-unit amounts and decimal quantities, then creates collections using strict validation.

```ts
await database.createCollection("products", {
  validator: { $jsonSchema: productJsonSchema },
  validationAction: "error",
  validationLevel: "strict",
});
```

Indexes support common report filters and protect unique references. For example, each purchase invoice number has a unique index:

```ts
purchaseSchema.index({ invoiceNumber: 1 }, { unique: true });
```

Use `npm run db:init` from the backend directory to create or verify these collections and indexes. Changes to an existing collection validator require an intentional schema migration.

MongoDB validators enforce document structure and basic field constraints. Mongoose also checks contextual relationships within documents, such as damaged quantities relative to purchased quantities. Services will perform checks that need other documents, such as whether a referenced product exists or a payment allocation is permitted.

## References

- [MongoDB JSON Schema validation](https://www.mongodb.com/docs/manual/core/schema-validation/specify-json-schema/)
- [MongoDB BSON data types](https://www.mongodb.com/docs/manual/reference/bson-types/)
- [Mongoose validation](https://mongoosejs.com/docs/validation.html)
