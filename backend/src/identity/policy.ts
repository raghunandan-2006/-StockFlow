// F02. For own-sale rules the service must resolve the original seller in scope.
export type Role = "owner" | "manager" | "cashier";
export const isRole = (s: string): s is Role => ["owner", "manager", "cashier"].includes(s);
const everyone = ["session", "password.self", "catalog.read", "sale.post"];
const operations = [
  "cashiers.manage",
  "catalog.write",
  "supplier.manage",
  "order.manage",
  "lot.receive",
  "refund.approve",
  "inventory.manage",
  "analytics.read",
  "copilot.demo",
  "forecast.read",
  "reorder.review",
  "catalog.exchange",
];
export function permits(role: string, action: string, ownSale = false) {
  if (!isRole(role)) return false;
  if (everyone.includes(action)) return true;
  if (action === "receipt.read" || action === "return.request")
    return role !== "cashier" || ownSale;
  if (operations.includes(action)) return role !== "cashier";
  return role === "owner" && ["employees.manage", "audit.read"].includes(action);
}
