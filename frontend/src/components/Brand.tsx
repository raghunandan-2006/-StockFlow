import { useLanguage } from "../language";

export const icons = {
  Overview: "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
  "New bill": "M3 4h3l3 12h10l2-8H7 M10 20h.1 M18 20h.1 M13 2v4 M11 4h4",
  Sales: "M5 3h14v18l-3-2-4 2-4-2-3 2z M9 8h6 M9 12h5",
  Returns: "M8 4 3 9l5 5 M4 9h11a5 5 0 0 1 0 10h-4",
  Products: "M3 7 12 2l9 5v10l-9 5-9-5z M3 7l9 5 9-5M12 12v10 M7 5l10 5",
  Stock: "M2 9 12 3l10 6v12H2z M6 21V11h12v10 M6 15h12M6 18h12",
  Purchases:
    "M2 5h12v12H8 M2 5v12h2 M14 9h4l4 5v3h-2 M14 17h2 M8 18a2 2 0 1 1-4 0 2 2 0 0 1 4 0 M20 18a2 2 0 1 1-4 0 2 2 0 0 1 4 0",
  Reports: "M4 3v18h17 M9 16V9 M14 16V4 M19 16v-5",
  Employees:
    "M3 20v-2a6 5 0 0 1 12 0v2 M13 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M17 4q6 3 0 7 M18 14q4 1 3 6",
  Activity: "M3 10a9 9 0 1 1 2 8 M3 5v5h5 M12 7v6l3 2",
  Settings:
    "M4 6h4m4 0h8 M4 17h9m4 0h3 M12 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0 M17 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0",
  Menu: "M3 6h18M3 12h18M3 18h18",
  Arrow: "M4 12h16m-6-6 6 6-6 6",
  Profit: "M2 17l7-7 4 4 9-10 M15 4h7v7",
  Store: "M4 11v10h16V11 M2 10l3-7h14l3 7q-2 4-5 0-3 4-5 0-3 4-5 0-3 4-5 0 M10 21v-6h4v6",
};
export function Icon({ name }: { name: keyof typeof icons }) {
  return (
    <svg
      aria-hidden="true"
      width="21"
      height="21"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.85"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={icons[name]} />
    </svg>
  );
}
export function Brand() {
  return (
    <a tabIndex={0} className="brand" href="/" aria-label="StockFlow home">
      <svg width="34" height="34" aria-hidden="true" viewBox="0 0 36 36">
        <rect width="36" height="36" rx="10" fill="#007658" />
        <path d="M6 12 18 6l12 6-12 6z" fill="#fff" />
        <path
          d="m6 18 12 6 12-6M6 24l12 6 12-6"
          stroke="#bcf7d6"
          strokeWidth="3"
          fill="none"
        />
      </svg>
      StockFlow
    </a>
  );
}
export function Language() {
  const { lang, setLang, t } = useLanguage();
  return (
    <select
      aria-label={t("Language")}
      className="language"
      value={lang}
      onChange={(e) => setLang(e.target.value)}
    >
      <option value="en">English</option>
      <option lang="te" value="te">
        తెలుగు
      </option>
      <option lang="hi" value="hi">
        हिन्दी
      </option>
    </select>
  );
}
export function PublicHeader({ landing = false }: { landing?: boolean }) {
  const { t, lang } = useLanguage();
  return (
    <header className="public">
      <Brand />
      <div className="actions">
        <Language />
        {landing && (
          <a tabIndex={0} className="cta" href={"/staff?lang=" + lang}>
            {t("Staff sign in")} <Icon name="Arrow" />
          </a>
        )}
      </div>
    </header>
  );
}
