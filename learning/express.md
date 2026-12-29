# Express

Express is a Node.js framework for building HTTP APIs. It lets the backend register routes, parse JSON, use middleware and return structured responses.

## How TradeLedger uses Express

The backend app is assembled in `backend/src/app.ts`. Its management routes are in `backend/src/routes/`, input validation is in `backend/src/validators/`, and MongoDB queries run in `backend/src/services/`. The server entry point connects to MongoDB and then starts Express.

Each resource shares the same four operations. For example, this request fetches active products and filters the results by name:

```sh
curl 'http://127.0.0.1:3000/products?status=active&search=example&page=1&limit=20'
```

Express 5 passes errors from rejected asynchronous route handlers to the central error middleware. This keeps database failures and invalid inputs consistent throughout the API.

## Local server

From `backend/` run `npm start` and use `GET /health` to check the database connection. The app starts on the loopback interface by default.

- [Express routing guide](https://expressjs.com/en/guide/routing.html)
- [Express 5 error handling](https://expressjs.com/en/5x/guide/error-handling/)
