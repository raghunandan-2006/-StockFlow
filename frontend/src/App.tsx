import { Connection } from "./components/Connection";
import { Access } from "./identity/Access";

export function App() {
  const staff = new URLSearchParams(location.search).has("staff");
  return (
    <div className="frame mx-auto">
      <a className="skip" tabIndex={0} href="#content">
        Skip to content
      </a>
      <header>
        <a className="brand" tabIndex={0} href="./" aria-label="StockFlow home">
          <span className="mark" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
          StockFlow
        </a>
        <div className="entry">
          <span className="workspace">{__WORKSPACE_NAME__}</span>
          {!staff && (
            <a tabIndex={0} href="?staff">
              Staff sign in
            </a>
          )}
        </div>
      </header>
      {staff ? (
        <Access />
      ) : (
        <main id="content" tabIndex={-1}>
          <section className="hero" aria-labelledby="hero-title">
            <div className="intro">
              <h1 id="hero-title">
                Inventory
                <br />
                <em>workspace.</em>
              </h1>
              <p>
                StockFlow brings receiving, stock movement and demand planning into one retail
                workspace.
              </p>
            </div>
            <div className="art" aria-hidden="true">
              <div className="crate back">
                <i />
                <i />
                <i />
              </div>
              <div className="crate front">
                <i />
                <i />
                <i />
              </div>
              <div className="barcode" />
            </div>
          </section>
          <Connection />
        </main>
      )}
      <footer>
        StockFlow <span>Retail inventory systems</span>
      </footer>
    </div>
  );
}
