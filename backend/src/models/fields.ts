import { Schema, Types } from "mongoose";

export const documentOptions = {
  timestamps: true,
  strict: "throw",
} as const;

export const financialDocumentOptions = {
  ...documentOptions,
  optimisticConcurrency: true,
} as const;

export const nonnegativeIntegerField = {
  type: Number,
  required: true,
  validate: {
    validator: (value: number) => Number.isSafeInteger(value) && value >= 0,
    message: "Value must be a nonnegative, safe integer.",
  },
} as const;

export const optionalPositiveIntegerField = {
  type: Number,
  required: false,
  default: null,
  validate: {
    validator: (value: number | null) =>
      value == null || (Number.isSafeInteger(value) && value >= 1),
    message: "Value must be a positive, safe integer.",
  },
} as const;

export const optionalNonnegativeIntegerField = {
  type: Number,
  required: false,
  default: null,
  validate: {
    validator: (value: number | null) =>
      value == null || (Number.isSafeInteger(value) && value >= 0),
    message: "Value must be a nonnegative, safe integer.",
  },
} as const;

export const moneyField = {
  ...nonnegativeIntegerField,
  validate: {
    ...nonnegativeIntegerField.validate,
    message: "Money must be a nonnegative, safe integer in minor units.",
  },
} as const;

export const pendingMoneyField = {
  ...moneyField,
  required: false,
  default: null,
  validate: {
    ...moneyField.validate,
    validator: (value: number | null) =>
      value == null || moneyField.validate.validator(value),
  },
} as const;

export const signedMoneyField = {
  type: Number,
  required: true,
  validate: {
    validator: (value: number) => Number.isSafeInteger(value),
    message: "Adjustment must be a safe integer in minor units.",
  },
} as const;

export const pendingSignedMoneyField = {
  ...signedMoneyField,
  required: false,
  default: null,
  validate: {
    ...signedMoneyField.validate,
    validator: (value: number | null) =>
      value == null || Number.isSafeInteger(value),
  },
} as const;

export function matchesMinorTotal(
  total: number | null | undefined,
  values: (number | null | undefined)[],
) {
  if (total == null || !Number.isSafeInteger(total)) return false;

  let sum = 0n;
  for (const value of values) {
    if (value == null || !Number.isSafeInteger(value)) return false;
    sum += BigInt(value);
  }
  return sum === BigInt(total);
}

function decimalParts(value: Types.Decimal128) {
  const match = /^([+-]?)(\d+)(?:\.(\d+))?(?:e([+-]?\d+))?$/i.exec(
    value.toString(),
  );
  if (!match) return null;

  const fractionalDigits = match[3] ?? "";
  const digits = BigInt(match[2] + fractionalDigits);
  return {
    coefficient: match[1] === "-" ? -digits : digits,
    exponent: Number(match[4] ?? 0) - fractionalDigits.length,
  };
}

export function isNonnegativeDecimal(value: Types.Decimal128) {
  const parts = decimalParts(value);
  return parts !== null && parts.coefficient >= 0n;
}

export function decimalAtMost(left: Types.Decimal128, right: Types.Decimal128) {
  const leftParts = decimalParts(left);
  const rightParts = decimalParts(right);
  if (!leftParts || !rightParts) return false;

  const exponent = Math.min(leftParts.exponent, rightParts.exponent);
  const leftInteger =
    leftParts.coefficient * 10n ** BigInt(leftParts.exponent - exponent);
  const rightInteger =
    rightParts.coefficient * 10n ** BigInt(rightParts.exponent - exponent);
  return leftInteger <= rightInteger;
}

export function decimalsAddTo(
  left: Types.Decimal128,
  right: Types.Decimal128,
  total: Types.Decimal128,
) {
  const leftParts = decimalParts(left);
  const rightParts = decimalParts(right);
  const totalParts = decimalParts(total);
  if (!leftParts || !rightParts || !totalParts) return false;

  const exponent = Math.min(leftParts.exponent, rightParts.exponent, totalParts.exponent);
  const leftInteger =
    leftParts.coefficient * 10n ** BigInt(leftParts.exponent - exponent);
  const rightInteger =
    rightParts.coefficient * 10n ** BigInt(rightParts.exponent - exponent);
  const totalInteger =
    totalParts.coefficient * 10n ** BigInt(totalParts.exponent - exponent);
  return leftInteger + rightInteger === totalInteger;
}

export const quantityField = {
  type: Schema.Types.Decimal128,
  required: true,
  validate: {
    validator: isNonnegativeDecimal,
    message: "Quantity must be a finite, nonnegative decimal.",
  },
} as const;

export const pendingQuantityField = {
  ...quantityField,
  required: false,
  default: null,
  validate: {
    ...quantityField.validate,
    validator: (value: Types.Decimal128 | null) =>
      value == null || isNonnegativeDecimal(value),
  },
} as const;

export const businessDateField = {
  type: String,
  required: true,
  validate: {
    validator(value: string) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
      const date = new Date(`${value}T00:00:00.000Z`);
      return (
        Number.isFinite(date.getTime()) &&
        date.toISOString().slice(0, 10) === value
      );
    },
    message: "Business date must be a valid YYYY-MM-DD date.",
  },
} as const;

export const currencyField = {
  type: String,
  required: true,
  default: "INR",
  uppercase: true,
  match: /^[A-Z]{3}$/,
} as const;

export const nameField = { type: String, required: true, trim: true } as const;

export const idempotencyKeyField = {
  type: String,
  required: true,
  trim: true,
  immutable: true,
} as const;

const maximumPercentage = Types.Decimal128.fromString("100");

export const discountSchema = new Schema(
  {
    type: {
      type: String,
      required: true,
      enum: ["none", "percentage", "perUnit", "fixedLine"],
    },
    percentage: {
      ...pendingQuantityField,
      validate: {
        validator: (value: Types.Decimal128 | null) =>
          value == null ||
          (isNonnegativeDecimal(value) && decimalAtMost(value, maximumPercentage)),
        message: "Percentage must be between 0 and 100.",
      },
    },
    amountMinor: pendingMoneyField,
  },
  { _id: false, strict: "throw" },
);

discountSchema.pre("validate", function () {
  const hasPercentage = this.percentage != null;
  const hasAmount = this.amountMinor != null;

  if (this.type === "none" && (hasPercentage || hasAmount)) {
    this.invalidate("type", "A no-discount entry cannot contain a discount value.");
  }
  if (this.type === "percentage" && (!hasPercentage || hasAmount)) {
    this.invalidate("percentage", "A percentage discount requires only a percentage.");
  }
  if (
    (this.type === "perUnit" || this.type === "fixedLine") &&
    (!hasAmount || hasPercentage)
  ) {
    this.invalidate("amountMinor", "A fixed discount requires only a minor-unit amount.");
  }
});
