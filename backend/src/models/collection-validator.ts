import type { Schema } from "mongoose";

type JsonSchema = {
  bsonType?: string | string[];
  required?: string[];
  properties?: Record<string, JsonSchema>;
  items?: JsonSchema;
  additionalProperties?: boolean;
  minimum?: number;
  maximum?: number;
  multipleOf?: number;
  pattern?: string;
};

const signedMinorFields = new Set(["roundOffMinor", "roundOffTotalMinor"]);

function addDatabaseConstraints(schema: JsonSchema) {
  if (schema.properties) schema.additionalProperties = false;

  for (const [name, property] of Object.entries(schema.properties ?? {})) {
    if (signedMinorFields.has(name)) {
      property.minimum = Number.MIN_SAFE_INTEGER;
      property.maximum = Number.MAX_SAFE_INTEGER;
      property.multipleOf = 1;
    } else if (
      name.endsWith("Minor") ||
      name === "sequence" ||
      name === "previousVersion" ||
      name === "__v" ||
      name === "crateCount" ||
      name === "loosePieces"
    ) {
      property.minimum = 0;
      property.maximum = Number.MAX_SAFE_INTEGER;
      property.multipleOf = 1;
    }
    if (name === "piecesPerCrate") {
      property.minimum = 1;
      property.maximum = Number.MAX_SAFE_INTEGER;
      property.multipleOf = 1;
    }
    if (name === "quantity" || name.endsWith("Quantity") || name === "percentage") {
      property.minimum = 0;
    }
    if (name === "percentage") property.maximum = 100;
    if (name === "businessDate" || name.endsWith("BusinessDate")) property.pattern = "^\\d{4}-\\d{2}-\\d{2}$";
    if (name === "currency") property.pattern = "^[A-Z]{3}$";
    if (name === "previousSnapshot") property.bsonType = "object";

    addDatabaseConstraints(property);
  }

  if (schema.items) {
    if (schema.items.properties) schema.items.bsonType = "object";
    addDatabaseConstraints(schema.items);
  }
}

export function createCollectionValidator(schema: Schema) {
  const jsonSchema: JsonSchema = schema.toJSONSchema({ useBsonType: true });
  jsonSchema.bsonType = "object";
  addDatabaseConstraints(jsonSchema);

  for (const name of ["createdAt", "updatedAt"]) {
    const property = jsonSchema.properties?.[name];
    if (property) {
      property.bsonType = "date";
      (jsonSchema.required ??= []).push(name);
    }
  }

  return { $jsonSchema: jsonSchema };
}
