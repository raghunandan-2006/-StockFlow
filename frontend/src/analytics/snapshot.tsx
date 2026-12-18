import { useState, useEffect } from "react";
import { api } from "../identity/api";
import { useLanguage } from "../language";
// F15/F22. An incomplete response must never look like an empty or zero balance.
export function rows(value: unknown) {
  return (
    Array.isArray(value) &&
    value.every((row) => row && typeof row === "object" && !Array.isArray(row))
  );
}
export function list(value: { items: unknown[] }) {
  return rows(value.items);
}
export function useSnapshot<T>(url: string, valid: (value: T) => boolean) {
  const [data, setData] = useState<T>(),
    [error, setError] = useState(""),
    [refresh, reload] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    api<T>(url, "", "GET", undefined, controller.signal).then(
      (value) => {
        if (controller.signal.aborted) return;
        if (value && valid(value)) setData(value);
        else setError("Some records are incomplete. Try again.");
      },
      (e) => {
        if (!controller.signal.aborted) setError(e.message);
      },
    );
    return () => controller.abort();
  }, [url, refresh, valid]);
  const { t } = useLanguage();
  return {
    data,
    notice: error ? (
      <div role="alert" className="error">
        {t(error)}
        <button
          onClick={() => {
            setError("");
            reload(refresh + 1);
          }}
        >
          {t("Retry")}
        </button>
      </div>
    ) : !data ? (
      <p role="status">{t("Loading records…")}</p>
    ) : null,
  };
}
