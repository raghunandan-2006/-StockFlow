import { readFile } from "node:fs/promises";
import { fixtureClient } from "./fixture-db.mjs";

const client = fixtureClient();
try {
  await client.connect();
  await client.query(
    await readFile(new URL("../prisma/synthetic.sql", import.meta.url), "utf8"),
  );
  console.log("Synthetic fixture v1 is available.");
} catch {
  console.error(
    "Synthetic seed failed. Verify database opt-in, migration state and fixture ownership.",
  );
  process.exitCode = 1;
} finally {
  await client.end();
}
