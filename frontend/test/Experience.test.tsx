// F01–F04/F07/F15/F22. Synthetic sessions and catalog values only.
import { it, expect, afterEach, vi } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";
import { amount } from "../src/components/format";
import { allowed, Shell } from "../src/identity/Shell";
import { Languages, translate } from "../src/language";
import { Language } from "../src/components/Brand";
import { Access } from "../src/identity/Access";
import { Checkout } from "../src/retail/Checkout";
import { ApiError } from "../src/identity/api";
import { Choice } from "../src/supply/Choices";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  document.documentElement.lang = "en";
});
const me = {
  id: "synthetic",
  name: "Synthetic Owner",
  business: "Synthetic shop",
  login: "test",
  role: "owner",
  branches: [
    { id: "north", name: "North" },
    { id: "south", name: "South" },
  ],
};
it("F02 navigation distinguishes delegated staff access from owner reports and activity", () => {
  for (const page of ["directory", "audit"] as const) {
    expect(allowed("owner", page)).toBe(true);
    expect(allowed("manager", page)).toBe(page === "directory");
    expect(allowed("cashier", page)).toBe(false);
  }
  for (const page of ["analytics", "overview", "purchases"] as const) {
    expect(allowed("cashier", page)).toBe(false);
    expect(allowed("manager", page)).toBe(page !== "analytics");
  }
});
it("F02/F22 working branch returns only the selected option and navigation reports its active page", () => {
  const select = vi.fn(),
    go = vi.fn();
  render(
    <Shell
      {...{ me, select, go, branch: "north", busy: false, mode: "bill", logout: vi.fn() }}
    />,
  );
  fireEvent.change(screen.getByLabelText("Working branch"), { target: { value: "south" } });
  expect(select).toHaveBeenCalledWith("south");
  expect(screen.getByRole("button", { name: "New bill" }).getAttribute("aria-current")).toBe(
    "page",
  );
  fireEvent.click(screen.getByRole("button", { name: "Stock" }));
  expect(go).toHaveBeenCalledWith("stock");
});
it("F01/F22 password visibility resets on switching to code redemption", async () => {
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValueOnce(Response.json({ csrf: "test" }))
      .mockResolvedValueOnce(Response.json({ error: "unauthorized" }, { status: 401 })),
  );
  render(<Access />);
  await waitFor(() =>
    expect(screen.getByText("Sign in", { selector: "button" }).hasAttribute("disabled")).toBe(
      false,
    ),
  );
  fireEvent.click(screen.getByText("Show password"));
  expect(screen.getByLabelText<HTMLInputElement>("Password").type).toBe("text");
  fireEvent.click(screen.getByText("Use an invite or reset code"));
  expect(screen.getByLabelText<HTMLInputElement>("New password").type).toBe("password");
  expect(screen.getByLabelText<HTMLInputElement>("Invite or reset code").type).toBe(
    "password",
  );
});
it("F04/F22 translated category selection preserves a name that matches a translation key and submits the opaque value", async () => {
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValue(
        Response.json({ items: [{ id: "synthetic-id", name: "Stock" }], after: null }),
      ),
  );
  render(
    <Languages>
      <Language />
      <form>
        <Choice name="category_id" label="Category" required kind="categories" />
      </form>
    </Languages>,
  );
  await screen.findByText("Stock");
  const field = screen.getByLabelText<HTMLSelectElement>("Category");
  fireEvent.change(field, { target: { value: "synthetic-id" } });
  fireEvent.change(screen.getByLabelText("Language"), { target: { value: "te" } });
  expect(document.documentElement.lang).toBe("te");
  expect(screen.getByLabelText("వర్గం")).toBe(field);
  expect(field.selectedOptions[0]?.text).toBe("Stock");
  expect(new FormData(field.form!).get("category_id")).toBe("synthetic-id");
});
it("F01/F22 login errors are generic and localized with a safe fallback", () => {
  expect(translate("hi", new ApiError("invalid_credentials").message)).toContain("लॉगिन");
  expect(translate("te", new ApiError("invalid_credentials").message)).toContain("లాగిన్");
  expect(new ApiError("synthetic-secret-error").message).not.toContain("synthetic");
  expect(translate("te", "constructor")).toBe("constructor");
});
it("F07/F16 preserves fractional rupees above Number safe integer and distinguishes missing values", () => {
  expect(amount("12345678901234567.89")).toBe("₹12,34,56,78,90,12,34,567.89");
  expect(amount("0.00")).toBe("₹0.00");
  expect(amount(null)).toBe("Unavailable");
});
it("F07/F22 quantity controls retain weighed fractions and language changes preserve the bill", async () => {
  const items = [
    {
      id: "sample",
      name: "Synthetic oats",
      unit: "kg",
      currency: "INR",
      unit_price: "10.00",
      sellable: "1.2",
      sku: "TEST",
    },
  ];
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json({ items, after: null })),
  );
  render(
    <Languages>
      <Language />
      <Checkout
        ctx={{
          path: "retail/synthetic/",
          manage: false,
          run: vi.fn(),
          busy: false,
          csrf: "test",
          refresh: 0,
          changed: vi.fn(),
        }}
        complete={vi.fn()}
      />
    </Languages>,
  );
  fireEvent.click(await screen.findByRole("button", { name: "Add Synthetic oats" }));
  const quantity = screen.getByRole<HTMLInputElement>("spinbutton");
  fireEvent.change(quantity, { target: { value: "0.375" } });
  fireEvent.click(screen.getByLabelText("Increase Synthetic oats"));
  expect(quantity.value).toBe("1.375");
  expect(screen.getByText(/Check stock before billing/)).toBeTruthy();
  fireEvent.change(screen.getByLabelText("Language"), { target: { value: "hi" } });
  expect(screen.getByText("कुल जाँचें")).toBeTruthy();
  expect(quantity.value).toBe("1.375");
  fireEvent.click(screen.getByLabelText("घटाएँ Synthetic oats"));
  expect(quantity.value).toBe("0.375");
});
