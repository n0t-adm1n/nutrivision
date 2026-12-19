export default function Header({
  activeView,
  onNavigate,
  user = null,
  authLoading = false,
  onOpenAuth,
  onLogout,
}) {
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
            aria-selected={activeView === "dailyLog"}
            className={`clean-nav-link ${activeView === "dailyLog" ? "active" : ""}`}
            onClick={() => onNavigate("dailyLog")}
          >
            Daily Log
          </button>
        </nav>

        <div className="nv-header-auth">
          {!authLoading &&
            (user ? (
              <>
                <span className="nv-header-user" title={user.email}>
                  {user.displayName}
                </span>
                <button
                  type="button"
                  className="nv-header-auth-btn"
                  onClick={() => onLogout?.()}
                >
                  Sign out
                </button>
              </>
            ) : (
              <button
                type="button"
                className="nv-header-auth-btn nv-header-signin-btn"
                onClick={() => onOpenAuth?.("login")}
              >
                Sign in
              </button>
            ))}
        </div>
      </div>
    </header>
  );
}