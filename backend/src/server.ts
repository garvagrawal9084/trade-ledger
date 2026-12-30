import { once } from "node:events";
import { createApp } from "./app.ts";
import {
  connectDatabase,
  DatabaseConfigError,
  disconnectDatabase,
} from "./config/database.ts";

async function disconnectSafely() {
  try {
    await disconnectDatabase();
  } catch {
    console.error("[server] Failed to close the database connection.");
    process.exitCode = 1;
  }
}

async function startServer() {
  try {
    const host = process.argv.includes("--lan") ? "0.0.0.0" : process.env.HOST || "127.0.0.1";
    const port = Number(process.env.PORT ?? "3000");

    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      console.error("[server] PORT must be an integer between 1 and 65535.");
      process.exitCode = 1;
      return;
    }

    await connectDatabase();
    const server = createApp().listen(port, host);
    await once(server, "listening");
    console.log(`[server] API listening on http://${host}:${port}`);

    let stopping = false;
    const shutdown = async () => {
      if (stopping) return;
      stopping = true;
      try {
        await new Promise<void>((resolve, reject) => {
          server.close((error) => (error ? reject(error) : resolve()));
        });
      } catch {
        console.error("[server] Failed to close the HTTP server.");
        process.exitCode = 1;
      } finally {
        await disconnectSafely();
      }
    };

    process.once("SIGINT", () => void shutdown());
    process.once("SIGTERM", () => void shutdown());
    server.on("error", () => {
      console.error("[server] HTTP server error.");
      process.exitCode = 1;
      void shutdown();
    });
  } catch (error) {
    const detail =
      error instanceof DatabaseConfigError
        ? error.message
        : `Startup failed (${error instanceof Error ? error.name : "UnknownError"}).`;
    console.error(`[server] ${detail}`);
    process.exitCode = 1;
    await disconnectSafely();
  }
}

await startServer();
