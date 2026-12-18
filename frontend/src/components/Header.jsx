export default function Header({ activeView, onNavigate }) {
  return (
    <header className="app-header">
      <div className="navbar-container">
        <button
          type="button"
          className="brand-lockup brand-home-btn"
          onClick={() => onNavigate("home")}
          title="Return to NutriVision Overview"
        >
          <div className="brand-logo">
            <span className="logo-letter">N</span>
            <span className="logo-dot"></span>
          </div>
          <span className="brand-name">NutriVision</span>
        </button>

        <nav className="clean-nav" role="tablist" aria-label="Primary Navigation">
          <button
            type="button"
            role="tab"
            aria-selected={activeView === "home"}
            className={`clean-nav-link ${activeView === "home" ? "active" : ""}`}
            onClick={() => onNavigate("home")}
          >
            Overview
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeView === "scanner"}
            className={`clean-nav-link ${activeView === "scanner" ? "active" : ""}`}
            onClick={() => onNavigate("scanner")}
          >
            Label Scanner
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeView === "compare"}
            className={`clean-nav-link ${activeView === "compare" ? "active" : ""}`}
            onClick={() => onNavigate("compare")}
          >
            Compare Two
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeView === "dualQuality"}
            className={`clean-nav-link ${activeView === "dualQuality" ? "active" : ""}`}
            onClick={() => onNavigate("dualQuality")}
          >
            India vs. EU Study
          </button>
        </nav>
      </div>
    </header>
  );
}
