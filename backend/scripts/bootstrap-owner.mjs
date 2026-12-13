// F01/F03 operator process. The password comes from a protected pipe only.
import { randomUUID } from "node:crypto";
import pg from "pg";
import { databaseUrl } from "../src/database.ts";
import {
  hashPassword,
  strong,
  uuid,
  validLogin,
  validName,
} from "../src/identity/credentials.ts";
const [business, branch, login, name, ...extra] = process.argv.slice(2);
let client;
try {
  const url = databaseUrl(process.env.DIRECT_URL, process.env.NODE_ENV === "production");
  if (
    !url ||
    process.stdin.isTTY ||
    extra.length ||
    !uuid(business) ||
    !uuid(branch) ||
    !login ||
    !validLogin(login) ||
    !name ||
    !validName(name.trim())
  )
    throw Error();
  let input = "";
  process.stdin.setEncoding("utf8");
  for await (const part of process.stdin) {
    input += part;
    if (input.length > 258) throw Error();
  }
  const password = input.replace(/\r?\n$/, "");
  if (/[\r\n]/.test(password) || !strong(password, login)) throw Error();
  const credential = await hashPassword(password);
  client = new pg.Client({ connectionString: url, connectionTimeoutMillis: 4000 });
  await client.connect();
  await client.query("SELECT identity_private.bootstrap($1,$2,$3,$4,$5,$6)", [
    business,
    branch,
    login,
    name.trim(),
    credential,
    randomUUID(),
  ]);
  console.log("Initial owner provisioned.");
} catch {
  console.error(
    "Provisioning failed. Check the protected input, owner connection, empty business and branch.",
  );
  process.exitCode = 1;
} finally {
  await client?.end();
}
