import { useLanguage } from "../language";
import { useState } from "react";
import { api, request } from "../identity/api";
import type { Run } from "../identity/Access";
export function CsvPanel({ csrf, busy, run }: { csrf: string; busy: boolean; run: Run }) {
  const { t } = useLanguage();
  const [message, setMessage] = useState("");
  const [cursor, setCursor] = useState<string | null>(null);
  async function download() {
    const response = await request(
      "supply/catalog.csv?limit=10" + (cursor ? "&after=" + encodeURIComponent(cursor) : ""),
    ).catch(() => {
      throw Error("Catalog export interrupted. Try again.");
    });
    if (!response.ok) throw Error("Catalog export failed.");
    const url = URL.createObjectURL(await response.blob());
    const link = document.createElement("a");
    link.href = url;
    link.download = "stockflow-products.csv";
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setCursor(response.headers.get("X-Next-Cursor"));
  }
  const template =
    "sku,barcode,name,description,category_id,tax_id,unit,perishable,active,unit_price,purchase_cost";
  return (
    <section>
      <p>
        Import up to 100 new products in a UTF-8 CSV of at most 12,000 bytes. Category and GST
        IDs must exist in this business. If any row fails, the import saves nothing.
      </p>
      <a
        tabIndex={0}
        download="stockflow-template.csv"
        href={"data:text/csv;charset=utf-8," + encodeURIComponent(template + "\r\n")}
      >
        Download template
      </a>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const form = event.currentTarget;
          const file = new FormData(form).get("csv");
          run(async () => {
            setMessage("");
            if (!(file instanceof File) || !file.size || file.size > 12000)
              throw Error("Select a CSV file of up to 12,000 bytes.");
            const response = await api<{ imported: number }>(
              "supply/catalog.csv",
              csrf,
              "POST",
              { csv: await file.text() },
            );
            form.reset();
            setCursor(null);
            setMessage(response.imported + " products imported.");
          });
        }}
      >
        <label>
          Product CSV
          <input type="file" name="csv" accept=".csv,text/csv" required />
        </label>
        <button disabled={busy}>Validate and import</button>
      </form>
      <p role="status">{message}</p>
      <button disabled={busy} onClick={() => run(download)}>
        {cursor ? "Download next page" : t("Download product CSV")}
      </button>
    </section>
  );
}
