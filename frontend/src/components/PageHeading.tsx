import { useLanguage } from "../language";
import { useLayoutEffect, useRef } from "react";

// F22. Titles and focus targets contain only static workspace names.
export function PageHeading({ children, id }: { children: string; id?: string }) {
  const { t } = useLanguage();
  const label = t(children);
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    document.title = label + " · StockFlow";
    if (children !== "Sign in" || document.activeElement !== document.body)
      heading.current?.focus();
  }, [children, label]);
  return (
    <h1 id={id} ref={heading} tabIndex={-1}>
      {label}
    </h1>
  );
}
