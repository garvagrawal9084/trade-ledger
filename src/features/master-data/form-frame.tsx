import type { ReactNode } from "react";
import { ScrollView, Text, View } from "react-native";
import { ActionButton } from "@/components/ui/action-button";
import { BottomActionBar } from "@/components/ui/bottom-action-bar";
import { StatePanel } from "@/components/ui/state-panel";

export function EditorLoadState({ singular, message, onRetry }: { singular: string; message?: string; onRetry?: () => void }) {
  return (
    <View className="flex-1 bg-canvas dark:bg-canvas-dark">
      {message ? (
        <StatePanel kind="error" title={`Unable to load ${singular}`} message={message} actionLabel="Try again" onAction={onRetry} />
      ) : (
        <StatePanel kind="loading" title={`Loading ${singular}…`} />
      )}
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
  return (
    <View className="flex-1 bg-canvas dark:bg-canvas-dark">
      <ScrollView
        className="flex-1"
        contentContainerClassName="w-full max-w-2xl self-center gap-6 px-4 pb-6 pt-4 sm:px-6"
        contentInsetAdjustmentBehavior="automatic"
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
      >
        {children}
        {error ? (
          <View
            className="rounded-2xl border border-danger bg-dangersoft p-4 dark:border-danger-dark dark:bg-dangersoft-dark"
            style={{ borderCurve: "continuous" }}
          >
            <Text accessibilityRole="alert" className="text-body text-danger dark:text-danger-dark">
              {error}
            </Text>
          </View>
        ) : null}
      </ScrollView>

      <BottomActionBar>
        <ActionButton
          label={saving ? "Saving…" : label}
          onPress={onSave}
          busy={saving}
          disabled={disabled}
          testID="save-record"
        />
        <ActionButton label="Cancel" onPress={onCancel} secondary compact disabled={saving} />
      </BottomActionBar>
    </View>
  );
}
