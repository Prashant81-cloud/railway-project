import { createApp } from "./app";
import { connectDatabase } from "./config/db";
import { env } from "./config/env";
import { storageService } from "./services/storageService";

async function startServer(): Promise<void> {
  await storageService.ensureReady();
  const dbConnected = await connectDatabase();
  const app = createApp();

  app.listen(env.port, () => {
    console.log(
      `[api] Server listening on http://localhost:${env.port} (env=${env.nodeEnv}, db=${dbConnected ? "connected" : "disconnected"})`
    );
  });
}

startServer().catch((error) => {
  console.error("[api] Fatal startup error:", error);
  process.exit(1);
});
