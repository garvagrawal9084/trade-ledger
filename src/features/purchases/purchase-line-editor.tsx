import { Host, Picker } from "@expo/ui";
import { Text, View } from "react-native";
import { ActionButton } from "@/components/ui/action-button";
import { FormField } from "@/components/ui/form-field";
import { StatusBadge } from "@/components/ui/status-badge";
import type { DiscountMode } from "@/features/products/form";
import { tabularNums } from "@/theme/tokens";
import { usePalette } from "@/theme/use-palette";
import { formatMoney, parseMoneyMinor } from "@/utils/money";
import { cratePriceMinor, formatCrateBreakdown } from "@/utils/quantity";
import {
  previewPurchaseLine,
  resolvePurchaseLineQuantity,
  type PurchaseLineDraft,
  type PurchaseLineErrors,
} from "./draft";

const discountOptions: { value: DiscountMode; label: string }[] = [
  { value: "unset", label: "Not configured" },
  { value: "none", label: "No discount" },
  { value: "percentage", label: "Percentage (%)" },
  { value: "perUnit", label: "Fixed per piece / unit (₹)" },
  { value: "fixedLine", label: "Fixed per line (₹)" },
];

type Props = {
  line: PurchaseLineDraft;
  errors?: PurchaseLineErrors;
  onChange: (changes: Partial<PurchaseLineDraft>) => void;
  onRemove: () => void;
};

export function PurchaseLineEditor({ line, errors, onChange, onRemove }: Props) {
  const colors = usePalette();
  const isCrate = line.piecesPerCrate !== null;
  const numericDiscount = line.discountMode !== "unset" && line.discountMode !== "none";
  const resolved = isCrate ? resolvePurchaseLineQuantity(line) : null;
  const parsedPriceMinor = parseMoneyMinor(line.unitPrice);
  const perCrateMinor = isCrate && parsedPriceMinor !== null
    ? cratePriceMinor(parsedPriceMinor, line.piecesPerCrate!)
    : null;
  const preview = previewPurchaseLine(line);
  const priceField = (
    <FormField
      compact
      label={isCrate ? "Price / pc (₹)" : "Unit price (₹)"}
      hint={perCrateMinor !== null ? `${formatMoney(perCrateMinor)} per crate` : undefined}
      placeholder="0.00"
      keyboardType="decimal-pad"
      selectTextOnFocus
      value={line.unitPrice}
      onChangeText={unitPrice => onChange({ unitPrice })}
      error={errors?.unitPrice}
      testID={`price-${line.productId}`}
    />
  );

  return (
    <View
      className="gap-3 rounded-2xl border border-line bg-panel p-3 dark:border-line-dark dark:bg-panel-dark"
      style={{ borderCurve: "continuous", boxShadow: colors.shadows.card }}
    >
      <View className="flex-row items-start justify-between gap-4">
        <View className="min-w-0 flex-1 gap-1">
          <Text className="text-body font-bold text-ink dark:text-ink-dark" accessibilityRole="header">
            {line.productName}
          </Text>
          {isCrate ? (
            <StatusBadge label={`Crate · ${line.piecesPerCrate} pcs/crate`} tone="cobalt" tabular />
          ) : line.unit ? (
            <StatusBadge label={`Unit · ${line.unit}`} tone="neutral" />
          ) : null}
        </View>
        <ActionButton
          label="Remove"
          destructive
          compact
          onPress={onRemove}
          testID={`remove-product-${line.productId}`}
        />
      </View>

      {isCrate ? (
        <View className="gap-3">
          <View className="flex-row items-start gap-3">
            <View className="flex-1">
              <FormField
                compact
                label="Crates"
                placeholder="0"
                keyboardType="number-pad"
                selectTextOnFocus
                value={line.crateCount}
                onChangeText={crateCount => onChange({ crateCount })}
                error={errors?.crateCount}
                testID={`crate-count-${line.productId}`}
              />
            </View>
            <View className="flex-1">
              <FormField
                compact
                label="Loose pcs (opt.)"
                placeholder="0"
                keyboardType="number-pad"
                selectTextOnFocus
                value={line.loosePieces}
                onChangeText={loosePieces => onChange({ loosePieces })}
                error={errors?.loosePieces}
                testID={`loose-pieces-${line.productId}`}
              />
            </View>
          </View>

          <View
            className="flex-row items-center justify-between gap-2 rounded-xl bg-surface px-3 py-2 dark:bg-surface-dark"
            style={{ borderCurve: "continuous" }}
            testID={`crate-total-${line.productId}`}
          >
            <Text className="text-meta font-medium text-muted dark:text-muted-dark">
              Total pieces
            </Text>
            <Text
              className={`text-body font-bold ${
                resolved?.quantity ? "text-ink dark:text-ink-dark" : "text-muted dark:text-muted-dark"
              }`}
              style={tabularNums}
            >
              {resolved?.quantity
                ? formatCrateBreakdown({
                    quantity: resolved.quantity,
                    piecesPerCrate: line.piecesPerCrate,
                    crateCount: resolved.crateCount,
                    loosePieces: resolved.loosePieces,
                    unit: line.unit,
                  })
                : `1 crate = ${line.piecesPerCrate} pcs`}
            </Text>
          </View>

          <View className="flex-row items-start gap-3">
            <View className="flex-1">
              <FormField
                compact
                label="Damaged pcs"
                placeholder="0"
                keyboardType="decimal-pad"
                selectTextOnFocus
                value={line.damagedQuantity}
                onChangeText={damagedQuantity => onChange({ damagedQuantity })}
                error={errors?.damagedQuantity}
                testID={`damage-${line.productId}`}
              />
            </View>
            <View className="flex-1">{priceField}</View>
          </View>
        </View>
      ) : (
        <View className="flex-row items-start gap-3">
          <View className="flex-1">
            <FormField
              compact
              label="Quantity"
              placeholder="0"
              keyboardType="decimal-pad"
              selectTextOnFocus
              value={line.quantity}
              onChangeText={quantity => onChange({ quantity })}
              error={errors?.quantity}
              testID={`quantity-${line.productId}`}
            />
          </View>
          <View className="flex-1">
            <FormField
              compact
              label="Damaged qty"
              placeholder="0"
              keyboardType="decimal-pad"
              selectTextOnFocus
              value={line.damagedQuantity}
              onChangeText={damagedQuantity => onChange({ damagedQuantity })}
              error={errors?.damagedQuantity}
              testID={`damage-${line.productId}`}
            />
          </View>
        </View>
      )}

      {!isCrate ? priceField : null}

      <View className="gap-2">
        <Text className="text-meta font-semibold text-ink dark:text-ink-dark">Company LESS</Text>
        <View
          className="rounded-xl border border-line bg-canvas px-4 py-2 dark:border-line-dark dark:bg-canvas-dark"
          style={{ borderCurve: "continuous" }}
        >
          <Host matchContents={{ vertical: true }} style={{ width: "100%" }}>
            <Picker<DiscountMode>
              selectedValue={line.discountMode}
              accessibilityLabel="Purchase discount type"
              testID={`discount-type-${line.productId}`}
              onValueChange={discountMode => {
                if (discountMode !== line.discountMode) onChange({ discountMode, discountValue: "" });
              }}
            >
              {discountOptions.map(option => (
                <Picker.Item key={option.value} label={option.label} value={option.value} />
              ))}
            </Picker>
          </Host>
        </View>
        {errors?.discountMode ? (
          <Text accessibilityRole="alert" className="text-meta font-medium text-danger dark:text-danger-dark">
            {errors.discountMode}
          </Text>
        ) : null}
      </View>

      <View className="flex-row items-start gap-3">
        {numericDiscount ? (
          <View className="flex-1">
            <FormField
              compact
              label={line.discountMode === "percentage" ? "LESS (%)" : "LESS (₹)"}
              placeholder="0.00"
              keyboardType="decimal-pad"
              selectTextOnFocus
              value={line.discountValue}
              onChangeText={discountValue => onChange({ discountValue })}
              error={errors?.discountValue}
              testID={`discount-value-${line.productId}`}
            />
          </View>
        ) : null}

        <View className="flex-1">
          <FormField
            compact
            label="Damage credit (₹)"
            hint="Credit carried forward."
            value={line.damageCredit}
            keyboardType="decimal-pad"
            selectTextOnFocus
            onChangeText={damageCredit => onChange({ damageCredit })}
            error={errors?.damageCredit}
            testID={`damage-credit-${line.productId}`}
          />
        </View>
      </View>

      {preview ? (
        <View
          className="flex-row items-center justify-between gap-3 rounded-xl bg-accenttint px-3 py-3 dark:bg-accenttint-dark"
          style={{ borderCurve: "continuous" }}
        >
          <View className="min-w-0 flex-1 gap-1">
            <Text className="text-meta font-medium text-muted dark:text-muted-dark">Line preview</Text>
            <Text className="text-meta text-muted dark:text-muted-dark" style={tabularNums}>
              {isCrate ? `${preview.quantity} pcs × ₹${line.unitPrice} · ` : ""}
              Gross {formatMoney(preview.grossAmountMinor)}
              {preview.discountAmountMinor > 0 ? ` · LESS −${formatMoney(preview.discountAmountMinor)}` : ""}
            </Text>
          </View>
          <Text className="text-body font-bold text-accent dark:text-accent-dark" style={tabularNums}>
            {formatMoney(preview.totalAmountMinor)}
          </Text>
        </View>
      ) : null}
    </View>
  );
}
