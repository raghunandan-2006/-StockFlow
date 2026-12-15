import { randomBytes } from "node:crypto";

// Synthetic runtime configuration. The URL never points to a real database.
export const productionFixture = {
  NODE_ENV: "production",
  APP_ORIGIN: "https://synthetic.example",
  DATABASE_URL: `postgresql://fixture:${randomBytes(16).toString("hex")}@127.0.0.1:1/synthetic?sslmode=verify-full`,
  LOG_LEVEL: "silent",
};
