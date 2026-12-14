import { afterEach, it, expect, vi } from "vitest";
import { screen, render, cleanup, fireEvent, waitFor } from "@testing-library/react";
import AuditHistory from "../src/identity/AuditHistory";

const page = {
  timezone: "Asia/Kolkata",
  from: "2024-01-01",
  to: "2024-01-30",
  businessEvents: true,
  actors: [],
  actions: ["login.failed"],
  items: [
    {
      id: "example",
      timestamp: "2024-01-01T19:15:00Z",
      summary: "Sign-in attempt failed.",
      action: "login.failed",
      actor: null,
      branch: null,
      resourceType: "employee",
      resourceId: "synthetic-id",
    },
  ],
};
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
function setup(...pages: unknown[]) {
  const fetch = vi.fn(async () => {
    const next = pages.shift();
    return next instanceof Response ? next : Response.json(next);
  });
  vi.stubGlobal("fetch", fetch);
  const view = render(<AuditHistory branches={[{ id: "1", name: "Synthetic branch" }]} />);
  return { fetch, view };
}
it("F02/F21/F22 shows local dates, masked identity, safe resource and business scope", async () => {
  setup(page);
  expect(screen.getByRole("status").textContent).toContain("Loading");
  await screen.findByText("Actor unavailable");
  expect(screen.getByText("Business-wide")).toBeTruthy();
  expect(screen.getByText("synthetic-id")).toBeTruthy();
  expect(screen.getByText(/2 Jan 2024.*00:45:00/)).toBeTruthy();
  expect(screen.queryByRole("link")).toBeNull();
});
it("F02/F22 pages actor choices and returns keyboard focus to the selector", async () => {
  const { fetch } = setup(
    { ...page, peopleAfter: "cursor" },
    { ...page, actors: [{ id: "person", name: "Synthetic staff" }] },
    page,
  );
  fireEvent.click(await screen.findByText("Next actors"));
  await screen.findByText(/Synthetic staff/);
  expect(document.activeElement).toBe(screen.getByLabelText("Actor"));
  fireEvent.change(screen.getByLabelText("Actor"), { target: { value: "person" } });
  fireEvent.click(screen.getByText("Apply filters"));
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(3));
  expect(fetch).toHaveBeenLastCalledWith(
    expect.stringMatching(/actor=person.*peopleAfter=cursor/),
    expect.objectContaining({ method: "GET", cache: "no-store" }),
  );
  await screen.findByText("Business-wide");
});
it("F21/F22 removes old rows and focuses a safe error, then retries an empty result", async () => {
  setup(
    page,
    Response.json({ error: "forbidden", details: "sensitive fixture" }, { status: 403 }),
    { ...page, items: [] },
  );
  fireEvent.click(await screen.findByText("Apply filters"));
  expect(await screen.findByRole("alert")).toBe(document.activeElement);
  expect(screen.queryByText(/sensitive fixture|synthetic-id/)).toBeNull();
  fireEvent.click(screen.getByText("Try again"));
  await screen.findByText(/No events match/);
  expect(document.activeElement).toBe(screen.getByRole("status"));
});
it("F01/F21 cancels pending protected data on unmount", async () => {
  let signal: AbortSignal | undefined;
  vi.stubGlobal(
    "fetch",
    vi.fn((_url: string, options: RequestInit) => {
      signal = options.signal ?? undefined;
      return new Promise(() => {});
    }),
  );
  const view = render(<AuditHistory branches={[]} />);
  view.unmount();
  expect(signal?.aborted).toBe(true);
});
