// F01–F03/F07/F08/F15/F22. Synthetic transport cases. No live account.
import { afterEach, beforeAll, expect, it, vi } from "vitest";
import { act, cleanup, render, fireEvent, screen, waitFor } from "@testing-library/react";
import { Access } from "../src/identity/Access";
import { api } from "../src/identity/api";
import { App } from "../src/App";

const person = {
  id: "manager",
  role: "manager",
  name: "Synthetic staff",
  business: "Synthetic market",
  login: "test",
  branches: [{ id: "north", name: "North" }],
};
function start(...results: unknown[]) {
  const values = [{ csrf: "synthetic" }, ...results];
  const fetch = vi.fn(async () => {
    const next = values.shift();
    return next instanceof Response ? next : Response.json(next);
  });
  vi.stubGlobal("fetch", fetch);
  render(<Access />);
  return fetch;
}
beforeAll(async () => {
  // Load the real chart module before timing the session-clear assertion.
  await import("../src/analytics/Analytics");
}, 15_000);

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it("F22 landing skip link names a focusable main landmark", () => {
  render(<App />);
  const link = screen.getByRole("link", { name: "Skip to content" });
  const main = screen.getByRole("main");
  expect(link.getAttribute("href")).toBe("#" + main.id);
  expect(main.tabIndex).toBe(-1);
});

it("F01/F22 recovery links a focused error without echoing either password", async () => {
  start(Response.json({ error: "unauthorized" }, { status: 401 }));
  const redeem = screen.getByText("Use an invite or reset code");
  await waitFor(() => expect(redeem.hasAttribute("disabled")).toBe(false));
  fireEvent.click(redeem);
  expect(document.title).toBe("Set password · StockFlow");
  expect(document.activeElement).toBe(screen.getByRole("heading"));
  const confirm = screen.getByLabelText("Confirm new password");
  fireEvent.change(confirm, { target: { value: "synthetic mismatch" } });
  fireEvent.submit(confirm.closest("form")!);
  const error = screen.getByRole("alert");
  expect(document.activeElement).toBe(error);
  expect(confirm.getAttribute("aria-describedby")).toBe(error.id);
  expect(confirm.getAttribute("aria-invalid")).toBe("true");
  expect(error.textContent).not.toContain("synthetic");
  fireEvent.change(confirm, { target: { value: "" } });
  expect(screen.queryByRole("alert")).toBeNull();
});
it("F03/F22 handoff is selectable text outside live regions and the title", async () => {
  start(
    { ...person, role: "owner" },
    { employees: [], after: null },
    { code: "synthetic handoff" },
  );
  await screen.findByText(/No matching employees/);
  fireEvent.click(screen.getByText("Invite employee"));
  fireEvent.submit(screen.getByLabelText("Employee login").closest("form")!);
  const code = await screen.findByText("synthetic handoff");
  expect(code.closest("output,[role=status],[role=alert],[aria-live]")).toBeNull();
  expect(document.title).toBe("Private handoff · StockFlow");
  expect(document.activeElement).toBe(screen.getByRole("heading"));
});
it("F01/F15 even a non-JSON 401 on a background report clears the workspace", async () => {
  start(person, new Response("synthetic upstream", { status: 401 }));
  await screen.findByText("My account");
  fireEvent.click(screen.getByText("Business dashboard"));
  await screen.findByText(/session ended/, {}, { timeout: 4000 });
  expect(screen.queryByText(person.name)).toBeNull();
  expect(screen.queryByRole("navigation")).toBeNull();
  expect(document.body.textContent).not.toContain("upstream");
});
it("F02/F08 no branch shows an explicit state and never sends a retail query", async () => {
  const fetch = start({ ...person, branches: [] });
  await screen.findByText("My account");
  fireEvent.click(screen.getByText("Sales and inventory"));
  expect(screen.getByText("No assigned branch.")).toBeTruthy();
  expect(fetch).toHaveBeenCalledTimes(2);
});
it("F07/F22 an interrupted write is ambiguous and never silently retried", async () => {
  const fetch = vi.fn().mockRejectedValue(Error("synthetic diagnostic"));
  vi.stubGlobal("fetch", fetch);
  await expect(api("retail/north/sales", "synthetic", "POST", {})).rejects.toMatchObject({
    code: "uncertain",
  });
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(fetch.mock.calls[0]?.[1].signal).toBeTruthy();
});
it("F08/F22 a hung poll marks balances stale and recovers on success", async () => {
  const fetch = start(person, { items: [], after: null });
  await screen.findByText("My account");
  vi.useFakeTimers();
  fireEvent.click(screen.getByText("Sales and inventory"));
  let finish!: (r: Response) => void;
  const delayed = new Promise<Response>((resolve) => {
    finish = resolve;
  });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(1);
  });
  fetch.mockImplementationOnce(() => delayed);
  await act(async () => {
    await vi.advanceTimersByTimeAsync(5100);
  });
  expect(screen.getByText(/Refresh delayed/)).toBeTruthy();
  await act(async () => {
    finish(Response.json({ items: [], after: null }));
    await delayed;
  });
  expect(screen.queryByText(/Refresh delayed/)).toBeNull();
});
