# ESLint

ESLint checks JavaScript and TypeScript source code for common mistakes and violations of project rules. It complements the TypeScript compiler, which checks types.

## How the project uses it

`eslint.config.js` extends `eslint-config-expo/flat`, the Expo-compatible ruleset. The `lint` script in `package.json` runs the project's lint checks.

## Example

An unused import or variable can generate a warning. Removing the unused code keeps the component easier to read.

```tsx
import { Text } from "react-native";

export function PurchaseLabel() {
  return <Text>Daily purchase</Text>;
}
```

Run lint and typechecking before completing a feature. Review and address reported errors before moving on to runtime testing.

## Further reading

- [ESLint in Expo](https://docs.expo.dev/guides/using-eslint/)
