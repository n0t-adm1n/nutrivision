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
  compareMultipleProductsApi,
} from "../services/api";
import { DEMO_BARCODES } from "../constants/demoData";

const MAX_SLOTS = 4;

const DEMO_PAIRS = [
  {
    id: "lays-in-vs-eu",
    label: "Lay's India vs. EU Formula",
    items: [
      {
        name: "Lay's Classic (India Pack)",
        brand: "Lay's",
        servingSize: "30 g",
        ingredientsText:
          "Potatoes, Edible Vegetable Oil (Palmolein Oil), Iodized Salt, Antioxidant (INS 319 - TBHQ)",
        nutrition: {
          available: true,
          basis: "100g",
          servingSize: "30 g",
          valuesPer100g: {
            energyKcal: 554, energyKj: 2311, fat: 35.5, saturatedFat: 14, transFat: 0.1,
            carbohydrates: 51.7, sugars: 2.6, addedSugars: 0.5, fiber: 0, proteins: 7, salt: null, sodium: 0.204,
          },
        },
      },
      {
        name: "Lay's Salted (EU / UK Pack)",
        brand: "Lay's",
        servingSize: "30 g",
        ingredientsText:
          "Potatoes, Vegetable Oils (High-Oleic Sunflower Oil, Rapeseed Oil), Salt",
        nutrition: {
          available: true,
          basis: "100g",
          servingSize: "30 g",
          valuesPer100g: {
            energyKcal: 536, energyKj: 2235, fat: 32, saturatedFat: 3.1, transFat: null,
            carbohydrates: 53, sugars: 0.5, addedSugars: null, fiber: 4.5, proteins: 6.4, salt: null, sodium: 0.52,
          },
        },
      },
    ],
  },
  {
    id: "drink-vs-whole",
    label: "Drink Mix vs. Oats & Honey",
    items: [
      {
        name: "Instant Orange Drink Mix",
        brand: "Demo Drink",
        servingSize: "25 g",
        ingredientsText:
          "Sugar, Acidity Regulators (INS 330), Fruit Powder (1%), Colours (INS 171, INS 110, INS 102), Maltodextrin, Stabilizer (INS 466), Artificial Sweetener (INS 955)",
        nutrition: {
          available: true,
          basis: "100g",
          servingSize: "25 g",
          valuesPer100g: {
            energyKcal: 380, energyKj: null, fat: 0, saturatedFat: 0, transFat: 0,
            carbohydrates: 95, sugars: 88, addedSugars: 85, fiber: null, proteins: 0, salt: null, sodium: 0.12,
          },
        },
      },
      {
        name: "Roasted Oats & Honey Mix",
        brand: "Demo Cereal",
        servingSize: "40 g",
        ingredientsText: "Wholegrain Rolled Oats, Almonds, Raisins, Honey",
        nutrition: {
          available: true,
          basis: "100g",
          servingSize: "40 g",
          valuesPer100g: {
            energyKcal: 410, energyKj: null, fat: 11.5, saturatedFat: 1.4, transFat: 0,
            carbohydrates: 62, sugars: 14, addedSugars: null, fiber: 8, proteins: 12, salt: null, sodium: 0.02,
          },
        },
      },
    ],
  },
  {
    id: "cookies-vs-popcorn",
    label: "Cream Cookies vs. Butter Popcorn",
    items: [
      {
        name: "Chocolate Cream Cookies",
        brand: "Demo Bakery",
        servingSize: "25 g",
        ingredientsText:
          "Refined Wheat Flour (Maida), Sugar (34%), Refined Palmolein Oil, Invert Sugar Syrup, Liquid Glucose, Cocoa Solids, Emulsifiers (INS 322, INS 471), Glazing Agent (INS 904)",
        nutrition: null,
      },
      {
        name: "Packaged Butter Popcorn",
        brand: "Demo Snacks",
        servingSize: "30 g",
        ingredientsText:
          "Popped corn 88.7%, refined edible palmolein oil (tbhq), iodized salt, nature identical flavour, table butter 0.07% and beta carotene",
        nutrition: null,
      },
    ],
  },
];

const RESULT_TABS = [
  { id: "nutrition", label: "Nutrition" },
  { id: "ingredients", label: "Ingredients" },
  { id: "additives", label: "Additives & Allergens" },
  { id: "regulatory", label: "Regulatory" },
];

const CHART_COLORS = ["#0f172a", "#059669", "#d97706", "#2563eb"];
const CHART_KEYS = [
  { key: "energy", label: "Energy" },
  { key: "totalFat", label: "Total Fat" },
  { key: "saturatedFat", label: "Sat. Fat" },
  { key: "carbohydrates", label: "Carbs" },
  { key: "totalSugars", label: "Total Sugars" },
  { key: "protein", label: "Protein" },
];

const createEmptySlot = (defaultName, overrides = {}) => ({
  slotId: `${Date.now()}-${Math.random()}`,
  name: defaultName,
  brand: "",
  barcode: "",
  servingSize: "",
  ingredientsText: "",
  inputMode: "text", // "text" | "barcode" | "ocr"
  source: "manual", // "manual" | "open_food_facts" | "ocr"
  barcodeInput: "",
  barcodeLoading: false,
  ocrLoading: false,
  ocrConfidence: null,
  ocrConfidenceLevel: null,
  isOcrVerified: false,
  productMeta: null,
  nutrition: null,
  declaredAllergens: [],
  slotError: "",
  ...overrides,
});

function ItemSlotCard({
  label,
  slot,
  canRemove,
  onRemove,
  onUpdate,
  onBarcodeLookup,
  onOcrUpload,
}) {
  return (
    <div className="compare-slot-card">
      <div className="slot-header-row">
        <div className="slot-title-left">
          <span className="slot-badge-tag">{label}</span>
          {slot.source === "open_food_facts" && (
            <span className="fi-cat-pill">Open Food Facts</span>
          )}
          {slot.source === "ocr" && (
            <span className="fi-cat-pill">OCR</span>
          )}
        </div>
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
            <span>OCR</span>
          </button>
          {canRemove && (
            <button
              type="button"
              className="slot-remove-btn"
              onClick={onRemove}
              title={`Remove Product ${label}`}
              aria-label={`Remove Product ${label}`}
            >
              ×
            </button>
          )}
        </div>
      </div>

      <div className="slot-name-row">
        <div className="slot-name-field">
          <label className="slot-field-label" htmlFor={`item-name-${slot.slotId}`}>
            Product Name
          </label>
          <input
            id={`item-name-${slot.slotId}`}
            type="text"
            className="slot-text-input"
            value={slot.name}
            onChange={(e) => onUpdate({ name: e.target.value })}
            placeholder={`e.g., Product ${label}`}
          />
        </div>
        <div className="slot-serve-field">
          <label className="slot-field-label" htmlFor={`item-serve-${slot.slotId}`}>
            Serving Size
          </label>
          <input
            id={`item-serve-${slot.slotId}`}
            type="text"
            className="slot-text-input"
            value={slot.servingSize || ""}
            onChange={(e) => onUpdate({ servingSize: e.target.value })}
            placeholder="e.g., 30 g"
          />
        </div>
      </div>

      {slot.inputMode === "barcode" && (
        <div className="slot-tool-pane">
          <div className="slot-barcode-row">
            <input
              type="text"
              inputMode="numeric"
              className="slot-text-input"
              placeholder="Enter 8–13 digit EAN/UPC..."
              value={slot.barcodeInput}
              onChange={(e) => onUpdate({ barcodeInput: e.target.value })}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  onBarcodeLookup(slot.barcodeInput);
                }
              }}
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
          <label className="slot-field-label" htmlFor={`item-ing-${slot.slotId}`}>
            Ingredients Declaration
          </label>
          <span className="char-badge">
            {slot.nutrition?.available ? "Nutrition loaded · " : ""}
            {slot.ingredientsText.length} chars
          </span>
        </div>
        <textarea
          id={`item-ing-${slot.slotId}`}
          rows={3}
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

function renderVerdictPill(euCompliance) {
  if (!euCompliance) return null;
  if (euCompliance.verdict === "NON_COMPLIANT") {
    return (
      <span className="cmp-pill pill-rose">
        <ShieldBan className="cmp-pill-icon" />
        <span>{euCompliance.pill}</span>
      </span>
    );
  }
  if (euCompliance.verdict === "RESTRICTED_WARNING_REQUIRED") {
    return (
      <span className="cmp-pill pill-amber">
        <AlertTriangle className="cmp-pill-icon" />
        <span>{euCompliance.pill}</span>
      </span>
    );
  }
  return (
    <span className="cmp-pill pill-emerald">
      <CheckCircle2 className="cmp-pill-icon" />
      <span>{euCompliance.pill}</span>
    </span>
  );
}

function buildInitialSlots(incomingProducts = []) {
  const defaults = [
    createEmptySlot(DEMO_PAIRS[0].items[0].name, {
      brand: DEMO_PAIRS[0].items[0].brand,
      servingSize: DEMO_PAIRS[0].items[0].servingSize,
      ingredientsText: DEMO_PAIRS[0].items[0].ingredientsText,
      nutrition: DEMO_PAIRS[0].items[0].nutrition,
    }),
    createEmptySlot(DEMO_PAIRS[0].items[1].name, {
      brand: DEMO_PAIRS[0].items[1].brand,
      servingSize: DEMO_PAIRS[0].items[1].servingSize,
      ingredientsText: DEMO_PAIRS[0].items[1].ingredientsText,
      nutrition: DEMO_PAIRS[0].items[1].nutrition,
    }),
  ];

  if (!incomingProducts || incomingProducts.length === 0) {
    return defaults;
  }

  const mapped = incomingProducts.slice(0, MAX_SLOTS).map((prod) =>
    createEmptySlot(prod.productName || "Scanned Product", {
      brand: prod.brand || "",
      barcode: prod.barcode || "",
      servingSize: prod.servingSize || prod.nutrition?.servingSize || "",
      ingredientsText: prod.ingredients?.rawText || "",
      source: prod.source || "manual",
      ocrConfidence: prod.verification?.confidence ?? null,
      ocrConfidenceLevel: prod.verification?.confidenceLevel ?? null,
      isOcrVerified: Boolean(prod.verification?.verified),
      nutrition: prod.nutrition || null,
      declaredAllergens: prod.ingredients?.declaredAllergens || [],
      productMeta: prod.identity
        ? {
            productName: prod.productName,
            brand: prod.brand,
            imageUrl: prod.identity.imageUrl,
            quantity: prod.identity.quantity,
            nutriScore: prod.nutrition?.nutriScore,
          }
        : null,
    })
  );

  // Ensure at least 2 comparison slots are always visible
  while (mapped.length < 2) {
    mapped.push(createEmptySlot(`Product ${String.fromCharCode(65 + mapped.length)}`));
  }
  return mapped;
}

export default function CompareItemsTab({
  onInspectInScanner,
  incomingProducts = [],
  onClearIncoming,
}) {
  const [slots, setSlots] = useState(() => buildInitialSlots(incomingProducts));

  const [comparing, setComparing] = useState(false);
  const [error, setError] = useState("");
  const [comparisonData, setComparisonData] = useState(null);
  const [activeSection, setActiveSection] = useState("nutrition");
  const [nutMode, setNutMode] = useState("base"); // "base" | "serving"

  const updateSlot = (index, patch) => {
    setSlots((prev) =>
      prev.map((slot, i) => (i === index ? { ...slot, ...patch } : slot))
    );
  };

  const handleAddSlot = () => {
    if (slots.length >= MAX_SLOTS) return;
    const label = String.fromCharCode(65 + slots.length);
    setSlots((prev) => [...prev, createEmptySlot(`Product ${label}`)]);
  };

  const handleRemoveSlot = (index) => {
    if (slots.length <= 2) return;
    setSlots((prev) => prev.filter((_, i) => i !== index));
    setComparisonData(null);
  };

  const handleSlotBarcode = async (index, rawCode) => {
    const code = String(rawCode || "").trim();
    if (!code) {
      updateSlot(index, { slotError: "Enter a numeric barcode first." });
      return;
    }
    if (!/^\d+$/.test(code)) {
      updateSlot(index, { slotError: "Barcode must contain digits only." });
      return;
    }

    updateSlot(index, { barcodeLoading: true, slotError: "" });
    try {
      const data = await lookupBarcodeProduct(code);
      if (data.found && data.product) {
        updateSlot(index, {
          name: data.product.productName || `Barcode ${code}`,
          brand: data.product.brand || "",
          barcode: code,
          servingSize: data.product.servingSize || "",
          ingredientsText: data.product.ingredientsText || "",
          source: "open_food_facts",
          ocrConfidence: null,
          ocrConfidenceLevel: null,
          isOcrVerified: false,
          productMeta: data.product,
          nutrition: data.product.nutrition || null,
          slotError: data.product.ingredientsText
            ? ""
            : "Product found, but no ingredients list available in Open Food Facts.",
        });
      } else {
        updateSlot(index, { slotError: data.message || "Barcode not found." });
      }
    } catch (err) {
      updateSlot(index, {
        slotError: err.response?.data?.error || "Failed to look up barcode.",
      });
    } finally {
      updateSlot(index, { barcodeLoading: false });
    }
  };

  const handleSlotOcr = async (index, file) => {
    const validationError = validateImageFile(file);
    if (validationError) {
      updateSlot(index, { slotError: validationError });
      return;
    }

    updateSlot(index, { ocrLoading: true, slotError: "" });

    try {
      const data = await extractOcrFromImage(file);
      const text = data.text || "";
      updateSlot(index, {
        ingredientsText: text,
        source: "ocr",
        productMeta: null,
        ocrConfidence: data.confidence ?? null,
        ocrConfidenceLevel: data.confidenceLevel || null,
        isOcrVerified: false,
        slotError: text.trim() ? "" : "No legible text detected. Try editing manually.",
      });
    } catch (err) {
      updateSlot(index, {
        slotError: err.response?.data?.error || "OCR processing failed.",
      });
    } finally {
      updateSlot(index, { ocrLoading: false });
    }
  };

  const runCompare = async (overrideSlots) => {
    const targets = overrideSlots || slots;
    const validCount = targets.filter((s) => s.ingredientsText.trim()).length;

    if (validCount < 2) {
      setError("Please provide ingredients for at least 2 products before comparing.");
      return;
    }

    setComparing(true);
    setError("");

    try {
      const payload = targets.map((s, idx) => ({
        id: `slot-${String.fromCharCode(65 + idx)}`,
        name: s.name.trim() || `Product ${String.fromCharCode(65 + idx)}`,
        brand: s.brand || null,
        barcode: s.barcode || null,
        servingSize: s.servingSize || null,
        ingredientsText: s.ingredientsText.trim(),
        source: s.source || "manual",
        verified: s.source === "ocr" ? s.isOcrVerified : false,
        ocrConfidence: s.ocrConfidence ?? null,
        imageUrl: s.productMeta?.imageUrl || null,
        nutrition: s.nutrition || null,
        declaredAllergens: s.declaredAllergens || [],
      }));

      const data = await compareMultipleProductsApi(payload);
      setComparisonData(data);
    } catch (err) {
      setError(err.response?.data?.error || "Comparison failed.");
    } finally {
      setComparing(false);
    }
  };

  const handleLoadDemoPair = (pair) => {
    const next = pair.items.map((item) =>
      createEmptySlot(item.name, {
        brand: item.brand || "",
        servingSize: item.servingSize || "",
        ingredientsText: item.ingredientsText,
        nutrition: item.nutrition || null,
        source: "manual",
      })
    );
    setSlots(next);
    setError("");
    runCompare(next);
  };

  const handleSwapFirstTwo = () => {
    if (slots.length < 2) return;
    const next = [...slots];
    [next[0], next[1]] = [next[1], next[0]];
    setSlots(next);
    if (comparisonData) runCompare(next);
  };

  const handleClearAll = () => {
    setSlots([createEmptySlot("Product A"), createEmptySlot("Product B")]);
    setComparisonData(null);
    setError("");
    if (onClearIncoming) onClearIncoming();
  };

  const activeNutMatrix =
    nutMode === "serving"
      ? comparisonData?.nutritionComparison?.perServingComparison
      : comparisonData?.nutritionComparison?.per100Comparison;

  return (
    <div className="compare-items-wrapper">
      {/* Header Banner */}
      <div className="surface-card intro-banner">
        <div className="intro-icon-box">
          <ScaleIcon className="intro-icon" />
        </div>
        <div className="intro-text">
          <h2 className="intro-title">Product Comparison</h2>
          <p className="intro-body">
            Compare 2 to 4 packaged food products across declared nutrition (per 100g/ml &amp; per serving), ingredient order &amp; overlap, additives &amp; allergens, and statutory regulatory frameworks.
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

      {/* Product Selector Slots (2 to 4) */}
      <div className="surface-card">
        <div className="compare-inputs-grid">
          {slots.map((slot, idx) => (
            <ItemSlotCard
              key={slot.slotId}
              label={String.fromCharCode(65 + idx)}
              slot={slot}
              canRemove={slots.length > 2}
              onRemove={() => handleRemoveSlot(idx)}
              onUpdate={(patch) => updateSlot(idx, patch)}
              onBarcodeLookup={(code) => handleSlotBarcode(idx, code)}
              onOcrUpload={(file) => handleSlotOcr(idx, file)}
            />
          ))}
        </div>

        {error && <div className="toast-error">{error}</div>}

        <div className="action-row compare-actions-bar">
          <button
            type="button"
            className="btn btn-glow-primary"
            onClick={() => runCompare()}
            disabled={comparing}
          >
            <ScanIcon className="btn-icon" />
            <span>{comparing ? "Comparing Products..." : `Compare ${slots.length} Products`}</span>
          </button>

          {slots.length < MAX_SLOTS && (
            <button type="button" className="btn btn-outline btn-sm" onClick={handleAddSlot}>
              + Add Product ({String.fromCharCode(65 + slots.length)})
            </button>
          )}

          <button type="button" className="btn btn-outline btn-sm" onClick={handleSwapFirstTwo}>
            Swap A ↔ B
          </button>

          <button type="button" className="btn btn-ghost" onClick={handleClearAll}>
            Clear All
          </button>
        </div>
      </div>

      {/* Comparison Results */}
      {comparisonData && (
        <div className="cmp-results-stack">
          {/* Product Overview Cards */}
          <div className="cmp-overview-grid">
            {comparisonData.products.map((prod, idx) => (
              <div key={prod.id} className="surface-card cmp-overview-card">
                <div className="cmp-overview-top">
                  <span
                    className="cmp-slot-dot"
                    style={{ background: CHART_COLORS[idx % CHART_COLORS.length] }}
                  >
                    {prod.slotLabel}
                  </span>
                  {renderVerdictPill(prod.euCompliance)}
                </div>
                <h4 className="cmp-overview-name">{prod.name}</h4>
                <p className="cmp-overview-meta">
                  {prod.brand ? `${prod.brand} · ` : ""}
                  {prod.servingSize ? `Serve: ${prod.servingSize} · ` : ""}
                  {prod.source === "open_food_facts"
                    ? "Open Food Facts"
                    : prod.source === "ocr"
                    ? prod.verified
                      ? "OCR (Verified)"
                      : "OCR (Unverified)"
                    : "Manual"}
                </p>
                <div className="cmp-overview-stats">
                  <span className="fi-cat-pill">{prod.flaggedAdditivesCount} Additives</span>
                  <span className="fi-cat-pill">{prod.sugarCount} Sugars</span>
                  <span className="fi-cat-pill">
                    NOVA {prod.processingIndicator?.group}
                    {prod.processingIndicator?.isProvisional ? " (Prov.)" : ""}
                  </span>
                </div>
              </div>
            ))}
          </div>

          {/* Section 4: Intelligent Objective Comparison Summary */}
          <section className="surface-card fi-panel" aria-label="Comparison Summary">
            <div className="cmp-summary-banner-v2">
              <span className="fi-kicker">INTELLIGENT COMPARISON SUMMARY</span>
              <p className="cmp-summary-headline-v2">{comparisonData.summary.headline}</p>
              {comparisonData.summary.missingDataNotes?.length > 0 && (
                <div className="verify-warnings-box">
                  {comparisonData.summary.missingDataNotes.map((note, idx) => (
                    <p key={idx} className="verify-warning-line">
                      • Missing data: {note}
                    </p>
                  ))}
                </div>
              )}
              <p className="nutrition-footnote">
                {comparisonData.summary.neutralityDisclaimer}
              </p>
            </div>

            {/* 4 Dimension Tabs */}
            <div className="fi-tablist" role="tablist" aria-label="Comparison Dimensions">
              {RESULT_TABS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={activeSection === t.id}
                  className={`fi-tab-btn ${activeSection === t.id ? "active" : ""}`}
                  onClick={() => setActiveSection(t.id)}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {/* SECTION 1: NUTRITION COMPARISON */}
            {activeSection === "nutrition" && (
              <div className="fi-pane">
                <div className="fi-nut-toolbar">
                  <div className="ocr-layout-toggle" role="group" aria-label="Nutrition Basis">
                    <button
                      type="button"
                      className={`ocr-toggle-btn ${nutMode === "base" ? "active" : ""}`}
                      onClick={() => setNutMode("base")}
                    >
                      Per 100g/ml
                    </button>
                    <button
                      type="button"
                      className={`ocr-toggle-btn ${nutMode === "serving" ? "active" : ""}`}
                      onClick={() => setNutMode("serving")}
                    >
                      Per Serving
                    </button>
                  </div>
                </div>

                {!activeNutMatrix?.available ? (
                  <div className="fi-empty-box">
                    <p className="fi-empty-copy">{activeNutMatrix?.limitation}</p>
                  </div>
                ) : (
                  <>
                    {/* Grouped Visual Bar Chart */}
                    <div className="fi-chart-card">
                      <span className="parsed-block-label">
                        Visual Comparison ({nutMode === "serving" ? "Per Serving" : `Per ${activeNutMatrix.basis}`})
                      </span>
                      <div className="cmp-grouped-chart">
                        {CHART_KEYS.map((ck) => {
                          const row = activeNutMatrix.rows.find((r) => r.key === ck.key);
                          if (!row || !row.values.some((v) => v.value !== null)) return null;
                          const maxVal = Math.max(
                            ...row.values.map((v) => (typeof v.value === "number" ? v.value : 0)),
                            1
                          );
                          return (
                            <div key={ck.key} className="cmp-chart-group">
                              <span className="cmp-chart-label">{ck.label}</span>
                              <div className="cmp-chart-bars">
                                {row.values.map((v, i) => (
                                  <div key={v.productId} className="cmp-chart-bar-line">
                                    <span
                                      className="cmp-chart-key"
                                      style={{ color: CHART_COLORS[i % CHART_COLORS.length] }}
                                    >
                                      {comparisonData.products[i]?.slotLabel}
                                    </span>
                                    <div className="fi-bar-track">
                                      <div
                                        className="fi-bar-fill"
                                        style={{
                                          width: v.value !== null ? `${Math.max(2, (v.value / maxVal) * 100)}%` : "0%",
                                          background: CHART_COLORS[i % CHART_COLORS.length],
                                        }}
                                      />
                                    </div>
                                    <span className="cmp-chart-val">
                                      {v.value !== null ? `${v.value} ${v.unit}` : "N/D"}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Side-by-Side Nutrition Table */}
                    <div className="nutrition-facts-table-wrap">
                      <table className="nutrition-facts-table">
                        <thead>
                          <tr>
                            <th>Nutrient</th>
                            {comparisonData.products.map((p) => (
                              <th key={p.id}>
                                {p.slotLabel}: {p.name}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {activeNutMatrix.rows.map((row) => (
                            <tr key={row.key}>
                              <td className="nut-label-cell">{row.label}</td>
                              {row.values.map((v, i) => (
                                <td key={v.productId}>
                                  {v.value !== null ? (
                                    <div className="cmp-nut-cell">
                                      <strong>
                                        {v.value} {v.unit}
                                      </strong>
                                      {i > 0 && v.deltaFromFirst !== null && (
                                        <span className="cmp-delta-tag">
                                          {v.deltaFromFirst > 0 ? `+${v.deltaFromFirst}` : v.deltaFromFirst}
                                          {v.percentDiffFromFirst !== null
                                            ? ` (${v.percentDiffFromFirst > 0 ? "+" : ""}${v.percentDiffFromFirst}%)`
                                            : ""}
                                        </span>
                                      )}
                                    </div>
                                  ) : (
                                    <span className="nut-not-declared">Not declared</span>
                                  )}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
              </div>
            )}

            {/* SECTION 2: INGREDIENT COMPARISON */}
            {activeSection === "ingredients" && (
              <div className="fi-pane">
                {comparisonData.ingredientComparison.allIdentical ? (
                  <div className="fi-empty-box">
                    <p className="fi-empty-title">Identical Ingredient Declarations</p>
                    <p className="fi-empty-copy">
                      All compared products list the exact same ingredients in the same sequence.
                    </p>
                  </div>
                ) : (
                  <>
                    <div className="verify-sub-box">
                      <span className="parsed-block-label">
                        Shared Across All ({comparisonData.ingredientComparison.sharedByAll.length})
                      </span>
                      {comparisonData.ingredientComparison.sharedByAll.length > 0 ? (
                        <div className="order-chips-row">
                          {comparisonData.ingredientComparison.sharedByAll.map((ing) => (
                            <span key={ing.key} className="order-chip">
                              {ing.name}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span className="subtle-dash">No exact shared ingredient entries</span>
                      )}
                    </div>

                    <div className="fi-cards-grid">
                      {comparisonData.ingredientComparison.uniqueByProduct.map((u) => (
                        <div key={u.productId} className="fi-info-card">
                          <span className="parsed-block-label">Unique to {u.productName}</span>
                          {u.uniqueIngredients.length > 0 ? (
                            <div className="order-chips-row">
                              {u.uniqueIngredients.map((ing) => (
                                <span key={ing.key} className="additive-chip-warn">
                                  #{ing.order} {ing.name}
                                </span>
                              ))}
                            </div>
                          ) : (
                            <span className="subtle-dash">None</span>
                          )}
                        </div>
                      ))}
                    </div>

                    {comparisonData.ingredientComparison.orderDifferences.length > 0 && (
                      <div className="nutrition-facts-table-wrap">
                        <span className="parsed-block-label" style={{ display: "block", marginBottom: "0.4rem" }}>
                          Ingredient Order Differences
                        </span>
                        <table className="nutrition-facts-table">
                          <thead>
                            <tr>
                              <th>Ingredient</th>
                              <th>Position by Product</th>
                            </tr>
                          </thead>
                          <tbody>
                            {comparisonData.ingredientComparison.orderDifferences.map((od) => (
                              <tr key={od.key}>
                                <td className="nut-label-cell">{od.name}</td>
                                <td>
                                  {od.positions.map((pos) => (
                                    <span key={pos.productId} className="order-chip" style={{ marginRight: "0.35rem" }}>
                                      {pos.productName}: <strong>#{pos.order}</strong>
                                    </span>
                                  ))}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </>
                )}

                {/* Sugar Sources per Product */}
                <div className="fi-cards-grid">
                  {comparisonData.ingredientComparison.sugarSourcesByProduct.map((sp) => (
                    <div key={sp.productId} className="fi-info-card">
                      <div className="fi-info-head">
                        <span className="fi-info-name">{sp.productName} — Sugars</span>
                        <span className="fi-cat-pill">
                          {sp.detectedCount} source{sp.detectedCount === 1 ? "" : "s"}
                        </span>
                      </div>
                      {sp.sources.length > 0 ? (
                        <div className="order-chips-row">
                          {sp.sources.map((s, idx) => (
                            <span key={idx} className="trigger-pill">
                              {s.matchedAlias || s.canonicalName}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span className="subtle-dash">No caloric sugar aliases detected</span>
                      )}
                    </div>
                  ))}
                </div>

                <p className="order-disclaimer">
                  {comparisonData.ingredientComparison.orderDisclaimer}
                </p>
              </div>
            )}

            {/* SECTION 3: ADDITIVES & ALLERGENS */}
            {activeSection === "additives" && (
              <div className="fi-pane">
                {comparisonData.additiveRegulatoryComparison.allAdditives.length === 0 ? (
                  <div className="fi-empty-box">
                    <p className="fi-empty-title">No flagged additives detected across products</p>
                  </div>
                ) : (
                  <div className="nutrition-facts-table-wrap">
                    <table className="nutrition-facts-table">
                      <thead>
                        <tr>
                          <th>Additive &amp; Purpose</th>
                          {comparisonData.products.map((p) => (
                            <th key={p.id}>{p.slotLabel}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {comparisonData.additiveRegulatoryComparison.allAdditives.map((add) => (
                          <tr key={add.id}>
                            <td>
                              <div className="cmp-add-cell">
                                <strong>{add.name}</strong>{" "}
                                <span className="fi-code-inline">{add.code}</span>
                                <span className="fi-info-meta">{add.commonPurpose}</span>
                              </div>
                            </td>
                            {comparisonData.products.map((p) => (
                              <td key={p.id}>
                                {add.presentIn.includes(p.id) ? (
                                  <span className="extract-status-pill status-uncertain">Present</span>
                                ) : (
                                  <span className="subtle-dash">—</span>
                                )}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                <div className="fi-cards-grid">
                  {comparisonData.ingredientComparison.allergensByProduct.map((ap) => (
                    <div key={ap.productId} className="fi-info-card">
                      <span className="fi-info-name">{ap.productName} — Allergens</span>
                      {ap.declared.length > 0 && (
                        <div className="order-chips-row">
                          {ap.declared.map((a) => (
                            <span key={a.id} className="fi-risk-tag risk-high">
                              Declared: {a.name}
                            </span>
                          ))}
                        </div>
                      )}
                      {ap.possibleIngredientMatches.length > 0 && (
                        <div className="order-chips-row">
                          {ap.possibleIngredientMatches.map((a) => (
                            <span key={a.id} className="fi-risk-tag risk-moderate">
                              Possible: {a.name}
                            </span>
                          ))}
                        </div>
                      )}
                      {ap.declared.length === 0 && ap.possibleIngredientMatches.length === 0 && (
                        <span className="subtle-dash">No allergen terms detected (verify pack)</span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* SECTION 4: REGULATORY COMPARISON */}
            {activeSection === "regulatory" && (
              <div className="fi-pane">
                <div className="nutrition-facts-table-wrap">
                  <table className="nutrition-facts-table">
                    <thead>
                      <tr>
                        <th>Additive</th>
                        <th>FSSAI (India)</th>
                        <th>EFSA (EU)</th>
                        <th>US FDA</th>
                      </tr>
                    </thead>
                    <tbody>
                      {comparisonData.additiveRegulatoryComparison.allAdditives.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="nut-not-declared">
                            No flagged additives requiring statutory citations across the compared items.
                          </td>
                        </tr>
                      ) : (
                        comparisonData.additiveRegulatoryComparison.allAdditives.map((add) => (
                          <tr key={add.id}>
                            <td>
                              <strong>{add.name}</strong>
                              <div className="fi-code-inline">{add.code}</div>
                            </td>
                            <td>
                              <strong>{add.regulatoryLinks.fssai.status}</strong>
                              <div className="fi-info-meta">{add.regulatoryLinks.fssai.citation}</div>
                            </td>
                            <td>
                              <strong>{add.regulatoryLinks.eu.status}</strong>
                              <div className="fi-info-meta">{add.regulatoryLinks.eu.citation}</div>
                            </td>
                            <td>
                              <strong>{add.regulatoryLinks.fda.status}</strong>
                              <div className="fi-info-meta">{add.regulatoryLinks.fda.citation}</div>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>

                {onInspectInScanner && (
                  <div className="order-chips-row">
                    {comparisonData.products.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        className="btn btn-outline btn-sm"
                        onClick={() => onInspectInScanner(p.ingredientsText)}
                      >
                        <span>Inspect {p.slotLabel}: {p.name}</span>
                        <ArrowUpRight className="btn-inline-icon" />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
