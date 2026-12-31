import { DateTimePicker } from "@expo/ui/community/datetime-picker";
import { useState } from "react";
import { Platform, Text, View } from "react-native";
import { ActionButton } from "@/components/ui/action-button";
import { FormField } from "@/components/ui/form-field";
import { usePalette } from "@/theme/use-palette";
import { businessDateFromPicker, dateForPicker } from "./business-date";

type Props = { value: string; onChange: (date: string) => void; error?: string; label?: string; testID?: string };

export function BusinessDateField({ value, onChange, error, label = "Purchase date", testID = "purchase-date" }: Props) {
  const colors = usePalette();
  const [showPicker, setShowPicker] = useState(false);

  if (Platform.OS === "web") {
    return <FormField label={`${label} (YYYY-MM-DD)`} value={value} onChangeText={onChange}
      placeholder="YYYY-MM-DD" autoCapitalize="none" error={error} testID={testID} />;
  }

  const date = dateForPicker(value);
  return (
    <View className="gap-2">
      <Text className="text-body font-semibold text-ink dark:text-ink-dark">{label}</Text>
      {Platform.OS === "android" ? (
        <>
          <ActionButton label={value} secondary onPress={() => setShowPicker(true)} testID={testID}
            icon={{ ios: "calendar", android: "calendar_today", web: "calendar_today" }} />
          {showPicker ? <DateTimePicker mode="date" value={date} presentation="dialog" accentColor={colors.accent}
            themeVariant={colors.dark ? "dark" : "light"} onDismiss={() => setShowPicker(false)}
            onValueChange={(_event, selected) => { onChange(businessDateFromPicker(selected)); setShowPicker(false); }} /> : null}
        </>
      ) : (
        <DateTimePicker mode="date" display="compact" value={date} accentColor={colors.accent} testID={testID}
          themeVariant={colors.dark ? "dark" : "light"} onValueChange={(_event, selected) => onChange(businessDateFromPicker(selected))} />
      )}
      {error ? <Text accessibilityRole="alert" className="text-meta font-medium text-danger dark:text-danger-dark">{error}</Text> : null}
    </View>
  );
}
