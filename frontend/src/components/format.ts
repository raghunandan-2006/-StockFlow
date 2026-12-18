const formats = new Map<string, Intl.NumberFormat>();
export function amount(value: unknown, currency = "INR") {
  if (value == null || value === "") return "Unavailable";
  if (!formats.has(currency))
    formats.set(currency, new Intl.NumberFormat("en-IN", { style: "currency", currency }));
  return formats.get(currency)!.format(value as number);
}
export const when = (value: string) =>
  value
    ? new Date(value).toLocaleString("en-IN", {
        timeZone: "Asia/Kolkata",
        dateStyle: "medium",
        timeStyle: "short",
      })
    : "Unavailable";
export const reference = (id: string) => "#" + id.slice(0, 8).toUpperCase();

export const day = (iso: string) =>
  new Date(iso + "T00:00:00Z").toLocaleDateString("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "medium",
  });
