import { readFileSync } from "node:fs";
// F01/F02/F07/F22. Only built local assets and the existing application, on one origin.
import express from "express";
import { resolve } from "node:path";
import { createApp } from "../../backend/src/app.ts";
import { readConfig } from "../../backend/src/config.ts";

export function marketSite({ app, runtime, origin, assets, upi = false }) {
  const host = new URL(origin).host;
  app.disable("x-powered-by");
  app.use((req, res, next) => {
    if (req.get("host") !== host) return res.sendStatus(400);
    res.set({
      "Content-Security-Policy":
        "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'self'",
      "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "no-store",
    });
    next();
  });
  const html = readFileSync(resolve(assets, "index.html"), "utf8");
  app.get(
    ["/", "/staff", "/index.html", /^\/(?:owner|manager|cashier)(?:\/login)?\/?$/],
    (_req, res) =>
      res
        .type("html")
        .send(
          upi
            ? html.replace("<head>", '<head><meta name="stockflow-method" content="upi">')
            : html,
        ),
  );
  app.use(express.static(assets, { index: false, redirect: false }));
  app.use(
    createApp(
      readConfig({
        NODE_ENV: process.env.NODE_ENV,
        APP_ORIGIN: origin,
        LOG_LEVEL: "silent",
        COPILOT_MODE: "off",
      }),
      undefined,
      runtime.probe,
      runtime.client,
      runtime.metrics,
      upi,
    ),
  );
}
