import { Tabs } from "expo-router/tabs";
import { SymbolView } from "expo-symbols";
import { usePalette } from "@/theme/use-palette";

export default function WebTabLayout() {
  const colors = usePalette();

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.muted,
        tabBarStyle: {
          backgroundColor: colors.panel,
          borderTopColor: colors.line,
          borderTopWidth: 1,
          height: 64,
          paddingTop: 6,
          paddingBottom: 8,
        },
        tabBarLabelStyle: {
          fontSize: 12,
          fontWeight: "600",
        },
      }}
    >
      <Tabs.Screen
        name="(home)"
        options={{
          title: "Home",
          tabBarButtonTestID: "tab-home",
          tabBarIcon: ({ color, size }) => (
            <SymbolView
              name={{ ios: "house.fill", android: "home", web: "home" }}
              size={size}
              tintColor={color}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="(purchases)"
        options={{
          title: "Purchases",
          tabBarButtonTestID: "tab-purchases",
          tabBarIcon: ({ color, size }) => (
            <SymbolView
              name={{ ios: "doc.text.fill", android: "receipt_long", web: "receipt_long" }}
              size={size}
              tintColor={color}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="(sales)"
        options={{
          title: "Sales",
          tabBarButtonTestID: "tab-sales",
          tabBarIcon: ({ color, size }) => (
            <SymbolView
              name={{ ios: "truck.box.fill", android: "local_shipping", web: "local_shipping" }}
              size={size}
              tintColor={color}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="(analytics)"
        options={{
          title: "Analytics",
          tabBarButtonTestID: "tab-analytics",
          tabBarIcon: ({ color, size }) => (
            <SymbolView
              name={{ ios: "chart.bar.fill", android: "bar_chart", web: "bar_chart" }}
              size={size}
              tintColor={color}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="(settings)"
        options={{
          title: "Settings",
          tabBarButtonTestID: "tab-settings",
          tabBarIcon: ({ color, size }) => (
            <SymbolView
              name={{ ios: "gearshape.fill", android: "settings", web: "settings" }}
              size={size}
              tintColor={color}
            />
          ),
        }}
      />
    </Tabs>
  );
}
