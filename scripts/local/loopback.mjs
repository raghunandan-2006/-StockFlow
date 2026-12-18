import { requireLocal } from "./database.mjs";
const origin = "http://127.0.0.1:5173";
export function client(base) {
  const headers = { Origin: origin };
  return async (path, body, method = body ? "POST" : "GET", expected) => {
    const response = await fetch(base + path, {
      method,
      headers: body ? { ...headers, "Content-Type": "application/json" } : headers,
      body: JSON.stringify(body),
      redirect: "error",
    });
    requireLocal(
      expected ? response.status === expected : response.ok,
      "Synthetic " +
        method +
        " " +
        path.split("?")[0] +
        " returned " +
        response.status +
        ". Review before retrying.",
    );
    if (expected === 403) return;
    const result = await response.json();
    if (result.csrf) {
      headers.Cookie = response.headers.get("set-cookie").split(";")[0];
      headers["X-CSRF-Token"] = result.csrf;
    }
    return result;
  };
}
