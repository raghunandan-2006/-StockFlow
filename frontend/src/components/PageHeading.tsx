import { useLayoutEffect, useRef } from "react";

// F22. Titles and focus targets contain only static workspace names.
export function PageHeading({ children, id }: { children: string; id?: string }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    document.title = children + " · StockFlow";
    if (children !== "Sign in" || document.activeElement !== document.body)
      heading.current?.focus();
  }, [children]);
  return (
    <h1 id={id} ref={heading} tabIndex={-1}>
      {children}
    </h1>
  );
}
