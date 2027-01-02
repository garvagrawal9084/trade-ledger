import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from "expo-router";
import { StatusBar } from "expo-status-bar";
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
      <StatusBar style={colors.dark ? "light" : "dark"} />
      <Stack screenOptions={{
        headerTintColor: colors.ink,
        headerStyle: { backgroundColor: colors.canvas },
        headerTitleStyle: { fontWeight: "700", fontSize: 17 },
        headerShadowVisible: false,
        headerBackTitle: "Back",
        contentStyle: { backgroundColor: colors.canvas },
      }}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="purchases/new" options={{ title: "New purchase invoice" }} />
        <Stack.Screen name="purchases/history" options={{ title: "Purchase history" }} />
        <Stack.Screen name="purchases/invoice/[id]" options={{ title: "Purchase invoice" }} />
        <Stack.Screen name="purchases/edit/[id]" options={{ title: "Edit purchase invoice" }} />
        <Stack.Screen name="purchases/print/[id]" options={{ title: "Print / PDF" }} />
        <Stack.Screen name="purchases/payments/index" options={{ title: "Payments & receipts" }} />
        <Stack.Screen name="purchases/payments/new" options={{ title: "Record payment" }} />
        <Stack.Screen name="purchases/payments/[id]" options={{ title: "Payment receipt" }} />
        <Stack.Screen name="purchases/payments/print/[id]" options={{ title: "Print / PDF" }} />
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
        <Stack.Screen name="sales/areas/index" options={{ title: "Selling areas" }} />
        <Stack.Screen name="sales/areas/new" options={{ title: "Add area" }} />
        <Stack.Screen name="sales/areas/[id]" options={{ title: "Edit area" }} />
        <Stack.Screen name="sales/area-pricing/[id]" options={{ title: "Area selling prices" }} />
        <Stack.Screen name="sales/dispatches/index" options={{ title: "Driver dispatches" }} />
        <Stack.Screen name="sales/dispatches/new" options={{ title: "New driver dispatch" }} />
        <Stack.Screen name="sales/dispatches/[id]" options={{ title: "Dispatch invoice" }} />
        <Stack.Screen name="sales/dispatches/print/[id]" options={{ title: "Print / PDF" }} />
        <Stack.Screen name="sales/dispatches/edit/[id]" options={{ title: "Edit invoice" }} />
        <Stack.Screen name="sales/damage-handovers/index" options={{ title: "Damaged returns & handovers" }} />
        <Stack.Screen name="sales/damage-handovers/new" options={{ title: "New damage handover" }} />
        <Stack.Screen name="sales/damage-handovers/[id]" options={{ title: "Damage handover" }} />
        <Stack.Screen name="reports/daily" options={{ title: "Daily summary" }} />
        <Stack.Screen name="reports/purchases" options={{ title: "Purchase report" }} />
        <Stack.Screen name="reports/sales" options={{ title: "Sales report" }} />
        <Stack.Screen name="reports/stock" options={{ title: "Stock inventory" }} />
        <Stack.Screen name="settings/business" options={{ title: "Business & invoice details" }} />
      </Stack>
    </ThemeProvider>
  );
}
