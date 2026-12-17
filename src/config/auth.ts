import { betterAuth } from "better-auth";
import { mongodbAdapter } from "@better-auth/mongo-adapter";
import { jwt } from "better-auth/plugins";
import { env } from "./env.js";
import { getDatabase, getMongoClient } from "./db.js";

export function createAuth() {
  const database = getDatabase();
  const client = getMongoClient();

  return betterAuth({
    appName: "CaterPro",
    baseURL: env.BETTER_AUTH_URL,
    secret: env.BETTER_AUTH_SECRET,
    trustedOrigins: [env.FRONTEND_URL],
    database: mongodbAdapter(database, { client }),
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: false,
    },
    user: {
      additionalFields: {
        // Role is controlled by trusted backend workflows only.
        // Public signup always receives the CUSTOMER default.
        role: {
          type: ["CUSTOMER", "CATERING_MANAGER", "ADMIN"],
          required: false,
          defaultValue: "CUSTOMER",
          input: false,
        },
      },
    },
    plugins: [jwt()],
  });
}

export type Auth = ReturnType<typeof createAuth>;
