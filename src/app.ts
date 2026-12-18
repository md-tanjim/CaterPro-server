import cors from "cors";
import express from "express";
import { toNodeHandler } from "better-auth/node";
import type { Auth } from "./config/auth.js";
import { env } from "./config/env.js";
import { authenticate } from "./middleware/authenticate.js";
import { managerRouter } from "./modules/managers/manager.routes.js";
import { userRouter } from "./modules/users/user.routes.js";
import { adminRouter } from "./modules/admin/admin.routes.js";
import { adminCategoryRouter } from "./modules/categories/category.routes.js";
import { getPublicCategories } from "./modules/categories/category.controller.js";
import { packageRouter } from "./modules/packages/package.routes.js";
import { publicPackageRouter } from "./modules/packages/public-package.routes.js";
import { bookingRouter } from "./modules/bookings/booking.routes.js";

export function createApp(auth: Auth) {
  const app = express();

  app.use(
    cors({
      origin: env.FRONTEND_URL,
      credentials: true,
      exposedHeaders: ["set-auth-jwt"],
    }),
  );

  // BetterAuth must run before express.json() so its request body remains readable.
  app.all("/api/auth/*splat", toNodeHandler(auth));

  app.use(express.json({ limit: "1mb" }));

  app.use("/api/users", userRouter);
  app.use("/api/managers", managerRouter);
  app.use("/api/admin", adminRouter);
  app.get("/api/categories", getPublicCategories);
  app.use("/api/packages", publicPackageRouter);
  app.use("/api/admin/categories", adminCategoryRouter);
  app.use("/api/manager/packages", packageRouter);
  app.use("/api/bookings", bookingRouter);

  app.get("/api/health", (_req, res) => {
    res.status(200).json({
      success: true,
      service: "caterpro-server",
      timestamp: new Date().toISOString(),
    });
  });

  // Temporary integration checkpoint that is also useful as the current-user API.
  app.get("/api/me", authenticate, (req, res) => {
    res.status(200).json({
      success: true,
      user: req.authUser,
    });
  });

  return app;
}
