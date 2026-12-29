# NativeWind

NativeWind connects Tailwind CSS utilities to React Native components. It lets you apply styles with the `className` prop on components such as `View` and `Text`.

## Why use it in Billing?

The app will have many forms, lists, and reports. Using shared spacing, typography and color utilities makes their styling more consistent and easier to maintain.

## How the project uses it

- NativeWind 4.2.7 is the installed stable release and uses Tailwind CSS 3.
- The Expo Babel preset and NativeWind transform process JSX.
- The NativeWind Metro wrapper compiles the project's utility stylesheet for the target platform.
- The root layout loads the stylesheet for all screens.
- The NativeWind type declaration enables `className` in TypeScript.

The existing Reanimated and Safe Area Context packages satisfy NativeWind's native dependencies.

## Example

```tsx
import { Text, View } from "react-native";

export function EmptyState() {
  return (
    <View className="items-center justify-center gap-2 p-4">
      <Text className="text-lg font-medium">No purchases yet</Text>
      <Text className="text-sm">Add a purchase to get started.</Text>
    </View>
  );
}
```

React Native implements a subset of CSS features. Check the NativeWind compatibility documentation before using a web-specific utility or styling a third-party component. Use native styles where a required property is unsupported.

After editing Babel or Metro configuration, restart the development server. When troubleshooting stale styles, start with a cleared cache.

## Further reading

- [NativeWind installation](https://www.nativewind.dev/docs/getting-started/installation)
- [NativeWind documentation](https://www.nativewind.dev/docs/overview)
