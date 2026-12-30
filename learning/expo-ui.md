# Expo UI controls

Expo UI supplies native controls for Android and iOS, with a web implementation of its universal components. A `Host` wraps each native control tree.

The master-data edit forms use Expo UI's `Switch` to select active or inactive status. The product form uses its `Picker` to explicitly select the discount mode. The surrounding layout and standard text inputs use React Native and NativeWind so lists, errors and numeric inputs have consistent styling and accessibility.

```tsx
<Host matchContents={{ vertical: true }} style={{ width: "100%" }}>
  <Switch label="Active" value={active} onValueChange={setActive} />
</Host>
```

The switch changes the local draft. The backend is updated only when the form is saved, and an existing active record requires confirmation before deactivation.

- [Expo UI documentation](https://docs.expo.dev/versions/v58.0.0/sdk/ui/)
