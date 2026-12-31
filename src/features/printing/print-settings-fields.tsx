import { Pressable, Text, View } from "react-native";
import { FormField } from "@/components/ui/form-field";
import { paperSizes, type PaperSizeId } from "./paper-sizes";
import {
  defaultPrintSettings,
  maxAddressLength,
  maxBusinessNameLength,
  maxPhoneLength,
  type PrintSettings,
  type PrintSettingsErrors,
} from "./print-settings";

type FieldsProps = {
  draft: PrintSettings;
  errors: PrintSettingsErrors;
  onChange: <K extends keyof PrintSettings>(key: K, value: PrintSettings[K]) => void;
};

export function BusinessHeaderFields({ draft, errors, onChange }: FieldsProps) {
  return (
    <View className="gap-4">
      <FormField
        label="Business name"
        placeholder={defaultPrintSettings.businessName}
        value={draft.businessName}
        maxLength={maxBusinessNameLength}
        autoCapitalize="words"
        onChangeText={value => onChange("businessName", value)}
        error={errors.businessName}
        testID="print-business-name"
      />

      <FormField
        label="Address (optional)"
        placeholder="Street, city, PIN code"
        value={draft.address}
        maxLength={maxAddressLength}
        multiline
        numberOfLines={3}
        textAlignVertical="top"
        style={{ minHeight: 88 }}
        onChangeText={value => onChange("address", value)}
        error={errors.address}
        testID="print-business-address"
      />

      <FormField
        label="Phone / contact (optional)"
        placeholder="e.g. +91 98765 43210"
        keyboardType="phone-pad"
        value={draft.phone}
        maxLength={maxPhoneLength}
        onChangeText={value => onChange("phone", value)}
        error={errors.phone}
        testID="print-business-phone"
      />
    </View>
  );
}

type SizePickerProps = {
  value: PaperSizeId;
  onChange: (sizeId: PaperSizeId) => void;
};

export function PaperSizeDefaultsPicker({ value, onChange }: SizePickerProps) {
  return (
    <View className="flex-row flex-wrap gap-2">
      {paperSizes.map(size => {
        const selected = value === size.id;
        return (
          <Pressable
            key={size.id}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            accessibilityLabel={`${size.label}, ${size.subtitle}, ${size.description}`}
            testID={`print-default-size-${size.id}`}
            onPress={() => onChange(size.id)}
            className={`min-h-14 flex-1 basis-[46%] justify-center rounded-xl border px-3 py-2.5 active:opacity-75 ${
              selected
                ? "border-accent bg-accentsoft dark:border-accent-dark dark:bg-accentsoft-dark"
                : "border-line bg-panel dark:border-line-dark dark:bg-panel-dark"
            }`}
            style={{ borderCurve: "continuous" }}
          >
            <Text
              className={`text-sm font-bold ${
                selected ? "text-accent dark:text-accent-dark" : "text-ink dark:text-ink-dark"
              }`}
            >
              {size.label}
            </Text>
            <Text
              className={`text-xs ${
                selected ? "text-accent dark:text-accent-dark" : "text-muted dark:text-muted-dark"
              }`}
            >
              {size.subtitle} · {size.description}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function InvoiceHeaderPreview({ settings }: { settings: PrintSettings }) {
  const businessName = settings.businessName.replace(/\s+/g, " ").trim() || defaultPrintSettings.businessName;
  const address = settings.address.replace(/\r\n?/g, "\n").trim();
  const phone = settings.phone.replace(/\s+/g, " ").trim();

  return (
    <View
      className="gap-1.5 rounded-xl border p-4"
      style={{
        borderCurve: "continuous",
        backgroundColor: "#FFFFFF",
        borderColor: "#D4D7D2",
      }}
    >
      <Text className="text-[10px] font-semibold uppercase tracking-widest" style={{ color: "#666666" }}>
        Invoice header preview
      </Text>
      <View
        className="flex-row items-start justify-between gap-3 pt-1"
        style={{ borderBottomWidth: 2, borderBottomColor: "#111111", paddingBottom: 10 }}
      >
        <View className="min-w-0 flex-1 gap-0.5">
          <Text className="text-base font-bold" style={{ color: "#111111" }}>
            {businessName}
          </Text>
          {address ? (
            <Text className="text-xs leading-4" style={{ color: "#444444" }}>
              {address}
            </Text>
          ) : (
            <Text className="text-xs italic" style={{ color: "#888888" }}>
              No address added
            </Text>
          )}
          {phone ? (
            <Text className="text-xs leading-4" style={{ color: "#444444" }}>
              Phone: {phone}
            </Text>
          ) : (
            <Text className="text-xs italic" style={{ color: "#888888" }}>
              No phone added
            </Text>
          )}
        </View>
        <View className="items-end">
          <Text className="text-[10px] font-bold tracking-wider" style={{ color: "#111111" }}>
            PURCHASE INVOICE
          </Text>
          <Text className="text-xs font-semibold" style={{ color: "#555555" }}>
            INV-0001
          </Text>
        </View>
      </View>
    </View>
  );
}
