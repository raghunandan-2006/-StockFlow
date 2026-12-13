import { pino, type DestinationStream } from "pino";

export function createLogger(level: string, stream?: DestinationStream) {
  return pino(
    {
      level,
      base: null,
      redact: {
        paths: [
          "password",
          "token",
          "secret",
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
