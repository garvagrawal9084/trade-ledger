import { useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { ActionButton } from "@/components/ui/action-button";
import { BottomActionBar } from "@/components/ui/bottom-action-bar";
import { FormSection } from "@/components/ui/form-section";
import { cacheStorage } from "@/services/cache-storage";
import {
  defaultPrintSettings,
  loadPrintSettings,
  trySavePrintSettings,
  validatePrintSettings,
  type PrintSettings,
  type PrintSettingsErrors,
} from "./print-settings";
import {
  BusinessHeaderFields,
  InvoiceHeaderPreview,
  PaperSizeDefaultsPicker,
} from "./print-settings-fields";

type Notice = { kind: "success" | "error"; message: string };

function isSameSettings(a: PrintSettings, b: PrintSettings) {
  return (
    a.businessName === b.businessName &&
    a.address === b.address &&
    a.phone === b.phone &&
    a.defaultPaperSize === b.defaultPaperSize
  );
}

export function BusinessSettingsScreen() {
  const [savedSettings, setSavedSettings] = useState<PrintSettings>(defaultPrintSettings);
  const [draft, setDraft] = useState<PrintSettings>(defaultPrintSettings);
  const [errors, setErrors] = useState<PrintSettingsErrors>({});
  const [notice, setNotice] = useState<Notice | null>(null);
  const dirtyRef = useRef(false);

  useFocusEffect(
    useCallback(() => {
      if (dirtyRef.current) return;
      const loaded = loadPrintSettings(cacheStorage);
      setSavedSettings(loaded);
      setDraft(loaded);
    }, []),
  );

  const dirty = !isSameSettings(draft, savedSettings);

  function handleChange<K extends keyof PrintSettings>(key: K, value: PrintSettings[K]) {
    dirtyRef.current = true;
    setNotice(null);
    setErrors(previous => ({ ...previous, [key]: undefined }));
    setDraft(previous => ({ ...previous, [key]: value }));
  }

  function handleSave() {
    const validation = validatePrintSettings(draft);
    setErrors(validation.errors);
    if (!validation.valid || !validation.value) {
      setNotice({ kind: "error", message: "Please fix the highlighted fields before saving." });
      return;
    }

    const result = trySavePrintSettings(validation.value, cacheStorage);
    if (!result.ok) {
      setNotice({ kind: "error", message: result.error });
      return;
    }

    dirtyRef.current = false;
    setSavedSettings(result.settings);
    setDraft(result.settings);
    setErrors({});
    setNotice({
      kind: "success",
      message: "Saved on this device. Every printed invoice and PDF will use these details automatically.",
    });
  }

  function handleRevert() {
    dirtyRef.current = false;
    setDraft(savedSettings);
    setErrors({});
    setNotice(null);
  }

  return (
    <View className="flex-1 bg-canvas dark:bg-canvas-dark">
      <ScrollView
        className="flex-1"
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        contentContainerClassName="w-full max-w-2xl self-center gap-6 px-4 pb-6 pt-4 sm:px-6"
      >
        <Text className="px-1 text-body text-muted dark:text-muted-dark">
          Save your business name, address, and phone number once on this device so you do not have to re-enter them for every invoice or PDF.
        </Text>

        {notice ? (
          <View
            className={`rounded-2xl border px-4 py-4 ${
              notice.kind === "error"
                ? "border-danger bg-dangersoft dark:border-danger-dark dark:bg-dangersoft-dark"
                : "border-accentborder bg-accenttint dark:border-accentborder-dark dark:bg-accenttint-dark"
            }`}
            style={{ borderCurve: "continuous" }}
          >
            <Text
              accessibilityRole={notice.kind === "error" ? "alert" : "text"}
              className={`text-body font-medium ${
                notice.kind === "error"
                  ? "text-danger dark:text-danger-dark"
                  : "text-accent dark:text-accent-dark"
              }`}
            >
              {notice.message}
            </Text>
          </View>
        ) : null}

        <InvoiceHeaderPreview settings={draft} />

        <FormSection
          title="Invoice header"
          description="Printed at the top of purchase invoices and PDFs."
        >
          <BusinessHeaderFields draft={draft} errors={errors} onChange={handleChange} />
        </FormSection>

        <FormSection
          title="Default print size"
          description="Selected automatically when you open Print / PDF."
        >
          <PaperSizeDefaultsPicker
            value={draft.defaultPaperSize}
            onChange={sizeId => handleChange("defaultPaperSize", sizeId)}
          />
        </FormSection>
      </ScrollView>

      <BottomActionBar>
        <View className="flex-row gap-4">
          {dirty ? (
            <ActionButton
              label="Discard"
              secondary
              onPress={handleRevert}
              testID="discard-business-settings"
            />
          ) : null}
          <ActionButton
            label="Save details"
            icon={{ ios: "checkmark.circle.fill", android: "check_circle", web: "check_circle" }}
            onPress={handleSave}
            testID="save-business-settings"
            style={{ flex: 1 }}
          />
        </View>
      </BottomActionBar>
    </View>
  );
}
