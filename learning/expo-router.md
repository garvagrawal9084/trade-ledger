# Expo Router

Expo Router uses files in the `src/app/` directory to define navigation paths. A layout file configures the navigator, and a dynamic route such as `[id].tsx` receives an identifier in its path parameters.

## TradeLedger navigation

The home screen links to the implemented master-data areas. Product and supplier routes are under purchases, and driver routes are under sales. Each area has an index route for the list, a `new` route for creation, and a dynamic `[id]` route for editing a selected record.

`src/app/_layout.tsx` defines the native stack and screen titles. Feature components and API modules remain outside the route directory.

For example, a product can be opened by its stable identifier:

```tsx
router.push({
  pathname: "/purchases/products/[id]",
  params: { id: product.id },
});
```

List screens reload on focus, allowing saved edits to appear when returning from a form. The form hook uses `usePreventRemove` to confirm before discarding an unsaved draft.

- [Expo Router stack navigation](https://docs.expo.dev/router/advanced/stack/)
- [Handling screen focus](https://docs.expo.dev/router/reference/focus-handling/)
