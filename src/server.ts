import { createApp } from "./app.js";
import { createAuth } from "./config/auth.js";
import { closeDatabase, connectToDatabase } from "./config/db.js";
import { env } from "./config/env.js";
import { ensureManagerIndexes } from "./modules/managers/manager.service.js";
import { ensureCategoryIndexes } from "./modules/categories/category.service.js";
import { ensurePackageIndexes } from "./modules/packages/package.service.js";
import { ensureBookingIndexes } from "./modules/bookings/booking.service.js";

async function startServer(): Promise<void> {
  await connectToDatabase();
  await ensureManagerIndexes();
  await ensureCategoryIndexes();
  await ensurePackageIndexes();
  await ensureBookingIndexes();

  const auth = createAuth();
  const app = createApp(auth);

  const server = app.listen(env.PORT, () => {
    console.log(`CaterPro API listening on port ${env.PORT}`);
  });

  const shutdown = (signal: string) => {
    console.log(`${signal} received. Closing server...`);

    server.close(async (error) => {
      if (error) {
        console.error("Error while closing HTTP server:", error);
        process.exitCode = 1;
      }

      await closeDatabase();
    });
  };

  process.once("SIGINT", () => shutdown("SIGINT"));
  process.once("SIGTERM", () => shutdown("SIGTERM"));
}

startServer().catch((error: unknown) => {
  console.error("Failed to start CaterPro API:", error);
  process.exitCode = 1;
});
