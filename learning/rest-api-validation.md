# REST API validation and partial updates

An API contract defines the accepted request fields, the response shape and the behavior of each endpoint. Request validation ensures the service works with correctly typed data before it reaches the database.

The master-data validators in `backend/src/validators/master-data.ts` check names, ObjectIds, minor-unit prices, decimal discounts, search parameters and pagination. Each request passes only allowed fields to its service. Mongoose provides an additional validation layer before storing the record.

## Example

This request deactivates a supplier while keeping its original ID and other fields:

```http
PATCH /suppliers/507f1f77bcf86cd799439011
Content-Type: application/json

{"active": false}
```

PATCH requests contain only the fields to be edited. An omitted field preserves the old value. Nullable fields, such as a product's optional unit, can be explicitly cleared with null.

List requests use a page number and a bounded limit so an expanding catalog does not have to load every record at once. A result contains `data` and `pagination`.

Errors carry a stable code and a request ID. The request ID can be used to correlate a client-visible error with the server log without exposing the user's request contents.

See the [master-data API contract](../docs/MASTER_DATA_API.md) for the complete endpoints and request shapes.
