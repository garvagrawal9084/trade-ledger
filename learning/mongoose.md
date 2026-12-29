# Mongoose

Mongoose is a Node.js library for working with MongoDB. It manages database connections and provides model schemas, validation, query and transaction APIs.

## Why Trade Ledger uses it

Products, purchases, driver sales and payments are modeled in MongoDB Atlas. Mongoose defines their fields, validation rules, references and indexes for use when the business APIs are implemented.

## Current implementation

`backend/src/config/database.ts` connects using the URI and database name supplied by the backend environment. The connection has a limited server selection timeout and connection pool size. Automatic collection and index creation is disabled so the explicit `db:init` command controls schema initialization.

The schemas in `backend/src/models/` store the reusable catalog and historical transaction documents. A purchase embeds its product lines, which preserves the names and prices recorded during that transaction. The product ID links each line to the reusable product.

For example, model validation can be run without saving a document:

```ts
const product = new Product({
  name: "Example product",
  defaultPurchasePriceMinor: 5000,
  defaultSalePriceMinor: 6000,
});

await product.validate();
```

The database check script calls MongoDB's ping command and closes the connection afterward.

```ts
const client = await connectDatabase();
const database = client.connection.db;

if (database) {
  await database.command({ ping: 1 });
}

await disconnectDatabase();
```

Run the check from `backend/` using `npm run db:check`. A successful ping confirms that the server can communicate with the configured MongoDB database.

## Updating master records safely

The master-data service finds a document by its stable ID, changes only the validated fields, and saves the document. Optimistic concurrency uses the document version to detect another update to the same record while it is being edited.

```ts
const product = await Product.findById(productId).orFail();
product.defaultPurchasePriceMinor = 5500;
await product.save();
```

A purchase invoice contains its own historical price and product name. Editing the product's default price changes future prefills while existing purchase records retain their saved snapshot.

- [Mongoose connection documentation](https://mongoosejs.com/docs/connections.html)
- [Mongoose schemas](https://mongoosejs.com/docs/guide.html)
