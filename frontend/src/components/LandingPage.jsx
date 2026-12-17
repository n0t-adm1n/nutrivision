import { useState, useEffect } from "react";
import axios from "axios";
import { ArrowRight, ArrowUpRight, ScanIcon, ScaleIcon, CameraIcon } from "./Icons";

const API_BASE = "http://localhost:5000/api";

const SPECIMENS = [
  {
    id: "drink-mix",
    index: "01",
    label: "Instant Drink",
    title: "Tang-Style Powdered Drink Mix",
    declaration:
      "Sugar, Acidity Regulators (INS 330), Fruit Powder (1%), Colours (INS 171, INS 110, INS 102), Maltodextrin, Stabilizer (INS 466), Artificial Sweetener (INS 955)",
    verdictLabel: "BANNED IN EU",
    verdictTone: "rose",
    citation: "Reg. (EU) 2022/63",
    facts: [
      { key: "Primary Trigger", val: "INS 171 · Titanium Dioxide" },
      { key: "India (FSSAI)", val: "Permitted (no child warning)" },
      { key: "Additional Flags", val: "Annex V Dyes · Sugar Splitting" },
    ],
  },
  {
    id: "popcorn",
    index: "02",
    label: "Butter Popcorn",
    title: "Packaged Movie-Style Popcorn",
    declaration:
      "Popped corn 88.7%, refined edible palmolein oil (tbhq), iodized salt, nature identical flavour, table butter 0.07% and beta carotene, contains milk.",
    verdictLabel: "CATEGORY-RESTRICTED",
    verdictTone: "amber",
    citation: "Reg. (EC) 1333/2008",
    facts: [
      { key: "Primary Trigger", val: "INS 319 · TBHQ Antioxidant" },
      { key: "India (FSSAI)", val: "Permitted in fats & oils" },
      { key: "Processing Tier", val: "NOVA 4 · Palmolein + Flavour" },
    ],
  },
  {
    id: "cookies",
    index: "03",
    label: "Glazed Biscuits",
    title: "Chocolate Cream Wafer Cookies",
    declaration:
      "Refined Wheat Flour, Sugar, Palmolein Oil, Liquid Glucose, Invert Sugar Syrup, Glazing Agent (904), Emulsifier (INS 322), Artificial Flavour",
    verdictLabel: "VEG-DOT BLINDSPOT",
    verdictTone: "amber",
    citation: "FSSAI Exemption",
    facts: [
      { key: "Primary Trigger", val: "INS 904 · Insect Resin (Shellac)" },
      { key: "India Veg Dot", val: "Green Dot Permitted (Exempt)" },
      { key: "Sugar Audit", val: "Sugar Splitting (3 Streams)" },
    ],
  },
];

export default function LandingPage({ onLaunchScanner, onLaunchDualQuality }) {
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [liveStats, setLiveStats] = useState({ rulesCount: 26, comparisonsCount: 10 });

  useEffect(() => {
    let active = true;
    axios
      .get(`${API_BASE}/health`)
      .then((res) => {
        if (!active || !res.data) return;
        setLiveStats({
          rulesCount: res.data.rulesCount || 26,
          comparisonsCount: res.data.comparisonsCount || 10,
        });
      })
      .catch(() => {
        // Silent fallback to curated defaults if backend is offline
      });
    return () => {
      active = false;
    };
  }, []);

  const specimen = SPECIMENS[selectedIdx];

  return (
    <div className="landing-canvas">
      {/* 1. Asymmetric Editorial Hero */}
      <section className="hero-grid" aria-label="NutriVision Overview">
        <div className="hero-editorial">
          <div className="hero-kicker-row">
            <span className="mono-index">[ 00 · FOOD REGULATORY INTELLIGENCE ]</span>
            <span className="kicker-divider"></span>
            <span className="mono-sub">FSSAI · EFSA · FDA</span>
          </div>

          <h1 className="hero-display-title">
            What&apos;s <em className="hero-serif-italic">banned</em> on EU shelves—decoded on yours.
          </h1>

          <p className="hero-lead">
            NutriVision audits packaged food labels against cross-border safety statutes using offline Tesseract OCR and a deterministic rule engine—built for zero hallucinations and zero data persistence.
          </p>

          <div className="hero-actions">
            <button
              type="button"
              className="btn-editorial-primary"
              onClick={() => onLaunchScanner({ mode: "samples" })}
            >
              <ScanIcon className="hero-btn-icon" />
              <span>Open Label Scanner</span>
              <ArrowRight className="hero-arrow" />
            </button>

            <button
              type="button"
              className="btn-editorial-link"
              onClick={onLaunchDualQuality}
            >
              <ScaleIcon className="hero-btn-icon" />
              <span>Explore India vs. EU Study ({liveStats.comparisonsCount})</span>
              <ArrowUpRight className="hero-arrow" />
            </button>
          </div>
        </div>

        {/* Right: Minimal Interactive Inspection Slip */}
        <aside className="specimen-card" aria-label="Live Regulatory Specimen Preview">
          <div className="specimen-topbar">
            <span className="mono-index">SPECIMEN // LIVE RULE PREVIEW</span>
            <span className="specimen-stateless-tag">STATELESS</span>
          </div>

          <div className="specimen-tabs" role="tablist" aria-label="Sample Food Specimens">
            {SPECIMENS.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={selectedIdx === idx}
                className={`specimen-tab ${selectedIdx === idx ? "active" : ""}`}
                onClick={() => setSelectedIdx(idx)}
              >
                <span className="spec-tab-num">{item.index}</span>
                <span>{item.label}</span>
              </button>
            ))}
          </div>

          <div className="specimen-body">
            <div className="specimen-verdict-row">
              <div>
                <span className="specimen-title">{specimen.title}</span>
                <span className="specimen-citation">{specimen.citation}</span>
              </div>
              <span className={`specimen-badge badge-${specimen.verdictTone}`}>
                {specimen.verdictLabel}
              </span>
            </div>

            <div className="specimen-excerpt">
              <span className="excerpt-caption">DECLARED TEXT</span>
              <p className="excerpt-text">{specimen.declaration}</p>
            </div>

            <dl className="specimen-facts">
              {specimen.facts.map((f) => (
                <div key={f.key} className="fact-row">
                  <dt>{f.key}</dt>
                  <dd>{f.val}</dd>
                </div>
              ))}
            </dl>
          </div>

          <button
            type="button"
            className="specimen-footer-cta"
            onClick={() =>
              onLaunchScanner({
                mode: "samples",
                text: specimen.declaration,
              })
            }
          >
            <span>Inspect full formula in Scanner</span>
            <ArrowRight className="hero-arrow" />
          </button>
        </aside>
      </section>

      {/* 2. Architectural Hairline Metric Band */}
      <section className="index-band" aria-label="Architecture Snapshot">
        <div className="index-cell">
          <span className="index-num">[ 01 ]</span>
          <strong className="index-value">{liveStats.rulesCount} Statutory Rules</strong>
          <span className="index-desc">FSSAI, EFSA &amp; FDA legal citations</span>
        </div>

        <div className="index-cell">
          <span className="index-num">[ 02 ]</span>
          <strong className="index-value">{liveStats.comparisonsCount} Brand Formulations</strong>
          <span className="index-desc">Curated India vs. EU market pairs</span>
        </div>

        <div className="index-cell">
          <span className="index-num">[ 03 ]</span>
          <strong className="index-value">Offline OCR + Regex</strong>
          <span className="index-desc">Zero cloud LLM billing or hallucinations</span>
        </div>

        <div className="index-cell">
          <span className="index-num">[ 04 ]</span>
          <strong className="index-value">0 MB Persisted</strong>
          <span className="index-desc">Strict RAM-only image inspection</span>
        </div>
      </section>

      {/* 3. Three Clean Entry Gateways */}
      <section className="gateway-grid" aria-label="Core Project Modules">
        <article className="gateway-card">
          <div className="gateway-head">
            <span className="mono-index">01 / INGESTION</span>
            <CameraIcon className="gateway-icon" />
          </div>
          <h2 className="gateway-title">Photo OCR &amp; Barcode Lookup</h2>
          <p className="gateway-desc">
            Extract ingredients locally with Tesseract.js in RAM, or query live EAN/UPC barcodes via Open Food Facts before editing.
          </p>
          <div className="gateway-actions">
            <button
              type="button"
              className="gateway-link"
              onClick={() => onLaunchScanner({ mode: "upload" })}
            >
              <span>Upload label photo</span>
              <ArrowRight className="hero-arrow" />
            </button>
            <button
              type="button"
              className="gateway-link muted"
              onClick={() => onLaunchScanner({ mode: "barcode" })}
            >
              <span>Barcode</span>
            </button>
          </div>
        </article>

        <article className="gateway-card">
          <div className="gateway-head">
            <span className="mono-index">02 / COMPLIANCE</span>
            <ScanIcon className="gateway-icon" />
          </div>
          <h2 className="gateway-title">Deterministic Regulatory Audit</h2>
          <p className="gateway-desc">
            Flags EU bans (INS 171), Annex V child warnings, restricted TBHQ (INS 319), sugar splitting, veg-dot blindspots, and NOVA 4.
          </p>
          <div className="gateway-actions">
            <button
              type="button"
              className="gateway-link"
              onClick={() => onLaunchScanner({ mode: "samples" })}
            >
              <span>Run compliance audit</span>
              <ArrowRight className="hero-arrow" />
            </button>
          </div>
        </article>

        <article className="gateway-card">
          <div className="gateway-head">
            <span className="mono-index">03 / BENCHMARK</span>
            <ScaleIcon className="gateway-icon" />
          </div>
          <h2 className="gateway-title">India vs. EU Dual Quality</h2>
          <p className="gateway-desc">
            Compare lipid profiles, total vs. added sugar loads, and additive disparities across 10 multinational consumer brands.
          </p>
          <div className="gateway-actions">
            <button
              type="button"
              className="gateway-link"
              onClick={onLaunchDualQuality}
            >
              <span>Open 10-brand comparator</span>
              <ArrowRight className="hero-arrow" />
            </button>
          </div>
        </article>
      </section>
    </div>
  );
}
