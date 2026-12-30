import { Host, Picker } from "@expo/ui";
import { Text, View } from "react-native";
import { ActionButton } from "@/components/ui/action-button";
import { FormField } from "@/components/ui/form-field";
import type { DiscountMode } from "@/features/products/form";
import type { PurchaseLineDraft, PurchaseLineErrors } from "./draft";

const discountOptions: { value: DiscountMode; label: string }[] = [
  { value: "unset", label: "Not configured" },
  { value: "none", label: "No discount" },
  { value: "percentage", label: "Percentage (%)" },
  { value: "perUnit", label: "Fixed per unit (₹)" },
  { value: "fixedLine", label: "Fixed per line (₹)" },
];

type Props = {
  line: PurchaseLineDraft;
  errors?: PurchaseLineErrors;
  onChange: (changes: Partial<PurchaseLineDraft>) => void;
  onRemove: () => void;
};

export function PurchaseLineEditor({ line, errors, onChange, onRemove }: Props) {
  const numericDiscount = line.discountMode !== "unset" && line.discountMode !== "none";
  return (
    <View className="gap-4 rounded-2xl border border-line bg-panel p-4 dark:border-line-dark dark:bg-panel-dark" style={{ borderCurve: "continuous" }}>
      <View className="flex-row items-center justify-between gap-2">
        <View className="min-w-0 flex-1 gap-1">
          <Text className="text-lg font-semibold text-ink dark:text-ink-dark" accessibilityRole="header">{line.productName}</Text>
          {line.unit ? <Text className="text-sm text-muted dark:text-muted-dark">Unit · {line.unit}</Text> : null}
        </View>
        <ActionButton label="Remove" secondary compact onPress={onRemove} testID={`remove-product-${line.productId}`} />
      </View>
      <View className="flex-row items-start gap-3">
        <View className="flex-1">
          <FormField label="Quantity" placeholder="0" keyboardType="decimal-pad" value={line.quantity}
            onChangeText={quantity => onChange({ quantity })} error={errors?.quantity} testID={`quantity-${line.productId}`} />
        </View>
        <View className="flex-1">
          <FormField label="Damaged quantity" placeholder="0" keyboardType="decimal-pad" value={line.damagedQuantity}
            onChangeText={damagedQuantity => onChange({ damagedQuantity })} error={errors?.damagedQuantity} testID={`damage-${line.productId}`} />
        </View>
      </View>
      <FormField label="Purchase unit price (₹)" placeholder="0.00" keyboardType="decimal-pad" value={line.unitPrice}
        onChangeText={unitPrice => onChange({ unitPrice })} error={errors?.unitPrice} testID={`price-${line.productId}`} />
      <View className="gap-2">
        <Text className="text-sm font-semibold text-ink dark:text-ink-dark">Company LESS</Text>
        <View className="rounded-xl border border-line bg-canvas px-3 py-2 dark:border-line-dark dark:bg-canvas-dark" style={{ borderCurve: "continuous" }}>
          <Host matchContents={{ vertical: true }} style={{ width: "100%" }}>
            <Picker<DiscountMode> selectedValue={line.discountMode} accessibilityLabel="Purchase discount type"
              testID={`discount-type-${line.productId}`} onValueChange={discountMode => {
                if (discountMode !== line.discountMode) onChange({ discountMode, discountValue: "" });
              }}>
              {discountOptions.map(option => <Picker.Item key={option.value} label={option.label} value={option.value} />)}
            </Picker>
          </Host>
        </View>
        {errors?.discountMode ? <Text accessibilityRole="alert" className="text-sm text-danger dark:text-danger-dark">{errors.discountMode}</Text> : null}
      </View>
      {numericDiscount ? <FormField label={line.discountMode === "percentage" ? "Discount percentage (%)" : "Discount amount (₹)"}
        placeholder="0.00" keyboardType="decimal-pad" value={line.discountValue} onChangeText={discountValue => onChange({ discountValue })}
        error={errors?.discountValue} testID={`discount-value-${line.productId}`} /> : null}
      <FormField label="Damage credit (₹)" hint="This amount is carried forward for future purchases." value={line.damageCredit}
        keyboardType="decimal-pad" onChangeText={damageCredit => onChange({ damageCredit })} error={errors?.damageCredit} testID={`damage-credit-${line.productId}`} />
    </View>
  );
}
