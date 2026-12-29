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

## MongoDB Atlas database connection

The project uses MongoDB Atlas Free as its cloud database. The separate Node.js backend uses Mongoose to connect to Atlas. The Expo application will call the backend when the business APIs are implemented.

The backend reads its credentials from `backend/.env`. A safe template is available at `backend/.env.example`.

- `MONGODB_URI` contains the database connection string.
- `MONGODB_DB_NAME` selects the application database. The default development name in the template is `billing_dev`.

From the `backend/` directory, install the backend dependencies and verify the connection:

```sh
npm ci
npm run db:check
npm run typecheck
```

The connection check opens a Mongoose connection, sends a MongoDB `ping` command and closes the connection. It does not insert business records or create collections. A failed connection produces an error exit code and a sanitized log entry.

The actual environment file and the downloaded Atlas credentials file are excluded from Git. Credentials belong only in the backend environment. Production backend hosting, backups, schemas and business APIs are subsequent implementation steps.

### References

- [MongoDB Atlas free cluster limits](https://www.mongodb.com/docs/atlas/reference/free-shared-limitations/)
- [Mongoose connections](https://mongoosejs.com/docs/connections.html)
