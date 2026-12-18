// F07/F16. Presentation only. The server and PostgreSQL enforce accepted methods.
export const separateUpi =
  typeof document !== "undefined" &&
  !!document.querySelector('meta[name="stockflow-method"][content="upi"]');
export const methodLabel = (method: string) => (method === "upi" ? "UPI" : method);
