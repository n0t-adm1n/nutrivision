import { useState } from "react";
import Header from "./components/Header";
import LandingPage from "./components/LandingPage";
import ScannerTab from "./components/ScannerTab";
import CompareItemsTab from "./components/CompareItemsTab";
import DualQualityTab from "./components/DualQualityTab";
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

  const navigateTo = (view) => {
    setActiveView(view);
    window.scrollTo({ top: 0, behavior: "smooth" });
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
      <Header activeView={activeView} onNavigate={navigateTo} />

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
    </div>
  );
}

export default App;
