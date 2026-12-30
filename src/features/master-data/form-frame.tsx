import type { ReactNode } from "react";
import { ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ActionButton } from "@/components/ui/action-button";
import { StatePanel } from "@/components/ui/state-panel";

export function EditorLoadState({ singular, message, onRetry }: { singular: string; message?: string; onRetry?: () => void }) {
  return (
    <View className="flex-1 bg-canvas dark:bg-canvas-dark">
      {message ? <StatePanel kind="error" title={`Unable to load ${singular}`} message={message} actionLabel="Try again" onAction={onRetry} />
        : <StatePanel kind="loading" title={`Loading ${singular}…`} />}
    </View>
  );
}

type Props = {
  children: ReactNode;
  label: string;
  saving: boolean;
  disabled?: boolean;
  error: string | null;
  onSave: () => void;
  onCancel: () => void;
};

export function FormFrame({ children, label, saving, disabled, error, onSave, onCancel }: Props) {
  const insets = useSafeAreaInsets();

  return (
    <ScrollView
      className="flex-1 bg-canvas dark:bg-canvas-dark"
      contentContainerClassName="w-full max-w-2xl self-center gap-6 px-5 pt-5"
      contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 24) + 12 }}
      contentInsetAdjustmentBehavior="automatic"
      automaticallyAdjustKeyboardInsets
      keyboardShouldPersistTaps="handled"
    >
      {children}
      {error ? (
        <View className="rounded-xl bg-dangersoft p-4 dark:bg-dangersoft-dark" style={{ borderCurve: "continuous" }}>
          <Text accessibilityRole="alert" className="text-sm leading-5 text-danger dark:text-danger-dark">{error}</Text>
        </View>
      ) : null}
      <View className="gap-3 border-t border-line pt-5 dark:border-line-dark">
        <ActionButton label={saving ? "Saving…" : label} onPress={onSave} busy={saving} disabled={disabled} testID="save-record" />
        <ActionButton label="Cancel" onPress={onCancel} secondary disabled={saving} />
      </View>
    </ScrollView>
  );
}
