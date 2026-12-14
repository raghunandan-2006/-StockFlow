import type { PrismaClient } from "@prisma/client";
import request from "supertest";
import { expect, it, vi } from "vitest";
import { createApp } from "../src/app.ts";
import { readConfig } from "../src/config.ts";
import { token } from "../src/identity/credentials.ts";

it("F15/F20 rejects an oversized aggregate CSV without sending a partial attachment", async () => {
  // A synthetic aggregate isolates the HTTP size boundary from PostgreSQL fixture size.
  const value = {
    meta: { currency: "INR" },
    data: {
      summary: [],
      trend: Array.from({ length: 366 }, () => ({ label: "Synthetic ".repeat(600) })),
      groups: [],
      more: false,
    },
  };
  const db = { $queryRaw: vi.fn(async () => [{ value }]) } as unknown as PrismaClient;
  const app = createApp(
    readConfig({ NODE_ENV: "test", LOG_LEVEL: "silent" }),
    undefined,
    undefined,
    db,
  );
  const response = await request(app)
    .get("/api/v1/analytics/sales.csv")
    .set("Cookie", "stockflow=" + token())
    .expect(413);
  expect(response.body.error).toBe("analytics_export_too_large");
  expect(response.headers["cache-control"]).toBe("no-store");
  expect(response.headers["content-disposition"]).toBeUndefined();
});
