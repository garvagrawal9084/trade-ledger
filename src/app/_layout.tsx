import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from "expo-router";
import { useEffect } from "react";
import { usePalette } from "@/theme/use-palette";
import "../global.css";

export default function RootLayout() {
  const colors = usePalette();
  const baseTheme = colors.dark ? DarkTheme : DefaultTheme;

  useEffect(() => {
    if (process.env.EXPO_OS === "web" && typeof document !== "undefined") {
      document.documentElement.classList.toggle("dark", colors.dark);
    }
  }, [colors.dark]);

  return (
    <ThemeProvider value={{ ...baseTheme, colors: { ...baseTheme.colors, primary: colors.accent,
      background: colors.canvas, card: colors.panel, text: colors.ink, border: colors.line } }}>
      <Stack screenOptions={{
        headerTintColor: colors.ink,
        headerStyle: { backgroundColor: colors.canvas },
        headerTitleStyle: { fontWeight: "700" },
        headerShadowVisible: false,
        headerBackTitle: "Back",
      }}>
        <Stack.Screen name="index" options={{ title: "TradeLedger" }} />
        <Stack.Screen name="purchases/new" options={{ title: "New purchase invoice" }} />
        <Stack.Screen name="purchases/history" options={{ title: "Purchase history" }} />
        <Stack.Screen name="purchases/invoice/[id]" options={{ title: "Purchase invoice" }} />
        <Stack.Screen name="purchases/supplier-pricing/[id]" options={{ title: "Supplier products & pricing" }} />
        <Stack.Screen name="purchases/products/index" options={{ title: "Product catalog" }} />
        <Stack.Screen name="purchases/products/new" options={{ title: "Add product" }} />
        <Stack.Screen name="purchases/products/[id]" options={{ title: "Edit product" }} />
        <Stack.Screen name="purchases/suppliers/index" options={{ title: "Suppliers" }} />
        <Stack.Screen name="purchases/suppliers/new" options={{ title: "Add supplier" }} />
        <Stack.Screen name="purchases/suppliers/[id]" options={{ title: "Edit supplier" }} />
        <Stack.Screen name="sales/drivers/index" options={{ title: "Delivery drivers" }} />
        <Stack.Screen name="sales/drivers/new" options={{ title: "Add driver" }} />
        <Stack.Screen name="sales/drivers/[id]" options={{ title: "Edit driver" }} />
      </Stack>
    </ThemeProvider>
  );
}
