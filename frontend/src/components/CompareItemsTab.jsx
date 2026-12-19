import { useState } from "react";
import {
  ScanIcon,
  ScaleIcon,
  BarcodeIcon,
  CameraIcon,
  ArrowUpRight,
  CheckCircle2,
  AlertTriangle,
  ShieldBan,
} from "./Icons";
import {
  validateImageFile,
  extractOcrFromImage,
  lookupBarcodeProduct,
  compareCustomProducts,
  compareNutritionProfiles,
} from "../services/api";
import { DEMO_BARCODES } from "../constants/demoData";

const DEMO_PAIRS = [
  {
    id: "lays-in-vs-eu",
    label: "Lay's India vs. EU Formula",
    itemA: {
      name: "Lay's Classic (India Pack)",
      ingredientsText:
        "Potatoes, Edible Vegetable Oil (Palmolein Oil), Iodized Salt, Antioxidant (INS 319 - TBHQ)",
    },
    itemB: {
      name: "Lay's Salted (EU / UK Pack)",
      ingredientsText:
        "Potatoes, Vegetable Oils (High-Oleic Sunflower Oil, Rapeseed Oil), Salt",
    },
  },
  {
    id: "drink-vs-whole",
    label: "Drink Mix vs. Oats & Honey",
    itemA: {
      name: "Instant Orange Drink Mix",
      ingredientsText:
        "Sugar, Acidity Regulators (INS 330), Fruit Powder (1%), Colours (INS 171, INS 110, INS 102), Maltodextrin, Stabilizer (INS 466), Artificial Sweetener (INS 955)",
    },
    itemB: {
      name: "Roasted Oats & Honey Mix",
      ingredientsText: "Wholegrain Rolled Oats, Almonds, Raisins, Honey",
    },
  },
  {
    id: "cookies-vs-popcorn",
    label: "Cream Cookies vs. Butter Popcorn",
    itemA: {
      name: "Chocolate Cream Cookies",
      ingredientsText:
        "Refined Wheat Flour (Maida), Sugar (34%), Refined Palmolein Oil, Invert Sugar Syrup, Liquid Glucose, Cocoa Solids, Emulsifiers (INS 322, INS 471), Glazing Agent (INS 904)",
    },
    itemB: {
      name: "Packaged Butter Popcorn",
      ingredientsText:
        "Popped corn 88.7%, refined edible palmolein oil (tbhq), iodized salt, nature identical flavour, table butter 0.07% and beta carotene",
    },
  },
];

const createEmptySlot = (defaultName) => ({
  name: defaultName,
  ingredientsText: "",
  inputMode: "text", // "text" | "barcode" | "ocr"
  source: "manual", // "manual" | "barcode" | "ocr"
  barcodeInput: "",
  barcodeLoading: false,
  ocrLoading: false,
  ocrConfidence: null,
  ocrConfidenceLevel: null,
  isOcrVerified: false,
  productMeta: null,
  slotError: "",
});

function ItemSlotCard({ label, slot, onUpdate, onBarcodeLookup, onOcrUpload }) {
  return (
    <div className="compare-slot-card">
      <div className="slot-header-row">
        <span className="slot-badge-tag">{label}</span>
        <div className="slot-mode-pills">
          <button
            type="button"
            className={`slot-mode-btn ${slot.inputMode === "text" ? "active" : ""}`}
            onClick={() => onUpdate({ inputMode: "text", slotError: "" })}
          >
            Text
          </button>
          <button
            type="button"
            className={`slot-mode-btn ${slot.inputMode === "barcode" ? "active" : ""}`}
            onClick={() => onUpdate({ inputMode: "barcode", slotError: "" })}
          >
            <BarcodeIcon className="slot-mode-icon" />
            <span>Barcode</span>
          </button>
          <button
            type="button"
            className={`slot-mode-btn ${slot.inputMode === "ocr" ? "active" : ""}`}
            onClick={() => onUpdate({ inputMode: "ocr", slotError: "" })}
          >
            <CameraIcon className="slot-mode-icon" />
            <span>Photo OCR</span>
          </button>
        </div>
      </div>

      <div className="slot-name-field">
        <label className="slot-field-label" htmlFor={`item-name-${label}`}>
          Product Name
        </label>
        <input
          id={`item-name-${label}`}
          type="text"
          className="slot-text-input"
          value={slot.name}
          onChange={(e) => onUpdate({ name: e.target.value })}
          placeholder={`e.g., Product ${label}`}
        />
      </div>

      {slot.inputMode === "barcode" && (
        <div className="slot-tool-pane">
          <div className="slot-barcode-row">
            <input
              type="text"
              className="slot-text-input"
              placeholder="Enter 8–13 digit EAN/UPC..."
              value={slot.barcodeInput}
              onChange={(e) => onUpdate({ barcodeInput: e.target.value })}
            />
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={slot.barcodeLoading}
              onClick={() => onBarcodeLookup(slot.barcodeInput)}
            >
              {slot.barcodeLoading ? "..." : "Lookup"}
            </button>
          </div>
          <div className="slot-quick-chips">
            {DEMO_BARCODES.map((b) => (
              <button
                key={b.code}
                type="button"
                className="barcode-chip"
                onClick={() => {
                  onUpdate({ barcodeInput: b.code });
                  onBarcodeLookup(b.code);
                }}
              >
                {b.shortLabel}
              </button>
            ))}
          </div>
        </div>
      )}

      {slot.inputMode === "ocr" && (
        <div className="slot-tool-pane">
          <label className="slot-upload-btn">
            <CameraIcon className="slot-mode-icon" />
            <span>
              {slot.ocrLoading
                ? "Running local Tesseract OCR..."
                : "Choose label photo (JPEG/PNG/WebP ≤ 5MB)"}
            </span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="sr-only"
              disabled={slot.ocrLoading}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) onOcrUpload(file);
                e.target.value = "";
              }}
            />
          </label>
          {slot.ocrConfidence !== null && (
            <span className="slot-meta-note">
              OCR Confidence: {slot.ocrConfidence}%
              {slot.ocrConfidenceLevel ? ` (${slot.ocrConfidenceLevel})` : ""}
            </span>
          )}
        </div>
      )}

      {slot.source === "ocr" && slot.ocrConfidence !== null && (
        <div className={`ocr-verify-banner ${slot.isOcrVerified ? "verified" : "unverified"}`}>
          <p className="ocr-verify-text">
            <strong>{slot.isOcrVerified ? "OCR verified." : "OCR unverified."}</strong>{" "}
            {!slot.isOcrVerified && "Review extracted text before comparing."}
          </p>
          <label className="ocr-verify-checkbox">
            <input
              type="checkbox"
              checked={slot.isOcrVerified}
              onChange={(e) => onUpdate({ isOcrVerified: e.target.checked })}
            />
            <span>Verified</span>
          </label>
        </div>
      )}

      {slot.productMeta && (
        <div className="slot-product-strip">
          {slot.productMeta.imageUrl && (
            <img
              src={slot.productMeta.imageUrl}
              alt={slot.productMeta.productName}
              className="slot-product-thumb"
            />
          )}
          <div className="slot-product-info">
            <span className="slot-product-title">{slot.productMeta.productName}</span>
            <span className="slot-product-brand">
              {slot.productMeta.brand}
              {slot.productMeta.quantity ? ` · ${slot.productMeta.quantity}` : ""}
              {slot.productMeta.nutriScore ? ` · Nutri-Score ${slot.productMeta.nutriScore}` : ""}
            </span>
          </div>
        </div>
      )}

      <div className="slot-textarea-group">
        <div className="slot-textarea-header">
          <label className="slot-field-label" htmlFor={`item-ing-${label}`}>
            Ingredients Declaration
          </label>
          <span className="char-badge">{slot.ingredientsText.length} chars</span>
        </div>
        <textarea
          id={`item-ing-${label}`}
          rows={4}
          className="editor-textarea slot-textarea"
          value={slot.ingredientsText}
          onChange={(e) => onUpdate({ ingredientsText: e.target.value })}
          placeholder="Paste ingredients, scan a photo, or lookup a barcode..."
          spellCheck={false}
          autoCorrect="off"
          autoCapitalize="off"
        />
      </div>

      {slot.slotError && <div className="toast-error">{slot.slotError}</div>}
    </div>
  );
}

function renderVerdictCell(analysis) {
  const { euCompliance } = analysis;
  const isNonCompliant = euCompliance.verdict === "NON_COMPLIANT";
  const isWarning = euCompliance.verdict === "RESTRICTED_WARNING_REQUIRED";

  return (
    <div className="cmp-verdict-cell">
      <div className="cmp-verdict-badges">
        {isNonCompliant ? (
          <span className="cmp-pill pill-rose">
            <ShieldBan className="cmp-pill-icon" />
            <span>{euCompliance.pill}</span>
          </span>
        ) : isWarning ? (
          <span className="cmp-pill pill-amber">
            <AlertTriangle className="cmp-pill-icon" />
            <span>{euCompliance.pill}</span>
          </span>
        ) : (
          <span className="cmp-pill pill-emerald">
            <CheckCircle2 className="cmp-pill-icon" />
            <span>{euCompliance.pill}</span>
          </span>
        )}
        {euCompliance.hasRestrictedAdditives && euCompliance.verdict === "COMPLIANT" && (
          <span className="caution-tag-pill">Category-Restricted</span>
        )}
      </div>
      <p className="cmp-cell-sub">{euCompliance.title}</p>
    </div>
  );
}

function formatAdditiveChipLabel(item) {
  const hasCode = item.code && item.code !== "N/A" && /^(?:INS|E\s*\d|BVO)/i.test(item.code);
  return hasCode ? `${item.code} · ${item.name}` : item.name;
}

function renderAdditiveDiffCell(analysis, uniqueIds) {
  const { flaggedAdditives } = analysis;
  if (!flaggedAdditives || flaggedAdditives.length === 0) {
    return <span className="clean-label-pill">0 Flagged Additives</span>;
  }

  return (
    <div className="cmp-diff-cell">
      <span className="cmp-count-label">
        {flaggedAdditives.length} Flagged Additive{flaggedAdditives.length === 1 ? "" : "s"}
      </span>
      <div className="badges-flex">
        {flaggedAdditives.map((item) => {
          const isUnique = uniqueIds.has(item.id);
          return (
            <span
              key={item.id}
              className={isUnique ? "additive-chip-warn" : "additive-chip-neutral"}
              title={isUnique ? "Unique to this item" : "Present in both items"}
            >
              {formatAdditiveChipLabel(item)}
              {isUnique ? " ★" : ""}
            </span>
          );
        })}
      </div>
    </div>
  );
}

function renderSugarCell(analysis) {
  const { hiddenSugars, sugarTriggers } = analysis;
  const pillClass = hiddenSugars.sugarSplittingDetected
    ? "pill-amber"
    : hiddenSugars.detectedCount > 0
    ? "pill-neutral"
    : "pill-emerald";
  const label = hiddenSugars.sugarSplittingDetected
    ? `Sugar Splitting (${hiddenSugars.detectedCount})`
    : `${hiddenSugars.detectedCount} Sugar Source${hiddenSugars.detectedCount === 1 ? "" : "s"}`;

  return (
    <div className="cmp-diff-cell">
      <span className={`cmp-pill ${pillClass}`}>{label}</span>
      {sugarTriggers.length > 0 && (
        <div className="badges-flex">
          {sugarTriggers.map((t, i) => (
            <span key={i} className="trigger-pill">
              {t}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

function renderVegCell(analysis) {
  if (!analysis.vegBlindspots.hasBlindspots) {
    return <span className="cmp-pill pill-emerald">Veg Safe</span>;
  }
  return (
    <div className="cmp-diff-cell">
      <span className="cmp-pill pill-amber">Blindspot Found</span>
      <div className="badges-flex">
        {analysis.vegBlindspotTriggers.map((t, i) => (
          <span key={i} className="trigger-pill warn">
            {t}
          </span>
        ))}
      </div>
    </div>
  );
}

function renderNovaCell(analysis) {
  const { novaGroup, novaTriggers } = analysis;
  const pillClass =
    novaGroup.group === 4 ? "pill-rose" : novaGroup.group === 3 ? "pill-amber" : "pill-emerald";

  return (
    <div className="cmp-diff-cell">
      <span className={`cmp-pill ${pillClass}`}>NOVA Group {novaGroup.group}</span>
      {novaTriggers.length > 0 && (
        <div className="badges-flex">
          {novaTriggers.map((t, i) => (
            <span key={i} className="trigger-pill danger">
              {t}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

function renderBarcodeMetaCell(meta) {
  if (!meta) {
    return <span className="subtle-dash">Manual / OCR input</span>;
  }
  return (
    <div className="cmp-meta-lines">
      <span>Brand: {meta.brand}</span>
      {meta.nutriScore && (
        <span className={`grade-pill grade-${meta.nutriScore.toLowerCase()}`}>
          Nutri-Score {meta.nutriScore}
        </span>
      )}
    </div>
  );
}

export default function CompareItemsTab({ onInspectInScanner }) {
  const [slotA, setSlotA] = useState(() => ({
    ...createEmptySlot("Lay's Classic (India Pack)"),
    ingredientsText: DEMO_PAIRS[0].itemA.ingredientsText,
  }));
  const [slotB, setSlotB] = useState(() => ({
    ...createEmptySlot("Lay's Salted (EU / UK Pack)"),
    ingredientsText: DEMO_PAIRS[0].itemB.ingredientsText,
  }));

  const [comparing, setComparing] = useState(false);
  const [error, setError] = useState("");
  const [comparisonResult, setComparisonResult] = useState(null);
  const [nutritionCompare, setNutritionCompare] = useState(null);
  const [nutCompareMode, setNutCompareMode] = useState("per100"); // "per100" | "serving"

  const updateSlot = (which, patch) => {
    const setter = which === "A" ? setSlotA : setSlotB;
    setter((prev) => ({ ...prev, ...patch }));
  };

  const handleSlotBarcode = async (which, rawCode) => {
    const code = String(rawCode || "").trim();
    if (!code) {
      updateSlot(which, { slotError: "Enter a numeric barcode first." });
      return;
    }

    updateSlot(which, { barcodeLoading: true, slotError: "" });
    try {
      const data = await lookupBarcodeProduct(code);
      if (data.found && data.product) {
        updateSlot(which, {
          name: data.product.productName || `Barcode ${code}`,
          ingredientsText: data.product.ingredientsText || "",
          source: "barcode",
          ocrConfidence: null,
          ocrConfidenceLevel: null,
          isOcrVerified: false,
          productMeta: data.product,
          slotError: data.product.ingredientsText
            ? ""
            : "Product found, but no ingredients list available in Open Food Facts.",
        });
      } else {
        updateSlot(which, { slotError: data.message || "Barcode not found." });
      }
    } catch (err) {
      updateSlot(which, {
        slotError: err.response?.data?.error || "Failed to look up barcode.",
      });
    } finally {
      updateSlot(which, { barcodeLoading: false });
    }
  };

  const handleSlotOcr = async (which, file) => {
    const validationError = validateImageFile(file);
    if (validationError) {
      updateSlot(which, { slotError: validationError });
      return;
    }

    updateSlot(which, { ocrLoading: true, slotError: "" });

    try {
      const data = await extractOcrFromImage(file);
      const text = data.text || "";
      updateSlot(which, {
        ingredientsText: text,
        source: "ocr",
        productMeta: null,
        ocrConfidence: data.confidence ?? null,
        ocrConfidenceLevel: data.confidenceLevel || null,
        isOcrVerified: false,
        slotError: text.trim() ? "" : "No legible text detected. Try editing manually.",
      });
    } catch (err) {
      updateSlot(which, {
        slotError: err.response?.data?.error || "OCR processing failed.",
      });
    } finally {
      updateSlot(which, { ocrLoading: false });
    }
  };

  const runCompare = async (overrideA, overrideB) => {
    const targetA = overrideA || slotA;
    const targetB = overrideB || slotB;

    if (!targetA.ingredientsText.trim() || !targetB.ingredientsText.trim()) {
      setError("Please provide ingredients for both Item A and Item B before comparing.");
      return;
    }

    setComparing(true);
    setError("");

    try {
      const data = await compareCustomProducts(
        {
          name: targetA.name.trim() || "Item A",
          ingredientsText: targetA.ingredientsText.trim(),
          source: targetA.source || "manual",
          verified: targetA.source === "ocr" ? targetA.isOcrVerified : false,
          ocrConfidence: targetA.ocrConfidence ?? null,
          nutrition: targetA.productMeta?.nutrition ?? null,
        },
        {
          name: targetB.name.trim() || "Item B",
          ingredientsText: targetB.ingredientsText.trim(),
          source: targetB.source || "manual",
          verified: targetB.source === "ocr" ? targetB.isOcrVerified : false,
          ocrConfidence: targetB.ocrConfidence ?? null,
          nutrition: targetB.productMeta?.nutrition ?? null,
        }
      );
      const nutA = targetA.productMeta?.nutrition ?? null;
      const nutB = targetB.productMeta?.nutrition ?? null;
      let nutResult = null;
      if (nutA?.available || nutB?.available) {
        try {
          nutResult = await compareNutritionProfiles(nutA, nutB);
        } catch {
          nutResult = null;
        }
      }
      setNutritionCompare(nutResult);
      setComparisonResult({
        ...data,
        metaA: targetA.productMeta || null,
        metaB: targetB.productMeta || null,
      });
    } catch (err) {
      setError(err.response?.data?.error || "Comparison failed.");
    } finally {
      setComparing(false);
    }
  };

  const handleLoadDemoPair = (pair) => {
    const nextA = {
      ...createEmptySlot(pair.itemA.name),
      ingredientsText: pair.itemA.ingredientsText,
    };
    const nextB = {
      ...createEmptySlot(pair.itemB.name),
      ingredientsText: pair.itemB.ingredientsText,
    };
    setSlotA(nextA);
    setSlotB(nextB);
    setError("");
    runCompare(nextA, nextB);
  };

  const handleSwapSlots = () => {
    const prevA = slotA;
    const prevB = slotB;
    setSlotA(prevB);
    setSlotB(prevA);
    if (comparisonResult) {
      runCompare(prevB, prevA);
    }
  };

  const handleClearBoth = () => {
    setSlotA(createEmptySlot("Item A"));
    setSlotB(createEmptySlot("Item B"));
    setComparisonResult(null);
    setNutritionCompare(null);
    setError("");
  };

  const uniqueAIds = new Set(
    comparisonResult?.comparison?.uniqueToA?.map((a) => a.id) || []
  );
  const uniqueBIds = new Set(
    comparisonResult?.comparison?.uniqueToB?.map((b) => b.id) || []
  );

  return (
    <div className="compare-items-wrapper">
      {/* Clean Header Banner */}
      <div className="surface-card intro-banner">
        <div className="intro-icon-box">
          <ScaleIcon className="intro-icon" />
        </div>
        <div className="intro-text">
          <h2 className="intro-title">Compare Any Two Food Products</h2>
          <p className="intro-body">
            Load two products via text, barcodes, or packaging photos to compare EU regulatory compliance, shared vs. unique additives, sugar splitting, and NOVA processing tiers side by side.
          </p>
        </div>
      </div>

      {/* 1-Click Demo Comparison Pairs */}
      <div className="demo-pairs-bar">
        <span className="scroll-caption">Quick Demo Comparisons:</span>
        <div className="demo-pairs-pills">
          {DEMO_PAIRS.map((pair) => (
            <button
              key={pair.id}
              type="button"
              className="barcode-chip"
              onClick={() => handleLoadDemoPair(pair)}
            >
              {pair.label}
            </button>
          ))}
        </div>
      </div>

      {/* Side-by-Side Inputs */}
      <div className="surface-card">
        <div className="compare-inputs-grid">
          <ItemSlotCard
            label="A"
            slot={slotA}
            onUpdate={(patch) => updateSlot("A", patch)}
            onBarcodeLookup={(code) => handleSlotBarcode("A", code)}
            onOcrUpload={(file) => handleSlotOcr("A", file)}
          />
          <ItemSlotCard
            label="B"
            slot={slotB}
            onUpdate={(patch) => updateSlot("B", patch)}
            onBarcodeLookup={(code) => handleSlotBarcode("B", code)}
            onOcrUpload={(file) => handleSlotOcr("B", file)}
          />
        </div>

        {error && <div className="toast-error">{error}</div>}

        <div className="action-row compare-actions-bar">
          <button
            type="button"
            className="btn btn-glow-primary"
            onClick={() => runCompare()}
            disabled={comparing || !slotA.ingredientsText.trim() || !slotB.ingredientsText.trim()}
          >
            <ScanIcon className="btn-icon" />
            <span>{comparing ? "Comparing Items..." : "Compare Item A vs. Item B"}</span>
          </button>

          <button type="button" className="btn btn-outline btn-sm" onClick={handleSwapSlots}>
            Swap A ↔ B
          </button>

          <button type="button" className="btn btn-ghost" onClick={handleClearBoth}>
            Clear Both
          </button>
        </div>
      </div>

      {/* Side-by-Side Diff Results */}
      {comparisonResult && (
        <section className="surface-card comparison-display-card" aria-label="Comparison Result">
          <div className="cmp-summary-banner">
            <div className="cmp-summary-copy">
              <span className="cmp-summary-kicker">REGULATORY COMPARISON SUMMARY</span>
              <p className="cmp-summary-headline">{comparisonResult.comparison.summaryHeadline}</p>
            </div>
            <div className="cmp-diff-counters">
              <span className="cmp-counter-pill">
                Shared: <strong>{comparisonResult.comparison.sharedAdditives.length}</strong>
              </span>
              <span className="cmp-counter-pill">
                Unique to A: <strong>{comparisonResult.comparison.uniqueToA.length}</strong>
              </span>
              <span className="cmp-counter-pill">
                Unique to B: <strong>{comparisonResult.comparison.uniqueToB.length}</strong>
              </span>
            </div>
          </div>

          <div className="table-container">
            <table className="comparison-matrix">
              <thead>
                <tr>
                  <th style={{ width: "22%" }}>Audit Dimension</th>
                  <th style={{ width: "39%" }}>
                    <div className="jurisdiction-th">
                      <span className="flag-circle">A</span>
                      <span>{comparisonResult.itemA.name}</span>
                    </div>
                  </th>
                  <th style={{ width: "39%" }}>
                    <div className="jurisdiction-th">
                      <span className="flag-circle eu">B</span>
                      <span>{comparisonResult.itemB.name}</span>
                    </div>
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="factor-cell">
                    <span className="factor-title">EU Market Verdict</span>
                    <span className="factor-sub">EFSA banned &amp; Annex V rules</span>
                  </td>
                  <td>{renderVerdictCell(comparisonResult.itemA.analysis)}</td>
                  <td>{renderVerdictCell(comparisonResult.itemB.analysis)}</td>
                </tr>

                <tr>
                  <td className="factor-cell">
                    <span className="factor-title">Flagged Additives</span>
                    <span className="factor-sub">★ denotes unique to this item</span>
                  </td>
                  <td>{renderAdditiveDiffCell(comparisonResult.itemA.analysis, uniqueAIds)}</td>
                  <td>{renderAdditiveDiffCell(comparisonResult.itemB.analysis, uniqueBIds)}</td>
                </tr>

                <tr>
                  <td className="factor-cell">
                    <span className="factor-title">Sugar Engineering</span>
                    <span className="factor-sub">Streams &amp; sugar splitting</span>
                  </td>
                  <td>{renderSugarCell(comparisonResult.itemA.analysis)}</td>
                  <td>{renderSugarCell(comparisonResult.itemB.analysis)}</td>
                </tr>

                <tr>
                  <td className="factor-cell">
                    <span className="factor-title">Veg-Dot Transparency</span>
                    <span className="factor-sub">Animal/insect glaze blindspots</span>
                  </td>
                  <td>{renderVegCell(comparisonResult.itemA.analysis)}</td>
                  <td>{renderVegCell(comparisonResult.itemB.analysis)}</td>
                </tr>

                <tr>
                  <td className="factor-cell">
                    <span className="factor-title">NOVA Processing Tier</span>
                    <span className="factor-sub">Industrial processing grade</span>
                  </td>
                  <td>{renderNovaCell(comparisonResult.itemA.analysis)}</td>
                  <td>{renderNovaCell(comparisonResult.itemB.analysis)}</td>
                </tr>

                {(comparisonResult.metaA || comparisonResult.metaB) && (
                  <tr>
                    <td className="factor-cell">
                      <span className="factor-title">Barcode Metadata</span>
                      <span className="factor-sub">Open Food Facts record</span>
                    </td>
                    <td>{renderBarcodeMetaCell(comparisonResult.metaA)}</td>
                    <td>{renderBarcodeMetaCell(comparisonResult.metaB)}</td>
                  </tr>
                )}

                {onInspectInScanner && (
                  <tr>
                    <td className="factor-cell">
                      <span className="factor-title">Full Statutory Matrix</span>
                      <span className="factor-sub">View legal citations per item</span>
                    </td>
                    <td>
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        onClick={() => onInspectInScanner(comparisonResult.itemA.analysis.rawText)}
                      >
                        <span>Audit A in Scanner</span>
                        <ArrowUpRight className="btn-inline-icon" />
                      </button>
                    </td>
                    <td>
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        onClick={() => onInspectInScanner(comparisonResult.itemB.analysis.rawText)}
                      >
                        <span>Audit B in Scanner</span>
                        <ArrowUpRight className="btn-inline-icon" />
                      </button>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Phase 3: Side-by-Side Nutritional Comparison (Per 100g/ml & Per Serving) */}
      {comparisonResult && nutritionCompare && (
        <section className="surface-card fi-panel" aria-label="Nutritional Comparison">
          <div className="fi-header">
            <div>
              <span className="fi-kicker">NUTRITIONAL COMPARISON</span>
              <h3 className="fi-title">
                {comparisonResult.itemA.name} vs. {comparisonResult.itemB.name}
              </h3>
            </div>
            <div className="ocr-layout-toggle" role="group" aria-label="Comparison Basis">
              <button
                type="button"
                className={`ocr-toggle-btn ${nutCompareMode === "per100" ? "active" : ""}`}
                onClick={() => setNutCompareMode("per100")}
              >
                Per 100g/ml
              </button>
              <button
                type="button"
                className={`ocr-toggle-btn ${nutCompareMode === "serving" ? "active" : ""}`}
                onClick={() => setNutCompareMode("serving")}
              >
                Per Serving
              </button>
            </div>
          </div>

          {(() => {
            const activeComp =
              nutCompareMode === "serving"
                ? nutritionCompare.perServingComparison
                : nutritionCompare.per100Comparison;

            if (!activeComp?.available) {
              return (
                <div className="fi-empty-box">
                  <p className="fi-empty-copy">{activeComp?.limitation}</p>
                </div>
              );
            }

            return (
              <div className="nutrition-facts-table-wrap">
                <table className="nutrition-facts-table">
                  <thead>
                    <tr>
                      <th>Nutrient</th>
                      <th>{comparisonResult.itemA.name}</th>
                      <th>{comparisonResult.itemB.name}</th>
                      <th>Difference (B − A)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {activeComp.rows.map((row) => (
                      <tr key={row.key}>
                        <td className="nut-label-cell">{row.label}</td>
                        <td>
                          {row.valueA !== null ? (
                            <strong>
                              {row.valueA} {row.unit}
                            </strong>
                          ) : (
                            <span className="nut-not-declared">Not declared</span>
                          )}
                        </td>
                        <td>
                          {row.valueB !== null ? (
                            <strong>
                              {row.valueB} {row.unit}
                            </strong>
                          ) : (
                            <span className="nut-not-declared">Not declared</span>
                          )}
                        </td>
                        <td>
                          {row.delta !== null ? (
                            <span className="fi-cat-pill">
                              {row.delta > 0 ? `+${row.delta}` : row.delta} {row.unit}
                              {row.percentDiff !== null ? ` (${row.percentDiff > 0 ? "+" : ""}${row.percentDiff}%)` : ""}
                            </span>
                          ) : (
                            <span className="subtle-dash">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          })()}

          <p className="fi-global-disclaimer">{nutritionCompare.disclaimer}</p>
        </section>
      )}
    </div>
  );
}
