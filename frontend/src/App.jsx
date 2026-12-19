import { useCallback, useEffect, useState } from "react";
import Header from "./components/Header";
import LandingPage from "./components/LandingPage";
import ScannerTab from "./components/ScannerTab";
import CompareItemsTab from "./components/CompareItemsTab";
import DualQualityTab from "./components/DualQualityTab";
import AuthModal from "./components/AuthModal";
import { fetchCurrentUser, logoutUser } from "./services/api";
import "./App.css";

function App() {
  const [activeView, setActiveView] = useState("home");
  const [scannerConfig, setScannerConfig] = useState({
    text: "",
    mode: "barcode",
    launchId: 0,
  });
  const [compareInbox, setCompareInbox] = useState([]);
  const [compareLaunchId, setCompareLaunchId] = useState(0);

  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authModalMode, setAuthModalMode] = useState(null);

  useEffect(() => {
    let active = true;

    fetchCurrentUser()
      .then((data) => {
        if (active) {
          setUser(data?.authenticated ? data.user : null);
        }
      })
      .catch(() => {
        if (active) {
          setUser(null);
        }
      })
      .finally(() => {
        if (active) {
          setAuthLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, []);

  const navigateTo = (view) => {
    setActiveView(view);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleOpenAuth = useCallback((mode = "login") => {
    setAuthModalMode(mode);
  }, []);

  const handleCloseAuth = useCallback(() => {
    setAuthModalMode(null);
  }, []);

  const handleAuthSuccess = useCallback((authenticatedUser) => {
    setUser(authenticatedUser);
  }, []);

  const handleLogout = async () => {
    try {
      await logoutUser();
    } catch {
      // Clear local UI session even if the logout request fails
    } finally {
      setUser(null);
    }
  };

  const handleLaunchScanner = ({ text = "", mode = "samples" } = {}) => {
    setScannerConfig((prev) => ({
      text,
      mode,
      launchId: prev.launchId + 1,
    }));
    navigateTo("scanner");
  };

  const handleInspectInScanner = (ingredientsText) => {
    handleLaunchScanner({ text: ingredientsText, mode: "samples" });
  };

  const handleSendToCompare = (product) => {
    if (!product) return;
    setCompareInbox((prev) => [
      ...prev.slice(-3),
      {
        ...product,
        inboxId: Date.now() + Math.random(),
      },
    ]);
    setCompareLaunchId((id) => id + 1);
    navigateTo("compare");
  };

  const handleClearCompareInbox = () => {
    setCompareInbox([]);
  };

  return (
    <div className="app-container">
      <Header
        activeView={activeView}
        onNavigate={navigateTo}
        user={user}
        authLoading={authLoading}
        onOpenAuth={handleOpenAuth}
        onLogout={handleLogout}
      />

      <main className="main-content">
        {activeView === "home" && (
          <LandingPage
            onLaunchScanner={handleLaunchScanner}
            onLaunchCompare={() => navigateTo("compare")}
            onLaunchDualQuality={() => navigateTo("dualQuality")}
          />
        )}

        {activeView === "scanner" && (
          <ScannerTab
            key={`scanner-${scannerConfig.launchId}`}
            initialText={scannerConfig.text}
            initialMode={scannerConfig.mode}
            onSendToCompare={handleSendToCompare}
            user={user}
            onOpenAuth={handleOpenAuth}
          />
        )}

        {activeView === "compare" && (
          <CompareItemsTab
            key={`compare-${compareLaunchId}`}
            onInspectInScanner={handleInspectInScanner}
            incomingProducts={compareInbox}
            onClearIncoming={handleClearCompareInbox}
          />
        )}

        {activeView === "dualQuality" && (
          <DualQualityTab onInspectInScanner={handleInspectInScanner} />
        )}

        {activeView === "dailyLog" && (
          <section
            style={{
              maxWidth: "780px",
              margin: "32px auto",
              padding: "24px 0",
              borderTop: "1px solid #e5e7eb",
            }}
          >
            <h1 style={{ margin: "0 0 8px", fontSize: "1.4rem", color: "#111827" }}>
              Daily Intake Log
            </h1>
            {authLoading ? (
              <p style={{ color: "#6b7280" }}>Checking session...</p>
            ) : user ? (
              <p style={{ color: "#4b5563" }}>
                Signed in as <strong>{user.displayName}</strong> ({user.email}). The full Daily Log view will be mounted here next.
              </p>
            ) : (
              <div>
                <p style={{ color: "#4b5563", marginBottom: "16px" }}>
                  Sign in to track your daily packaged-food intake against India FSSAI 2020 daily reference limits. Label scanning and comparisons always work without an account.
                </p>
                <button
                  type="button"
                  className="nv-header-auth-btn nv-header-signin-btn"
                  onClick={() => handleOpenAuth("login")}
                >
                  Sign in or create account
                </button>
              </div>
            )}
          </section>
        )}
      </main>

      <footer className="app-footer">
        <div className="footer-content">
          <p>
            <strong>NutriVision</strong> — Academic &amp; Consumer Food Label Regulatory Analyzer.
          </p>
          <p className="footer-disclaimer">
            Statutory citations derived from FSSAI (India), EFSA / European Commission Regulations (EC 1333/2008, EU 2022/63), and US FDA 21 CFR. All image processing occurs strictly in memory with zero persistence.
          </p>
        </div>
      </footer>

      {authModalMode && (
        <AuthModal
          initialMode={authModalMode}
          onClose={handleCloseAuth}
          onSuccess={handleAuthSuccess}
        />
      )}
    </div>
  );
}

export default App;