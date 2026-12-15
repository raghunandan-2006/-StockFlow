import { pino, type DestinationStream } from "pino";

export function createLogger(level: string, stream?: DestinationStream) {
  return pino(
    {
      level,
      base: null,
      redact: {
        paths: [
          "password",
          "currentPassword",
          "*.currentPassword",
          "code",
          "*.code",
          "csrf",
          "*.csrf",
          "password_digest",
          "*.password_digest",
          "token",
          "secret",
          "DATABASE_URL",
          "DIRECT_URL",
          "ML_DATABASE_URL",
          "*.DATABASE_URL",
          "*.DIRECT_URL",
          "*.ML_DATABASE_URL",
          "authorization",
          "cookie",
          "*.password",
          "*.token",
          "*.secret",
          "*.authorization",
          "*.cookie",
          "headers",
          "req.headers",
          "req.body",
          "res.headers",
        ],
        remove: true,
      },
    },
    stream,
  );
}
