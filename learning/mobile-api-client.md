# Mobile API client

The Expo application communicates with the Express backend using HTTP requests. The backend controls its MongoDB connection and data validation.

## How TradeLedger uses it

`src/services/api.ts` is the shared HTTP client. It resolves the public backend URL, sends and parses JSON, enforces a request timeout, passes abort signals to the network request, and converts backend failures into error messages that screens can display.

The configured `EXPO_PUBLIC_API_URL` in the project's root `.env.local` points the client to its hosted HTTPS backend. Expo reads the variable during bundling, and the API client uses it in both development and release mode. When the variable is empty in development, the client uses Metro's host with backend port `3000`. Released builds require an explicit HTTPS URL. Cloud builds need the same variable in their build environment.

Each feature has a typed API module. For example:

```ts
const result = await productsApi.list({
  search: "milk",
  status: "active",
  page: 1,
  limit: 20,
});
```

The client validates the response shape before exposing records to the screens. The list hook cancels a pending request when the search, page or screen focus changes. This prevents older responses from replacing the latest results.

Screens preserve form values after errors, prevent overlapping save requests and reload records when returning to the list.

- [Expo environment variables](https://docs.expo.dev/guides/environment-variables/)
