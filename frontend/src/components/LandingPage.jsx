import { ArrowRight } from "./Icons";

export default function LandingPage({ onLaunchScanner, onLaunchDualQuality }) {
  return (
    <div className="minimal-landing">
      {/* Centered Minimal Hero */}
      <section className="minimal-hero" aria-label="NutriVision Introduction">
        <p className="minimal-eyebrow">INDIA PACKAGED FOOD AUDIT</p>

        <h1 className="minimal-headline">
          Know what&apos;s <em className="hero-serif-italic">really</em> inside the food India eats.
        </h1>

        <p className="minimal-subtitle">
          Scan Indian food labels or barcodes to uncover hidden sugars, palmolein oils, non-veg glazing blindspots, and additives banned or restricted abroad.
        </p>

        <div className="minimal-cta-row">
          <button
            type="button"
            className="btn-editorial-primary"
            onClick={() => onLaunchScanner({ mode: "samples" })}
          >
            <span>Open Label Scanner</span>
            <ArrowRight className="hero-arrow" />
          </button>

          <button
            type="button"
            className="btn-editorial-link"
            onClick={onLaunchDualQuality}
          >
            <span>Compare 10 Brands (India vs. EU)</span>
            <ArrowRight className="hero-arrow" />
          </button>
        </div>
      </section>

      {/* Quiet 3-Column Feature Strip (Borderless Editorial) */}
      <section className="minimal-pillars" aria-label="Core Capabilities">
        <div className="minimal-pillar">
          <h2 className="pillar-title">OCR &amp; Barcode Ingestion</h2>
          <p className="pillar-copy">
            Extract ingredient lists locally in memory via Tesseract OCR, or look up Indian EAN barcodes directly.
          </p>
          <button
            type="button"
            className="pillar-action"
            onClick={() => onLaunchScanner({ mode: "upload" })}
          >
            <span>Scan a label</span>
            <ArrowRight className="hero-arrow" />
          </button>
        </div>

        <div className="minimal-pillar">
          <h2 className="pillar-title">FSSAI &amp; Global Rule Audit</h2>
          <p className="pillar-copy">
            Screen labels for sugar splitting, Shellac veg-dot exemptions, EU child warnings, and NOVA 4 markers.
          </p>
          <button
            type="button"
            className="pillar-action"
            onClick={() => onLaunchScanner({ mode: "samples" })}
          >
            <span>Run sample check</span>
            <ArrowRight className="hero-arrow" />
          </button>
        </div>

        <div className="minimal-pillar">
          <h2 className="pillar-title">India vs. EU Formulations</h2>
          <p className="pillar-copy">
            Inspect side-by-side differences in oils, sugars, and dyes across Lay&apos;s, Cerelac, Fanta, and 7 other brands.
          </p>
          <button
            type="button"
            className="pillar-action"
            onClick={onLaunchDualQuality}
          >
            <span>Explore case studies</span>
            <ArrowRight className="hero-arrow" />
          </button>
        </div>
      </section>
    </div>
  );
}
