# Tailwind CSS

Tailwind CSS is a utility-first styling system. Individual classes describe layout, spacing, typography and other visual properties, and can be combined in a component.

## Configuration in Billing

This project uses Tailwind CSS 3 with NativeWind 4. `tailwind.config.js` scans source files under `src/` and includes the NativeWind preset. `src/global.css` loads the base, component and utility layers.

## Common utilities

| Class | Purpose |
| --- | --- |
| `flex-1` | Fill available space in a flex layout |
| `items-center` | Center children on the cross axis |
| `justify-center` | Center children on the main axis |
| `p-4` | Apply padding using the spacing scale |
| `gap-2` | Add space between children |
| `text-lg` | Apply a larger text size |
| `font-medium` | Apply medium font weight |

```tsx
<View className="flex-1 items-center justify-center">
  <Text className="text-lg font-medium">Daily purchases</Text>
</View>
```

Write complete class names in source code so Tailwind can find them at build time. For conditional styling, select complete classes.

```tsx
<Text className={hasError ? "text-red-600" : "text-green-600"}>
  {message}
</Text>
```

Define shared application colors and other visual tokens in the Tailwind theme as they are established. Use the same utilities throughout the app.

## Further reading

- [Tailwind CSS v3 documentation](https://v3.tailwindcss.com/docs/)
- [NativeWind documentation](https://www.nativewind.dev/docs/overview)
