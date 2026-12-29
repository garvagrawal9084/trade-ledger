# Backend environment variables

Environment variables provide configuration to the backend at runtime. Use them for database credentials and values that can differ between development and production.

## Configuration in Trade Ledger

`backend/.env.example` documents the required variables. The private local `backend/.env` file supplies the actual values and is ignored by Git.

```dotenv
MONGODB_URI=
MONGODB_DB_NAME=billing_dev
```

Node.js loads the private file using the `--env-file` option. The backend then accesses the values through `process.env`.

```ts
const databaseName = process.env.MONGODB_DB_NAME;
```

Keep database credentials in the backend. Expo's client-side environment variables are available in the mobile application bundle, so they are unsuitable for database passwords and connection strings.

- [Node.js environment-file option](https://nodejs.org/docs/latest-v24.x/api/cli.html#--env-filefile)
