// F02/F06/F08/F10/F11/F14–F18. Only this server grammar selects a plan.
const reports = "analytics_api.report";
const planning = "planning_api.browse";
export const registry = {
  calendar: ["analytics.read", reports],
  week: ["analytics.read", reports],
  today: ["analytics.read", reports],
  month: ["analytics.read", reports],
  previous: ["analytics.read", reports],
  finance: ["analytics.read", reports],
  categories: ["analytics.read", reports],
  products: ["analytics.read", reports],
  procurement: ["analytics.read", reports],
  inventory: ["analytics.read", reports],
  stock: ["inventory.manage", reports + " + retail_api.browse/products"],
  expiry: ["inventory.manage", reports + " + retail_api.browse/products,lots"],
  forecast: ["forecast.read", planning],
  risk: ["forecast.read", planning + " + retail_api.browse/products"],
  reorder: ["reorder.review", planning],
} as const;
export type Tool = keyof typeof registry;
export type Plan = { title: string; stages: Tool[][]; sku?: string };
export function planFor(input: string): Plan | undefined {
  const q = input.trim().replace(/[?.]$/, "").replace(/\s+/g, " ").replaceAll("’", "'");
  const one = (title: string, ...tools: Tool[]): Plan => ({ title, stages: [tools] });
  const sku = /^explain reorder for sku ([a-z0-9._-]{1,64})$/i.exec(q)?.[1];
  if (sku) return { title: "Reorder review", stages: [["forecast"], ["reorder"]], sku };
  switch (q.toLowerCase()) {
    case "revenue today":
    case "what is today's revenue":
      return one("Revenue today", "today");
    case "revenue this week":
    case "how much revenue did we generate this week":
      return { title: "Revenue since Monday", stages: [["calendar"], ["week"]] };
    case "revenue this month":
      return one("Revenue this month", "month");
    case "compare this month's revenue with last month":
    case "compare revenue this month and last month":
      return one("Month to date and last full month", "month", "previous");
    case "why did gross profit decline":
    case "compare gross profit":
      return one("Gross profit · last 30 days versus prior 30", "finance");
    case "how have refunds affected our profitability":
    case "refund analysis":
      return one("Refunds and profit · last 30 days versus prior 30", "finance");
    case "which categories have the lowest margins":
    case "category margins":
      return one("Category margins · last 30 days", "categories");
    case "product performance":
    case "which products sold the most":
      return one("Product sales · last 30 days", "products");
    case "inventory valuation":
    case "inventory availability":
      return one("Inventory today", "inventory");
    case "which products are running out of stock":
    case "low stock":
    case "out of stock":
      return one("Low and out of stock", "stock");
    case "which inventory batches are approaching expiry":
    case "expiry risk":
      return one("Batches in the warning window", "expiry");
    case "demand forecast":
      return one("Seven-day demand", "forecast");
    case "which products may run out next week":
      return one("Demand against sellable stock · rolling seven days", "risk");
    case "which products should we consider reordering":
    case "why was this reorder quantity recommended":
      return { title: "Reorder review", stages: [["forecast"], ["reorder"]] };
    case "supplier performance":
    case "procurement performance":
      return one("Supplier activity · last 30 days", "procurement");
  }
}
export function offer(tool: Tool) {
  return { name: tool + ".v1", arguments: { scope: "selected", version: 1 } };
}
export type Selection = { product: string; supplier: string; run: string; sku: string };
export type Dependencies = { today?: string; selection?: Selection };
