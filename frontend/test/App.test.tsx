import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { App } from "../src/App";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
it("renders the workspace with an unchecked API connection", () => {
  render(<App />);
  expect(screen.getByRole("heading", { level: 1 }).textContent).toContain("From shelf");
  expect(screen.getByText("Unchecked")).toBeTruthy();
});
it.each([
  ["live", "Connected"],
  ["unknown", "Unavailable"],
])("checks API response %s", async (status, label) => {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue({ ok: true, json: async () => ({ status }) }),
  );
  render(<App />);
  fireEvent.click(screen.getByRole("button", { name: "Check connection" }));
  expect(await screen.findByText(label!)).toBeTruthy();
});
it("allows retry after a connection failure", async () => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("synthetic offline")));
  render(<App />);
  fireEvent.click(screen.getByRole("button"));
  expect(await screen.findByText("Unavailable")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Check again" })).toBeTruthy();
});
