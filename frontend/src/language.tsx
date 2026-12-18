import { createContext, useContext, useState, useEffect, type ReactNode } from "react";
import { messages } from "./messages";
export function translate(lang: string, key: string) {
  const pair = Object.hasOwn(messages, key) ? messages[key] : undefined;
  return pair && (lang === "te" || lang === "hi") ? pair[lang === "te" ? 0 : 1] : key;
}
const LanguageContext = createContext({
  lang: "en",
  setLang: (lang: string): void => {
    void lang;
  },
  t: (key: string) => key,
});
export function useLanguage() {
  return useContext(LanguageContext);
}
export function Languages({ children }: { children: ReactNode }) {
  const initial = new URLSearchParams(location.search).get("lang");
  const [lang, setLang] = useState(initial === "te" || initial === "hi" ? initial : "en");
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  return (
    <LanguageContext.Provider value={{ lang, setLang, t: (key) => translate(lang, key) }}>
      {children}
    </LanguageContext.Provider>
  );
}
