import { ScanIcon, ScaleIcon } from "./Icons";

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
          <div className="brand-text">
            <div className="brand-heading-row">
              <span className="brand-name">NutriVision</span>
              <span className="brand-tag">OCR + RULE ENGINE</span>
            </div>
            <p className="brand-sub">Food Label Regulatory &amp; Dual-Quality Analyzer</p>
          </div>
        </button>

        <nav className="editorial-nav" role="tablist" aria-label="Primary Views">
          <button
            type="button"
            role="tab"
            aria-selected={activeView === "home"}
            className={`nav-link-btn ${activeView === "home" ? "active" : ""}`}
            onClick={() => onNavigate("home")}
          >
            <span>Overview</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeView === "scanner"}
            className={`nav-link-btn ${activeView === "scanner" ? "active" : ""}`}
            onClick={() => onNavigate("scanner")}
          >
            <ScanIcon className="nav-link-icon" />
            <span>Label Scanner</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeView === "dualQuality"}
            className={`nav-link-btn ${activeView === "dualQuality" ? "active" : ""}`}
            onClick={() => onNavigate("dualQuality")}
          >
            <ScaleIcon className="nav-link-icon" />
            <span>Dual Quality</span>
            <span className="badge-count">10</span>
          </button>
        </nav>

        <div className="nav-badges">
          <div className="jurisdiction-chip">
            <span className="chip-indicator"></span>
            <span>FSSAI · EFSA · FDA</span>
          </div>
        </div>
      </div>
    </header>
  );
}
