import { useState } from "react";
import { Host, Picker } from "@expo/ui";
import { Text, View } from "react-native";
import { ActiveField } from "@/components/ui/active-field";
import { FormField } from "@/components/ui/form-field";
import { EditorLoadState, FormFrame } from "@/features/master-data/form-frame";
import { useRecordEditor } from "@/features/master-data/use-record-editor";
import { productsApi } from "./api";
import { initialProductDraft, toProductDraft, validateProductDraft, type DiscountMode, type ProductDraft } from "./form";

const discountOptions: { value: DiscountMode; label: string }[] = [
  { value: "unset", label: "Not configured" },
  { value: "none", label: "No discount" },
  { value: "percentage", label: "Percentage (%)" },
  { value: "perUnit", label: "Fixed per unit (₹)" },
  { value: "fixedLine", label: "Fixed per line (₹)" },
];

export function ProductForm({ id }: { id?: string }) {
  const editor = useRecordEditor({ api: productsApi, id, initialDraft: initialProductDraft,
    fromRecord: toProductDraft, returnHref: "/purchases/products", singular: "product" });
  const [errors, setErrors] = useState<Partial<Record<keyof ProductDraft, string>>>({});

  if (editor.state.kind !== "ready") {
    return <EditorLoadState singular="product" message={editor.state.kind === "error" ? editor.state.message : undefined} onRetry={editor.retry} />;
  }

  const { values, original } = editor.state;

  function change<K extends keyof ProductDraft>(field: K, value: ProductDraft[K]) {
    setErrors(previous => ({ ...previous, [field]: undefined }));
    editor.change(field, value);
  }

  function onSave() {
    const result = validateProductDraft(values);
    setErrors(result.errors);
    if (result.input) editor.submit(result.input, validateProductDraft(original).input);
  }

  const numericDiscount = values.discountMode === "percentage" || values.discountMode === "perUnit" || values.discountMode === "fixedLine";

  return (
    <FormFrame label={id ? "Save changes" : "Add product"} saving={editor.saving} disabled={!!id && !editor.dirty}
      error={editor.saveError} onSave={onSave} onCancel={editor.leave}>
      <View className="gap-4">
        <Text className="text-lg font-semibold text-ink dark:text-ink-dark">Product details</Text>
        <FormField label="Product name" placeholder="e.g. Milk 500 ml" autoCapitalize="words" editable={!editor.saving}
          value={values.name} error={errors.name} testID="product-name" onChangeText={value => change("name", value)} />
        <FormField label="Unit (optional)" placeholder="e.g. piece, box, packet" editable={!editor.saving}
          value={values.unit} error={errors.unit} testID="product-unit" onChangeText={value => change("unit", value)} />
      </View>
      <View className="gap-4">
        <Text className="text-lg font-semibold text-ink dark:text-ink-dark">Default unit prices</Text>
        <FormField label="Purchase price (₹)" placeholder="0.00" keyboardType="decimal-pad" editable={!editor.saving}
          value={values.purchasePrice} error={errors.purchasePrice} testID="purchase-price" onChangeText={value => change("purchasePrice", value)} />
        <FormField label="Sale price (₹)" placeholder="0.00" keyboardType="decimal-pad" editable={!editor.saving}
          value={values.salePrice} error={errors.salePrice} testID="sale-price" onChangeText={value => change("salePrice", value)} />
      </View>
      <View className="gap-4">
        <Text className="text-lg font-semibold text-ink dark:text-ink-dark">Company LESS</Text>
        <View className="gap-2">
          <Text className="text-sm font-semibold text-ink dark:text-ink-dark">Discount type</Text>
          <View className="rounded-xl border border-line bg-panel px-3 py-2 dark:border-line-dark dark:bg-panel-dark">
            <Host matchContents={{ vertical: true }} style={{ width: "100%" }}>
              <Picker<DiscountMode> selectedValue={values.discountMode} accessibilityLabel="Discount type" testID="discount-type" enabled={!editor.saving}
                onValueChange={mode => {
                  if (mode !== values.discountMode) {
                    change("discountMode", mode);
                    change("discountValue", "");
                  }
                }}>
                {discountOptions.map(option => <Picker.Item key={option.value} label={option.label} value={option.value} />)}
              </Picker>
            </Host>
          </View>
        </View>
        {numericDiscount ? <FormField label={values.discountMode === "percentage" ? "Discount percentage (%)" : "Discount amount (₹)"}
          placeholder="0.00" keyboardType="decimal-pad" editable={!editor.saving} value={values.discountValue}
          error={errors.discountValue} testID="discount-value" onChangeText={value => change("discountValue", value)} /> : null}
        <Text className="text-sm leading-5 text-muted dark:text-muted-dark">Defaults are used for future purchases. Saved invoices retain their recorded prices and discounts.</Text>
      </View>
      <ActiveField active={values.active} onChange={value => change("active", value)} disabled={editor.saving} />
    </FormFrame>
  );
}
