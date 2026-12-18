// F01–F22. Restricted disposable entry only.
import assert from "node:assert/strict";
import { fixtureClient } from "../../backend/scripts/fixture-db.mjs";
import { simulate } from "./simulate.mjs";
const db = fixtureClient(true),
  url = new URL(process.env.DATABASE_URL),
  admin = new URL(process.env.TEST_DATABASE_URL);
assert.equal(process.env.NODE_ENV, "test");
assert.match(process.env.STOCKFLOW_FIXTURE_CONTAINER, /^stockflow-verify-[a-f0-9-]{36}$/);
for (const [address, user] of [
  [url, "fixture_api"],
  [new URL(process.env.DIRECT_URL), "fixture_schema_owner"],
]) {
  assert.ok(
    address.host === admin.host &&
      address.pathname === admin.pathname &&
      address.username === user &&
      !address.search &&
      !address.hash &&
      address.port !== "5433",
  );
}
const dated = process.argv.includes("--dated");
await simulate({ db, url, dated });
