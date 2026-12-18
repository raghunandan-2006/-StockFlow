// F01–F03. Fixed loopback client, protected stdin, no account updates or resets.

import { strong } from "../../backend/src/identity/credentials.ts";
import { branch, login, requireLocal } from "./database.mjs";
import { client } from "./loopback.mjs";

const connect = () => client("http://127.0.0.1:3000/api/v1/");
const owner = connect();
const roles = ["manager", "cashier"];
let step = "password validation";
try {
  process.stdin.setEncoding("utf8");
  let input = "";
  for await (const part of process.stdin) input += part;
  const keys = JSON.parse(input);
  requireLocal(
    roles.every((role) => strong(keys[role], "demo." + role)) &&
      new Set([keys.owner, keys.manager, keys.cashier]).size === 3,
    "Use three distinct strong passphrases.",
  );
  step = "owner authentication";
  await owner("csrf");
  await owner("sessions", { login, password: keys.owner });
  try {
    const me = await owner("sessions/current");
    requireLocal(
      me.login === login &&
        me.business === "Synthetic Market" &&
        me.role === "owner" &&
        me.branches.length === 1 &&
        me.branches[0].id === branch,
      "Unexpected account or branch.",
    );
    step = "directory check";
    const existing = await owner("employees?q=demo.");
    requireLocal(!existing.after, "Review additional staff pages first.");
    for (const role of roles) {
      const username = "demo." + role;
      if (existing.employees.some((e) => e.login === username)) {
        console.log(username + " retained unchanged.");
        continue;
      }
      step = username + " invitation";
      const user = connect();
      await user("csrf");
      const { code } = await owner("employees", {
        login: username,
        name: role === "manager" ? "Synthetic Manager" : "Synthetic Cashier",
        role,
        branches: [branch],
      });
      step = username + " activation";
      const password = keys[role];
      await user("password-resets", { code, password });
      await user("sessions", { login: username, password });
      try {
        const staff = await user("sessions/current");
        requireLocal(
          staff.role === role &&
            staff.branches.length === 1 &&
            staff.branches[0].id === branch,
          "Unexpected access.",
        );
        console.log(username + " activated and sign-in verified.");
      } finally {
        await user("sessions/current", {}, "DELETE");
      }
    }
  } finally {
    await owner("sessions/current", {}, "DELETE");
  }
} catch {
  console.error(
    "Stopped during " +
      step +
      ". Inspect Staff & Access before retrying. No existing passwords were changed.",
  );
  process.exitCode = 1;
}
