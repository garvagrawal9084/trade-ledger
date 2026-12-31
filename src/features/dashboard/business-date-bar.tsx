import { DateTimePicker } from "@expo/ui/community/datetime-picker";
import { SymbolView } from "expo-symbols";
import { useState, useSyncExternalStore } from "react";
import { Platform, Pressable, Text, TextInput, View } from "react-native";
import { ActionButton } from "@/components/ui/action-button";
import { GlassSurface } from "@/components/ui/glass-surface";
import { StatusBadge } from "@/components/ui/status-badge";
import {
  businessDateFromPicker,
  currentBusinessDate,
  dateForPicker,
  formatBusinessDate,
  isBusinessDate,
} from "@/features/purchases/business-date";
import { useLedgerStore } from "@/stores/ledger-store";
import { tabularNums } from "@/theme/tokens";
import { usePalette } from "@/theme/use-palette";

const subscribe = () => () => {};
const clientSnapshot = () => true;
const serverSnapshot = () => false;

export function BusinessDateBar() {
  const colors = usePalette();
  const hydrated = useSyncExternalStore(subscribe, clientSnapshot, serverSnapshot);
  const selectedDate = useLedgerStore((state) => state.selectedBusinessDate);
  const setBusinessDate = useLedgerStore((state) => state.setBusinessDate);
  const stepBusinessDate = useLedgerStore((state) => state.stepBusinessDate);
  const resetToToday = useLedgerStore((state) => state.resetToToday);

  const [showPicker, setShowPicker] = useState(false);
  const [webDraft, setWebDraft] = useState(selectedDate);
  const [webError, setWebError] = useState<string | null>(null);

  const today = hydrated ? currentBusinessDate() : null;
  const isToday = today !== null && selectedDate === today;
  const isFuture = today !== null && selectedDate > today;
  const canStepNext = today === null || selectedDate < today;

  function openPicker() {
    setWebDraft(selectedDate);
    setWebError(null);
    setShowPicker((open) => !open);
  }

  function applyWebDate() {
    const trimmed = webDraft.trim();
    if (!isBusinessDate(trimmed)) {
      setWebError("Enter a valid date as YYYY-MM-DD.");
      return;
    }
    setBusinessDate(trimmed);
    setWebError(null);
    setShowPicker(false);
  }

  return (
    <GlassSurface
      borderRadius={24}
      className="gap-2 border p-2"
      style={{ boxShadow: colors.shadows.card }}
    >
      <View className="flex-row items-center justify-between gap-2">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Previous business day"
          onPress={() => {
            setShowPicker(false);
            stepBusinessDate(-1);
          }}
          testID="date-prev-day"
          className="h-11 w-11 items-center justify-center rounded-2xl bg-surface active:opacity-70 dark:bg-surface-dark"
          style={{ borderCurve: "continuous" }}
        >
          <SymbolView
            name={{ ios: "chevron.left", android: "chevron_left", web: "chevron_left" }}
            size={18}
            tintColor={colors.ink}
          />
        </Pressable>

        {Platform.OS === "ios" ? (
          <View className="min-w-0 flex-1 items-center justify-center gap-1">
            <DateTimePicker
              mode="date"
              display="compact"
              value={dateForPicker(selectedDate)}
              accentColor={colors.accent}
              themeVariant={colors.dark ? "dark" : "light"}
              testID="dashboard-date-picker"
              onValueChange={(_event, selected) => {
                setBusinessDate(businessDateFromPicker(selected));
              }}
            />
          </View>
        ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Selected business date ${formatBusinessDate(selectedDate)}. Tap to change.`}
            onPress={openPicker}
            testID="dashboard-date-picker"
            className="min-h-11 min-w-0 flex-1 flex-row items-center justify-center gap-2 rounded-2xl px-2 active:bg-surface dark:active:bg-surface-dark"
            style={{ borderCurve: "continuous" }}
          >
            <SymbolView
              name={{ ios: "calendar", android: "calendar_today", web: "calendar_today" }}
              size={16}
              tintColor={colors.accent}
            />
            <Text
              className="text-body font-bold text-ink dark:text-ink-dark"
              numberOfLines={1}
              style={tabularNums}
            >
              {hydrated ? formatBusinessDate(selectedDate) : "Business date"}
            </Text>
          </Pressable>
        )}

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Next business day"
          accessibilityState={{ disabled: !canStepNext }}
          disabled={!canStepNext}
          onPress={() => {
            setShowPicker(false);
            stepBusinessDate(1);
          }}
          testID="date-next-day"
          className={`h-11 w-11 items-center justify-center rounded-2xl bg-surface dark:bg-surface-dark ${
            canStepNext ? "active:opacity-70" : "opacity-35"
          }`}
          style={{ borderCurve: "continuous" }}
        >
          <SymbolView
            name={{ ios: "chevron.right", android: "chevron_right", web: "chevron_right" }}
            size={18}
            tintColor={colors.ink}
          />
        </Pressable>
      </View>

      {today !== null && !isToday ? (
        <View className="flex-row items-center justify-between gap-2 border-t border-line px-2 pt-2 dark:border-line-dark">
          <StatusBadge
            label={isFuture ? "Future date" : "Historical day"}
            tone={isFuture ? "cobalt" : "warning"}
            dot
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Jump to today"
            onPress={() => {
              setShowPicker(false);
              resetToToday();
            }}
            testID="date-jump-today"
            className="min-h-11 justify-center rounded-xl bg-accenttint px-4 active:opacity-80 dark:bg-accenttint-dark"
            style={{ borderCurve: "continuous" }}
          >
            <Text className="text-meta font-bold text-accent dark:text-accent-dark">
              Jump to today
            </Text>
          </Pressable>
        </View>
      ) : null}

      {Platform.OS === "android" && showPicker ? (
        <DateTimePicker
          mode="date"
          presentation="dialog"
          value={dateForPicker(selectedDate)}
          accentColor={colors.accent}
          themeVariant={colors.dark ? "dark" : "light"}
          onDismiss={() => setShowPicker(false)}
          onValueChange={(_event, selected) => {
            setBusinessDate(businessDateFromPicker(selected));
            setShowPicker(false);
          }}
        />
      ) : null}

      {Platform.OS === "web" && showPicker ? (
        <View className="gap-2 border-t border-line px-2 pb-2 pt-2 dark:border-line-dark">
          <Text className="text-meta font-semibold text-muted dark:text-muted-dark">
            Enter business date (YYYY-MM-DD)
          </Text>
          <View className="flex-row items-center gap-2">
            <TextInput
              value={webDraft}
              onChangeText={(text) => {
                setWebDraft(text);
                setWebError(null);
              }}
              onSubmitEditing={applyWebDate}
              placeholder="YYYY-MM-DD"
              placeholderTextColor={colors.muted}
              autoCapitalize="none"
              autoCorrect={false}
              testID="dashboard-date-input"
              className="min-h-11 flex-1 rounded-xl border border-line bg-panel px-4 text-body text-ink dark:border-line-dark dark:bg-panel-dark dark:text-ink-dark"
              style={tabularNums}
            />
            <ActionButton label="Go" compact onPress={applyWebDate} testID="dashboard-date-apply" />
          </View>
          {webError ? (
            <Text accessibilityRole="alert" className="text-meta font-medium text-danger dark:text-danger-dark">
              {webError}
            </Text>
          ) : null}
        </View>
      ) : null}
    </GlassSurface>
  );
}
