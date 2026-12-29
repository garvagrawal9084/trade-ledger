# Mongoose

Mongoose is a Node.js library for working with MongoDB. It manages database connections and provides model schemas, validation, query and transaction APIs.

## Why Trade Ledger uses it

Products, purchases, driver sales and payments will be persisted in MongoDB Atlas. Mongoose will provide a consistent way to define and access those records from the backend when their schemas are implemented.

## Current implementation

`backend/src/config/database.ts` connects using the URI and database name supplied by the backend environment. The connection has a limited server selection timeout and connection pool size. Automatic collection and index creation is disabled until the schema setup is explicitly implemented.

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

- [Mongoose connection documentation](https://mongoosejs.com/docs/connections.html)
- [Mongoose schemas](https://mongoosejs.com/docs/guide.html)
