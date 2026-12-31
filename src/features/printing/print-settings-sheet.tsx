import { useState } from "react";
import { Modal, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ActionButton } from "@/components/ui/action-button";
import {
  validatePrintSettings,
  type PrintSettings,
  type PrintSettingsErrors,
} from "./print-settings";
import {
  BusinessHeaderFields,
  InvoiceHeaderPreview,
  PaperSizeDefaultsPicker,
} from "./print-settings-fields";

export type PrintSettingsSaveOutcome = { ok: true } | { ok: false; error: string };

type Props = {
  isPresented: boolean;
  initialSettings: PrintSettings;
  onDismiss: () => void;
  onSave: (settings: PrintSettings) => PrintSettingsSaveOutcome;
};

export function PrintSettingsSheet({ isPresented, initialSettings, onDismiss, onSave }: Props) {
  const insets = useSafeAreaInsets();
  const [draft, setDraft] = useState<PrintSettings>(initialSettings);
  const [errors, setErrors] = useState<PrintSettingsErrors>({});
  const [saveError, setSaveError] = useState<string | null>(null);

  function handleSave() {
    setSaveError(null);
    const result = validatePrintSettings(draft);
    setErrors(result.errors);
    if (result.valid && result.value) {
      const outcome = onSave(result.value);
      if (outcome.ok) {
        onDismiss();
      } else {
        setSaveError(outcome.error);
      }
    }
  }

  function change<K extends keyof PrintSettings>(key: K, value: PrintSettings[K]) {
    setSaveError(null);
    setErrors(previous => ({ ...previous, [key]: undefined }));
    setDraft(previous => ({ ...previous, [key]: value }));
  }

  return (
    <Modal
      visible={isPresented}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onDismiss}
    >
      <View
        className="flex-1 bg-canvas dark:bg-canvas-dark"
        style={{ paddingTop: process.env.EXPO_OS === "ios" ? 12 : Math.max(insets.top, 12) }}
      >
        <View className="flex-row items-center justify-between gap-4 border-b border-line px-4 pb-4 pt-2 dark:border-line-dark">
          <Text accessibilityRole="header" className="min-w-0 flex-1 text-heading font-bold text-ink dark:text-ink-dark">
            Business header &amp; defaults
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close business header settings"
            onPress={onDismiss}
            className="min-h-11 justify-center rounded-lg px-2 active:opacity-70"
          >
            <Text className="text-body font-semibold text-accent dark:text-accent-dark">Close</Text>
          </Pressable>
        </View>

        <ScrollView
          className="flex-1"
          contentContainerClassName="w-full max-w-2xl self-center gap-6 px-4 pt-4 sm:px-6"
          contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 24) + 16 }}
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets
        >
          <Text className="text-body text-muted dark:text-muted-dark">
            Shown at the top of printed invoices and PDFs. Saved on this device only.
          </Text>

          {saveError ? (
            <View
              className="rounded-2xl border border-danger bg-dangersoft px-4 py-4 dark:border-danger-dark dark:bg-dangersoft-dark"
              style={{ borderCurve: "continuous" }}
            >
              <Text accessibilityRole="alert" className="text-body text-danger dark:text-danger-dark">
                {saveError}
              </Text>
            </View>
          ) : null}

          <InvoiceHeaderPreview settings={draft} />

          <BusinessHeaderFields draft={draft} errors={errors} onChange={change} />

          <View className="gap-2">
            <Text className="text-body font-semibold text-ink dark:text-ink-dark">
              Default print size
            </Text>
            <PaperSizeDefaultsPicker
              value={draft.defaultPaperSize}
              onChange={sizeId => change("defaultPaperSize", sizeId)}
            />
          </View>

          <View className="gap-2 pt-2">
            <ActionButton label="Save header & defaults" onPress={handleSave} testID="save-print-settings" />
            <ActionButton label="Cancel" secondary onPress={onDismiss} />
          </View>
        </ScrollView>
      </View>
    </Modal>
  );
}
