import { useState } from "react";
import { Host, Picker } from "@expo/ui";
import { Pressable, Text, View } from "react-native";
import { ActiveField } from "@/components/ui/active-field";
import { FormSection } from "@/components/ui/form-section";
import { FormField } from "@/components/ui/form-field";
import { EditorLoadState, FormFrame } from "@/features/master-data/form-frame";
import { useRecordEditor } from "@/features/master-data/use-record-editor";
import { tabularNums } from "@/theme/tokens";
import { formatMoney, parseMoneyMinor } from "@/utils/money";
import { cratePriceMinor, parsePositiveInteger } from "@/utils/quantity";
import { productsApi } from "./api";
import {
  initialProductDraft,
  toProductDraft,
  validateProductDraft,
  type DiscountMode,
  type ProductDraft,
  type UnitMode,
} from "./form";

const unitOptions: { value: UnitMode; label: string }[] = [
  { value: "piece", label: "Pieces" },
  { value: "crate", label: "Crate" },
  { value: "custom", label: "Other" },
];

const discountOptions: { value: DiscountMode; label: string }[] = [
  { value: "unset", label: "Not configured" },
  { value: "none", label: "No discount" },
  { value: "percentage", label: "Percentage (%)" },
  { value: "perUnit", label: "Fixed per piece / unit (₹)" },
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

  function selectUnitMode(mode: UnitMode) {
    if (mode === values.unitMode) return;
    setErrors(previous => ({ ...previous, unit: undefined, piecesPerCrate: undefined }));
    editor.change("unitMode", mode);
    if (mode === "piece") {
      editor.change("unit", "piece");
      editor.change("piecesPerCrate", "");
    } else if (mode === "crate") {
      editor.change("unit", "crate");
    } else {
      editor.change("unit", values.unit === "piece" || values.unit === "crate" ? "" : values.unit);
      editor.change("piecesPerCrate", "");
    }
  }

  function onSave() {
    const result = validateProductDraft(values);
    setErrors(result.errors);
    if (result.input) editor.submit(result.input, validateProductDraft(original).input);
  }

  const numericDiscount = values.discountMode === "percentage" || values.discountMode === "perUnit" || values.discountMode === "fixedLine";
  const isCrate = values.unitMode === "crate";
  const parsedPiecesPerCrate = isCrate ? parsePositiveInteger(values.piecesPerCrate) : null;
  const parsedPurchaseMinor = parseMoneyMinor(values.purchasePrice);
  const parsedSaleMinor = parseMoneyMinor(values.salePrice);
  const purchaseCrateTotal = parsedPiecesPerCrate !== null && parsedPurchaseMinor !== null
    ? cratePriceMinor(parsedPurchaseMinor, parsedPiecesPerCrate)
    : null;
  const saleCrateTotal = parsedPiecesPerCrate !== null && parsedSaleMinor !== null
    ? cratePriceMinor(parsedSaleMinor, parsedPiecesPerCrate)
    : null;

  return (
    <FormFrame label={id ? "Save changes" : "Add product"} saving={editor.saving} disabled={!!id && !editor.dirty}
      error={editor.saveError} onSave={onSave} onCancel={editor.leave}>
      <FormSection title="Product details">
        <FormField label="Product name" placeholder="e.g. Perfect Atta Bread 450g" autoCapitalize="words" editable={!editor.saving}
          value={values.name} error={errors.name} testID="product-name" onChangeText={value => change("name", value)} />

        <View className="gap-2">
          <Text className="text-body font-semibold text-ink dark:text-ink-dark">Unit</Text>
          <View className="flex-row gap-2" accessibilityRole="radiogroup" accessibilityLabel="Product unit">
            {unitOptions.map(option => {
              const selected = values.unitMode === option.value;
              return (
                <Pressable
                  key={option.value}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: selected, disabled: editor.saving }}
                  disabled={editor.saving}
                  testID={`product-unit-mode-${option.value}`}
                  onPress={() => selectUnitMode(option.value)}
                  className={`min-h-12 flex-1 items-center justify-center rounded-xl border px-3 py-2 active:opacity-80 ${
                    selected
                      ? "border-accent bg-accenttint dark:border-accent-dark dark:bg-accenttint-dark"
                      : "border-line bg-canvas dark:border-line-dark dark:bg-canvas-dark"
                  }`}
                  style={{ borderCurve: "continuous" }}
                >
                  <Text className={`text-meta font-semibold ${
                    selected ? "text-accent dark:text-accent-dark" : "text-ink dark:text-ink-dark"
                  }`}>
                    {option.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {isCrate ? (
          <FormField
            label="Pieces per crate"
            placeholder="e.g. 12"
            hint="How many individual pieces are packed inside 1 crate."
            keyboardType="number-pad"
            editable={!editor.saving}
            value={values.piecesPerCrate}
            error={errors.piecesPerCrate}
            testID="pieces-per-crate"
            onChangeText={value => change("piecesPerCrate", value)}
          />
        ) : null}

        {values.unitMode === "custom" ? (
          <FormField label="Unit name (optional)" placeholder="e.g. box, packet, kg" editable={!editor.saving}
            value={values.unit} error={errors.unit} testID="product-unit" onChangeText={value => change("unit", value)} />
        ) : null}
      </FormSection>

      <FormSection title={isCrate ? "Default prices (per piece)" : "Default unit prices"}>
        <FormField label={isCrate ? "Purchase price per piece (₹)" : "Purchase price (₹)"} placeholder="0.00" keyboardType="decimal-pad" editable={!editor.saving}
          value={values.purchasePrice} error={errors.purchasePrice} testID="purchase-price" onChangeText={value => change("purchasePrice", value)} />
        <FormField label={isCrate ? "Sale price per piece (₹)" : "Sale price (₹)"} placeholder="0.00" keyboardType="decimal-pad" editable={!editor.saving}
          value={values.salePrice} error={errors.salePrice} testID="sale-price" onChangeText={value => change("salePrice", value)} />

        {isCrate && parsedPiecesPerCrate !== null ? (
          <View
            className="gap-2 rounded-xl bg-accenttint px-4 py-4 dark:bg-accenttint-dark"
            style={{ borderCurve: "continuous" }}
            testID="crate-price-preview"
          >
            <Text className="text-meta font-semibold text-accent dark:text-accent-dark" style={tabularNums}>
              1 crate = {parsedPiecesPerCrate} {parsedPiecesPerCrate === 1 ? "piece" : "pieces"}
            </Text>
            {purchaseCrateTotal !== null ? (
              <Text className="text-meta text-ink dark:text-ink-dark" style={tabularNums}>
                Purchase: {formatMoney(purchaseCrateTotal)} / crate ({parsedPiecesPerCrate} × {formatMoney(parsedPurchaseMinor!)})
              </Text>
            ) : null}
            {saleCrateTotal !== null ? (
              <Text className="text-meta text-ink dark:text-ink-dark" style={tabularNums}>
                Sale: {formatMoney(saleCrateTotal)} / crate ({parsedPiecesPerCrate} × {formatMoney(parsedSaleMinor!)})
              </Text>
            ) : null}
            <Text className="text-meta text-muted dark:text-muted-dark">
              In purchases, enter crates (plus optional loose pieces) and total pieces and amount calculate automatically.
            </Text>
          </View>
        ) : null}
      </FormSection>

      <FormSection title="Company LESS">
        <View className="gap-2">
          <Text className="text-body font-semibold text-ink dark:text-ink-dark">Discount type</Text>
          <View className="rounded-xl border border-line bg-canvas px-4 py-2 dark:border-line-dark dark:bg-canvas-dark" style={{ borderCurve: "continuous" }}>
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
        <Text className="text-meta text-muted dark:text-muted-dark">Defaults are used when supplier or area pricing is not configured. Saved invoices retain their recorded prices and discounts.</Text>
      </FormSection>
      <ActiveField active={values.active} onChange={value => change("active", value)} disabled={editor.saving} />
    </FormFrame>
  );
}
