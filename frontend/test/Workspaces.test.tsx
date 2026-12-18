// F01–F03/F07/F22. Synthetic transport only. Database negatives live in identity.test.mjs.
import { afterEach, expect, it, vi } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { WorkspaceBoundary } from "../src/identity/WorkspaceBoundary";
import { App } from "../src/App";
import { allowed } from "../src/identity/Shell";
import { translate } from "../src/language";
const user = {
  name: "Synthetic",
  id: "test",
  login: "sample",
  business: "Market",
  branches: [{ id: "a", name: "Central" }],
};
afterEach(() => {
  cleanup();
  history.replaceState(null, "", "/");
  vi.unstubAllGlobals();
  document.documentElement.lang = "en";
});
function fixture(path: string, role: string) {
  let actor = role;
  const fetch = vi.fn(async (url: string) => {
    if (url.endsWith("/csrf") || url.endsWith("/sessions"))
      return Response.json({ csrf: "synthetic" });
    if (url.endsWith("/sessions/current"))
      return actor
        ? Response.json({ ...user, role: actor })
        : Response.json({ error: "unauthorized" }, { status: 401 });
    if (url.includes("/employees"))
      return Response.json({
        employees: [
          ["local", "cashier", ["a"]],
          ["peer", "manager", ["a"]],
          ["outside", "cashier", ["a", "b"]],
        ].map(([id, role, branches]) => ({
          id,
          name: id,
          login: id,
          role,
          branches,
          active: true,
          pending: false,
        })),
        after: null,
      });
    if (url.includes("/analytics/")) return Response.json({ error: "busy" }, { status: 503 });
    return Response.json({ items: [], after: null });
  });
  vi.stubGlobal("fetch", fetch);
  history.replaceState(null, "", path);
  render(<App />);
  return {
    fetch,
    change: (next: string) => {
      actor = next;
    },
  };
}
it.each(["owner", "manager", "cashier"])(
  "F01/F22 %s portal offers a private login without sending role data",
  async (role) => {
    const { fetch } = fixture("/" + role + "/login", "");
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
    expect(screen.getByLabelText("Staff login")).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>("Password").type).toBe("password");
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([
      "/api/v1/csrf",
      "/api/v1/sessions/current",
    ]);
  },
);
it("F02/F07 a cashier signing in on the owner portal receives only counter controls", async () => {
  const { change, fetch } = fixture("/owner/login", "");
  const submit = await screen.findByRole("button", { name: "Sign in" });
  await waitFor(() => expect(submit.hasAttribute("disabled")).toBe(false));
  change("cashier");
  fireEvent.submit(screen.getByLabelText("Staff login").closest("form")!);
  await screen.findByRole("heading", { name: "New bill" });
  expect(location.pathname).toBe("/cashier");
  expect(screen.getByText(/assigned workspace/)).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Staff & Access" })).toBeNull();
  expect(fetch.mock.calls.some(([url]) => url.includes("analytics"))).toBe(false);
  const args = vi
    .mocked(globalThis.fetch)
    .mock.calls.find(([url]) => String(url).endsWith("/sessions"));
  expect(Object.keys(JSON.parse(String(args?.[1]?.body))).sort()).toEqual([
    "login",
    "password",
  ]);
});
it("F02/F03 manager directory suppresses mixed scope and role controls and never fetches reports", async () => {
  const { fetch } = fixture("/owner", "manager");
  await screen.findByRole("heading", { name: "Store overview" });
  expect(location.pathname).toBe("/manager");
  fireEvent.click(screen.getByRole("button", { name: "Staff & Access" }));
  await screen.findByRole("button", { name: "Edit local" });
  for (const login of ["peer", "outside"])
    expect(screen.queryByRole("button", { name: "Edit " + login })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Add cashier" }));
  expect(screen.queryByLabelText("Role")).toBeNull();
  expect(screen.getByLabelText("Central")).toBeTruthy();
  expect(fetch.mock.calls.some(([url]) => url.includes("analytics"))).toBe(false);
});
it("F01/F02 revalidates visible staff access when the session changes", async () => {
  const { change } = fixture("/manager", "manager");
  await screen.findByRole("heading", { name: "Store overview" });
  change("cashier");
  fireEvent(window, new Event("focus"));
  await screen.findByText(/session ended/);
  expect(screen.queryByRole("navigation")).toBeNull();
});
it("F02 unknown, cashier and manager routes never confer owner navigation", () => {
  for (const page of ["analytics", "audit"] as const) {
    expect(allowed("owner", page)).toBe(true);
    for (const name of ["constructor", "manager", "cashier", "owner,manager"])
      expect(allowed(name, page)).toBe(false);
  }
  for (const key of ["supply", "stock", "overview", "directory", "purchases"] as const)
    expect(allowed("cashier", key)).toBe(false);
});
it("F22 localizes each workspace, access and receipt controls", () => {
  for (const text of [
    "Business overview",
    "Store overview",
    "Staff & Access",
    "Add cashier",
    "Print receipt",
    "Choose your workspace",
    "Staff login",
  ])
    for (const lang of ["te", "hi"]) expect(translate(lang, text)).not.toBe(text);
});

it("F01/F22 a pending session check never mounts a login form", async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ csrf: "synthetic" }))
    .mockReturnValueOnce(new Promise(() => {}));
  vi.stubGlobal("fetch", fetch);
  history.replaceState(null, "", "/owner/login");
  render(<App />);
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
  expect(screen.getByRole("status").textContent).toMatch(/Checking your session/);
  expect(screen.queryByLabelText("Staff login")).toBeNull();
});
it("F01/F22 unavailable session verification retries only reads", async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ csrf: "synthetic" }))
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(Response.json({ csrf: "synthetic" }))
    .mockResolvedValueOnce(new Response(null, { status: 401 }));
  vi.stubGlobal("fetch", fetch);
  history.replaceState(null, "", "/owner");
  render(<App />);
  await screen.findByRole("alert");
  expect(screen.queryByLabelText("Staff login")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  await screen.findByLabelText("Staff login");
  expect(fetch.mock.calls.map(([, options]) => options.method)).toEqual([
    "GET",
    "GET",
    "GET",
    "GET",
  ]);
});
it.each([
  { role: ["owner"] },
  { role: "owner", branches: [null] },
  { role: "cashier", name: null },
])("F02 incomplete session context fails closed %j", async (partial) => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ csrf: "synthetic" }))
    .mockResolvedValueOnce(Response.json({ ...user, ...partial }));
  vi.stubGlobal("fetch", fetch);
  history.replaceState(null, "", "/manager");
  render(<App />);
  await screen.findByRole("alert");
  expect(screen.queryByRole("navigation")).toBeNull();
  expect(location.pathname).toBe("/manager");
  expect(fetch).toHaveBeenCalledTimes(2);
});
it("F15 malformed dashboard data offers a local retry and leaves navigation usable", async () => {
  let complete = false;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      if (url.endsWith("/csrf")) return Response.json({ csrf: "synthetic" });
      if (url.endsWith("/sessions/current")) return Response.json({ ...user, role: "owner" });
      if (url.includes("analytics/dashboard"))
        return Response.json({
          data: {
            sales: { summary: [] },
            inventory: { summary: {} },
            procurement: { summary: {} },
          },
          meta: {
            currency: "INR",
            from: "2026-12-16",
            to: "2026-12-16",
            timezone: "Asia/Kolkata",
          },
        });
      if (url.includes("analytics/sales"))
        return Response.json(complete ? { data: { trend: [], groups: [] } } : { data: null });
      return Response.json({ items: [], after: null });
    }),
  );
  history.replaceState(null, "", "/owner");
  render(<App />);
  expect((await screen.findByRole("alert", {}, { timeout: 5000 })).textContent).toContain(
    "incomplete",
  );
  expect(screen.getByRole("button", { name: "Reports" })).toBeTruthy();
  complete = true;
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  await screen.findAllByText("No matching records.");
});
it("F22 rendering exceptions have a focused recovery action", () => {
  function Broken(): never {
    throw new Error("synthetic chart failure");
  }
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    render(
      <WorkspaceBoundary>
        <Broken />
      </WorkspaceBoundary>,
    );
    expect(screen.getByRole("alert").textContent).toContain("Reload");
    expect(document.activeElement).toBe(screen.getByRole("heading"));
    expect(screen.getByRole("button", { name: "Reload workspace" })).toBeTruthy();
  } finally {
    log.mockRestore();
  }
});
