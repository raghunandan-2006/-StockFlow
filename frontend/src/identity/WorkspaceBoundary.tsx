import { Component, type ReactNode } from "react";
import { PageHeading } from "../components/PageHeading";
import { useLanguage } from "../language";

// F22. Leave navigation and sign out available even if a lazy page fails.
// Reload on explicit action only. Never replay a failed operation.
function Recovery() {
  const { t } = useLanguage();
  return (
    <section className="panel narrow recovery">
      <PageHeading>Couldn’t open this page</PageHeading>
      <p role="alert">
        {t("Reload the workspace. Check recent activity before repeating an action.")}
      </p>
      <button onClick={() => window.location.reload()}>{t("Reload workspace")}</button>
    </section>
  );
}
export class WorkspaceBoundary extends Component<{ children: ReactNode }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override render() {
    return this.state.failed ? <Recovery /> : this.props.children;
  }
}
