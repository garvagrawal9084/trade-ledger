import { model, Schema } from "mongoose";
import { nameField, nonnegativeIntegerField } from "./fields.ts";

const auditLogSchema = new Schema(
  {
    entityType: {
      type: String,
      enum: ["purchase", "payment", "driverSale", "damageHandover"],
      required: true,
      immutable: true,
    },
    entityId: { type: Schema.Types.ObjectId, required: true, immutable: true },
    action: {
      type: String,
      enum: ["corrected", "cancelled"],
      required: true,
      immutable: true,
    },
    reason: { ...nameField, immutable: true },
    previousVersion: { ...nonnegativeIntegerField, immutable: true },
    previousSnapshot: {
      type: Schema.Types.Mixed,
      required: true,
      immutable: true,
      validate: {
        validator: (value: unknown) =>
          value !== null && typeof value === "object" && !Array.isArray(value),
        message: "A correction requires the previous record snapshot.",
      },
    },
  },
  { timestamps: { createdAt: true, updatedAt: false }, strict: "throw" },
);

auditLogSchema.index({ entityType: 1, entityId: 1, createdAt: -1 });

export const AuditLog = model("AuditLog", auditLogSchema, "auditLogs");
