export type Row = Record<string, unknown> & { id: string };
export type Kind =
  | "products"
  | "categories"
  | "tax-codes"
  | "suppliers"
  | "offers"
  | "orders"
  | "lots"
  | "movements"
  | "csv";
export type Page = { items: Row[]; after: string | null };
export const tabs: Record<Kind, string> = {
  products: "Products",
  categories: "Categories",
  "tax-codes": "GST Codes",
  suppliers: "Suppliers",
  offers: "Supplier products",
  orders: "Purchase orders",
  lots: "Batches",
  movements: "Stock history",
  csv: "Catalog CSV",
};
export const scoped = (kind: Kind) => ["orders", "lots", "movements"].includes(kind);
