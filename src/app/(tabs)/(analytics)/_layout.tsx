import { Stack } from "expo-router/stack";
import { usePalette } from "@/theme/use-palette";

export default function AnalyticsTabLayout() {
  const colors = usePalette();
  return (
    <Stack
      screenOptions={{
        headerTintColor: colors.ink,
        headerStyle: { backgroundColor: colors.canvas },
        headerTitleStyle: { fontWeight: "700", fontSize: 17 },
        headerShadowVisible: false,
        contentStyle: { backgroundColor: colors.canvas },
      }}
    >
      <Stack.Screen name="analytics" options={{ title: "Analytics" }} />
    </Stack>
  );
}
