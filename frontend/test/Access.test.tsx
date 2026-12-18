import { afterEach, expect, it, vi } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { Access } from "../src/identity/Access";
// Synthetic UI responses. The independent HTTP suite exercises real PostgreSQL.
const person = {
  id: "employee",
  name: "Synthetic <staff>",
  login: "synthetic",
  role: "cashier",
  business: "Synthetic business",
  branches: [{ id: "north", name: "North" }],
};
const anonymous = { error: "unauthorized" };
const security = { csrf: "synthetic" };
function setup(...results: unknown[]) {
  const fetch = vi.fn(async (url: string) => {
    if (url.includes("analytics/") || url.includes("/retail/") || url.includes("/supply/"))
      return Response.json({ error: "busy" }, { status: 503 });
    const result = results.shift();
    return { ok: !!result && !(result as { error?: string }).error, json: async () => result };
  });
  vi.stubGlobal("fetch", fetch);
  render(<Access />);
  return fetch;
}
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
function input(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}
async function click(name: string) {
  const button = await screen.findByRole("button", { name });
  await waitFor(() => expect(button.hasAttribute("disabled")).toBe(false));
  fireEvent.click(button);
}
it("F01 login, safe identity rendering, limited workspace and logout", async () => {
  const fetch = setup(security, anonymous, security, person, {});
  await screen.findByLabelText("Staff login");
  input("Staff login", "synthetic");
  input("Password", "synthetic sample");
  await click("Sign in");
  expect(await screen.findByText(person.name)).toBeTruthy();
  expect(screen.queryByText("Add staff")).toBeNull();
  fireEvent.click(
    screen.getByText("My account", { selector: "summary span" }).closest("summary")!,
  );
  await click("Sign out");
  expect(await screen.findByText("You’ve signed out.")).toBeTruthy();
  expect(fetch).toHaveBeenCalledWith(
    "/api/v1/sessions",
    expect.objectContaining({
      method: "POST",
      headers: expect.objectContaining({ "X-CSRF-Token": "synthetic" }),
    }),
  );
});
it("F01 failure is generic and reset requires matching confirmation", async () => {
  setup(security, anonymous, { error: "invalid_credentials" }, {});
  await screen.findByLabelText("Staff login");
  input("Staff login", "synthetic");
  input("Password", "synthetic sample");
  await click("Sign in");
  expect((await screen.findByRole("alert")).textContent).toContain("Sign-in failed");
  await click("Use an invite or reset code");
  input("Invite or reset code", "synthetic");
  input("New password", "synthetic credential");
  input("Confirm new password", "synthetic different");
  await click("Save password");
  expect((await screen.findByRole("alert")).textContent).toContain("match");
  input("Confirm new password", "synthetic credential");
  await click("Save password");
  expect(await screen.findByText(/Password set/)).toBeTruthy();
});
it("F02/F03 owner sees empty search, can invite and dismiss the private code", async () => {
  const page = { employees: [], after: null };
  setup(security, { ...person, role: "owner" }, page, { code: "synthetic code" }, page);
  await click("Staff & Access");
  expect(await screen.findByText(/No matching employees/)).toBeTruthy();
  await click("Add staff");
  input("Staff login", "synthetic-worker");
  input("Display name", "Synthetic worker");
  expect((screen.getByLabelText("North") as HTMLInputElement).checked).toBe(true);
  await click("Create invitation");
  expect(await screen.findByText("synthetic code")).toBeTruthy();
  await click("Done");
  expect(screen.queryByText("synthetic code")).toBeNull();
});
it("F01 expiry removes protected employee data", async () => {
  setup(security, person, anonymous);
  fireEvent.click(
    (await screen.findByText("My account", { selector: "summary span" })).closest("summary")!,
  );
  await click("Change password");
  input("Current password", "synthetic old");
  input("New password", "synthetic replacement");
  input("Confirm new password", "synthetic replacement");
  await click("Save password");
  expect(await screen.findByText(/Your session ended/)).toBeTruthy();
  expect(screen.queryByText(person.name)).toBeNull();
});
const page = {
  employees: [
    {
      ...person,
      id: "target",
      login: "employee-2",
      active: true,
      pending: false,
      branches: ["north"],
    },
  ],
  after: null,
};
it("F03 owner edits role and active state and must keep a branch", async () => {
  const fetch = setup(security, { ...person, role: "owner" }, page, {}, page);
  await click("Staff & Access");
  await click("Edit employee-2");
  fireEvent.click(screen.getByLabelText("North"));
  await click("Save changes");
  expect((await screen.findByRole("alert")).textContent).toMatch(/Select at least one branch/);
  fireEvent.click(screen.getByLabelText("North"));
  fireEvent.click(screen.getByLabelText("Active account"));
  input("Role", "manager");
  await click("Save changes");
  expect(await screen.findByText("Employee updated.")).toBeTruthy();
  expect(fetch).toHaveBeenCalledWith(
    "/api/v1/employees/target",
    expect.objectContaining({
      method: "PATCH",
      body: JSON.stringify({
        name: person.name,
        role: "manager",
        branches: ["north"],
        active: false,
      }),
    }),
  );
});
it("F01/F03 owner must reauthenticate before seeing a reset code", async () => {
  setup(
    security,
    { ...person, role: "owner" },
    page,
    { error: "reauth_failed" },
    { code: "synthetic handoff" },
  );
  await click("Staff & Access");
  await click("Reset password for employee-2");
  input("Your current password", "synthetic wrong");
  await click("Issue reset code");
  expect((await screen.findByRole("alert")).textContent).toMatch(
    /Check your current password/,
  );
  expect(screen.queryByText("synthetic handoff")).toBeNull();
  input("Your current password", "synthetic replacement");
  await click("Issue reset code");
  expect(await screen.findByText("synthetic handoff")).toBeTruthy();
});
it("F01/F03 reissues an expired code through owner verification only", async () => {
  const pending = { employees: [{ ...page.employees[0], pending: true }], after: null };
  const fetch = setup(security, { ...person, role: "owner" }, pending, {
    code: "synthetic replacement code",
  });
  await click("Staff & Access");
  await click("Reissue code for employee-2");
  expect(screen.getByText(/disables their old password/)).toBeTruthy();
  expect((screen.getByLabelText("Your current password") as HTMLInputElement).required).toBe(
    true,
  );
  input("Your current password", "synthetic confirmation");
  await click("Issue reset code");
  expect(await screen.findByText("synthetic replacement code")).toBeTruthy();
  expect(fetch).toHaveBeenCalledWith(
    "/api/v1/employees/target/reset",
    expect.objectContaining({ method: "POST" }),
  );
});
