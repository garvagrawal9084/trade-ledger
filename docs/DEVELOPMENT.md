# Development

## Styling foundation

The mobile app uses NativeWind v4 with Tailwind CSS v3 for utility-based styling across Android, iOS and web. The stable NativeWind 4.2.7 release is used with Expo SDK 58 and the project's existing versions of Reanimated, Worklets and Safe Area Context.

Configuration lives in the project root:

- `tailwind.config.js` scans the `src/` directory and loads the NativeWind preset. Add shared design tokens to its theme as the application grows.
- `babel.config.js` enables the NativeWind JSX transform while retaining the Expo Babel preset.
- `metro.config.js` connects NativeWind to the Expo bundler and the shared `src/global.css` stylesheet.
- `nativewind-env.d.ts` references Expo's CSS declarations and NativeWind's `className` types so typechecking works before the development server generates its own declarations.

TypeScript excludes the archived `example/` starter directory, which has been retained for reference and is outside the active app.

The root Expo Router layout imports `src/global.css` once. The index screen uses NativeWind utilities for its existing centered layout and text, providing a simple visual check of the integration.

The styling layer introduces no business calculations or API contracts.

The project also has the standard Expo ESLint configuration, generated during the initial lint check. TypeScript and ESLint are used to validate changes before they are tested at runtime.

### References

- [NativeWind v4 installation](https://www.nativewind.dev/docs/getting-started/installation)
- [Expo Tailwind CSS guide](https://docs.expo.dev/guides/tailwind/)
