import { useState } from "react";
import { ScanIcon, ChevronDown, ChevronUp, AlertTriangle, CheckCircle2 } from "./Icons";

const NUTRITION_ROWS = [
  { key: "energy", label: "Energy", units: ["kcal", "kJ"], defaultUnit: "kcal" },
  { key: "totalFat", label: "Total Fat", units: ["g"], defaultUnit: "g" },
  { key: "saturatedFat", label: "Saturated Fat", units: ["g"], defaultUnit: "g" },
  { key: "transFat", label: "Trans Fat", units: ["g"], defaultUnit: "g" },
  { key: "carbohydrates", label: "Carbohydrates", units: ["g"], defaultUnit: "g" },
  { key: "totalSugars", label: "Total Sugars", units: ["g"], defaultUnit: "g" },
  { key: "addedSugars", label: "Added Sugars", units: ["g"], defaultUnit: "g" },
  { key: "protein", label: "Protein", units: ["g"], defaultUnit: "g" },
  { key: "sodium", label: "Sodium", units: ["mg", "g"], defaultUnit: "mg" },
];

const SOURCE_LABELS = {
  ocr: "OCR Extracted",
  open_food_facts: "Open Food Facts",
  manual: "Manual Entry",
  sample: "Sample Preset",
};

const DIETARY_OPTIONS = [
  { value: "unknown", label: "Unknown / Not Declared" },
  { value: "vegetarian", label: "Vegetarian" },
  { value: "non_vegetarian", label: "Non-Vegetarian" },
  { value: "vegan", label: "Vegan" },
];

function getFieldStatus(field) {
  if (!field) return "missing";
  if (field.status === "uncertain") return "uncertain";
  if (field.value !== null && field.value !== undefined && field.value !== "") {
    return "extracted";
  }
  return "missing";
}

function getCompletenessCounts(product) {
  const fields = product?.nutrition?.fields || {};
  let extracted = 0;
  let uncertain = 0;
  let missing = 0;

  if (product?.ingredients?.rawText?.trim()) extracted += 1;
  else missing += 1;

  for (const row of NUTRITION_ROWS) {
    const st = getFieldStatus(fields[row.key]);
    if (st === "extracted") extracted += 1;
    else if (st === "uncertain") uncertain += 1;
    else missing += 1;
  }

  return { extracted, uncertain, missing };
}

export default function LabelVerificationPanel({
  product,
  onChangeProduct,
  onReparseIngredients,
  reparsing,
  confirmed,
  onChangeConfirmed,
  onConfirmAndAnalyze,
  analyzing,
  onBackToInput,
  error,
}) {
  const [showRawOcr, setShowRawOcr] = useState(false);

  if (!product) return null;

  const source = product.source || "manual";
  const isOcr = source === "ocr";
  const counts = getCompletenessCounts(product);
  const fields = product.nutrition?.fields || {};
  const ingredientsList = product.ingredients?.items || [];
  const additiveCodes = product.ingredients?.additivesFound || [];
  const sugarSources = product.ingredients?.sugarSourcesFound || [];
  const allergens = product.ingredients?.declaredAllergens || [];
  const dietaryStatus = product.ingredients?.dietaryIndicator?.status || "unknown";
  const warnings = product.verification?.warnings || [];

  const updateTopField = (key, value) => {
    onChangeProduct({
      ...product,
      [key]: value,
    });
  };

  const updateIngredientsText = (rawText) => {
    onChangeProduct({
      ...product,
      ingredients: {
        ...product.ingredients,
        rawText,
      },
    });
  };

  const updateAllergensText = (value) => {
    const list = value
      .split(/[\n,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    onChangeProduct({
      ...product,
      ingredients: {
        ...product.ingredients,
        declaredAllergens: list,
      },
    });
  };

  const updateDietaryIndicator = (status) => {
    onChangeProduct({
      ...product,
      ingredients: {
        ...product.ingredients,
        dietaryIndicator: {
          ...product.ingredients?.dietaryIndicator,
          status,
        },
      },
    });
  };

  const updateNutritionMeta = (key, value) => {
    onChangeProduct({
      ...product,
      ...(key === "servingSize" ? { servingSize: value } : {}),
      nutrition: {
        ...product.nutrition,
        [key]: value,
      },
    });
  };

  const updateNutritionField = (fieldKey, patch) => {
    const current = fields[fieldKey] || {
      value: null,
      unit: NUTRITION_ROWS.find((r) => r.key === fieldKey)?.defaultUnit || "g",
      status: "missing",
      rawMatch: null,
      note: null,
    };

    const nextField = { ...current, ...patch };
    if ("value" in patch) {
      if (patch.value === "" || patch.value === null || patch.value === undefined) {
        nextField.value = null;
        nextField.status = "missing";
      } else {
        const parsed = Number(patch.value);
        nextField.value = Number.isFinite(parsed) ? parsed : patch.value;
        nextField.status = Number.isFinite(parsed) ? "extracted" : "uncertain";
      }
      nextField.note = null;
    }

    const nextFields = { ...fields, [fieldKey]: nextField };
    const hasAny = NUTRITION_ROWS.some(
      (r) => nextFields[r.key] && nextFields[r.key].value !== null && nextFields[r.key].value !== ""
    );

    onChangeProduct({
      ...product,
      nutrition: {
        ...product.nutrition,
        available: hasAny,
        fields: nextFields,
        valuesPer100g: null, // Recomputed cleanly from verified fields before analysis
      },
    });
  };

  const hasOriginalOcr =
    product.originalOcrText &&
    (product.originalOcrText.full ||
      product.originalOcrText.ingredients ||
      product.originalOcrText.nutrition);

  return (
    <section className="surface-card verification-panel" aria-label="Label Verification Screen">
      {/* Verification Header */}
      <div className="verify-header-row">
        <div>
          <div className="verify-kicker-row">
            <span className="verify-source-pill">{SOURCE_LABELS[source] || source}</span>
            {isOcr && typeof product.verification?.confidence === "number" && (
              <span
                className={`quality-pill level-${String(
                  product.verification.confidenceLevel || "LOW"
                ).toLowerCase()}`}
              >
                OCR Quality: {product.verification.confidence}% ({product.verification.confidenceLevel})
              </span>
            )}
            <span className={`verify-state-pill ${confirmed ? "verified" : "pending"}`}>
              {confirmed ? (
                <>
                  <CheckCircle2 className="verify-pill-icon" />
                  <span>User Verified</span>
                </>
              ) : (
                <>
                  <AlertTriangle className="verify-pill-icon" />
                  <span>Needs Verification</span>
                </>
              )}
            </span>
          </div>
          <h2 className="verify-title">Review &amp; Verify Extracted Label</h2>
          <p className="verify-subtitle">
            Check every ingredient and nutrition number against the physical pack before running regulatory analysis. Blank values stay <strong>Missing</strong> and are never treated as zero.
          </p>
        </div>

        <button type="button" className="btn btn-outline btn-sm" onClick={onBackToInput}>
          Change Input
        </button>
      </div>

      {/* Extraction Completeness Strip */}
      <div className="completeness-strip">
        <span className="completeness-chip extracted">
          {counts.extracted} Extracted
        </span>
        <span className="completeness-chip uncertain">
          {counts.uncertain} Uncertain
        </span>
        <span className="completeness-chip missing">
          {counts.missing} Missing
        </span>
      </div>

      {/* Warnings from OCR or Parser */}
      {warnings.length > 0 && (
        <div className="verify-warnings-box">
          {warnings.map((w, idx) => (
            <p key={idx} className="verify-warning-line">
              • {w}
            </p>
          ))}
        </div>
      )}

      {/* Collapsible Original OCR Text */}
      {hasOriginalOcr && (
        <div className="raw-ocr-drawer">
          <button
            type="button"
            className="raw-ocr-toggle"
            onClick={() => setShowRawOcr((v) => !v)}
            aria-expanded={showRawOcr}
          >
            <span>{showRawOcr ? "Hide Original OCR Text" : "Show Original OCR Text (for verification)"}</span>
            {showRawOcr ? <ChevronUp className="chevron-icon" /> : <ChevronDown className="chevron-icon" />}
          </button>
          {showRawOcr && (
            <div className="raw-ocr-body">
              {product.originalOcrText.full && (
                <div>
                  <span className="raw-ocr-label">Full Label OCR</span>
                  <pre className="raw-ocr-pre">{product.originalOcrText.full}</pre>
                </div>
              )}
              {product.originalOcrText.ingredients && (
                <div>
                  <span className="raw-ocr-label">Ingredients OCR</span>
                  <pre className="raw-ocr-pre">{product.originalOcrText.ingredients}</pre>
                </div>
              )}
              {product.originalOcrText.nutrition && (
                <div>
                  <span className="raw-ocr-label">Nutrition Facts OCR</span>
                  <pre className="raw-ocr-pre">{product.originalOcrText.nutrition}</pre>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Product Identity Metadata */}
      <div className="verify-section-card">
        <h3 className="verify-section-title">Product Metadata</h3>
        <div className="verify-meta-grid">
          <div className="verify-field">
            <label htmlFor="v-name">Product Name</label>
            <input
              id="v-name"
              type="text"
              className="slot-text-input"
              value={product.productName || ""}
              onChange={(e) => updateTopField("productName", e.target.value)}
              placeholder="e.g., Potato Chips Classic"
            />
          </div>
          <div className="verify-field">
            <label htmlFor="v-brand">Brand</label>
            <input
              id="v-brand"
              type="text"
              className="slot-text-input"
              value={product.brand || ""}
              onChange={(e) => updateTopField("brand", e.target.value)}
              placeholder="e.g., Lay's"
            />
          </div>
          <div className="verify-field">
            <label htmlFor="v-barcode">Barcode (EAN/UPC)</label>
            <input
              id="v-barcode"
              type="text"
              className="slot-text-input"
              value={product.barcode || ""}
              onChange={(e) => updateTopField("barcode", e.target.value)}
              placeholder="Optional"
            />
          </div>
          <div className="verify-field">
            <label htmlFor="v-country">Country of Origin</label>
            <input
              id="v-country"
              type="text"
              className="slot-text-input"
              value={product.countryOfOrigin || ""}
              onChange={(e) => updateTopField("countryOfOrigin", e.target.value)}
              placeholder="e.g., India"
            />
          </div>
          <div className="verify-field">
            <label htmlFor="v-serving">Serving Size</label>
            <input
              id="v-serving"
              type="text"
              className="slot-text-input"
              value={product.servingSize || ""}
              onChange={(e) => updateNutritionMeta("servingSize", e.target.value)}
              placeholder="e.g., 30 g"
            />
          </div>
          <div className="verify-field">
            <label htmlFor="v-basis">Nutrition Values Basis</label>
            <select
              id="v-basis"
              className="slot-text-input"
              value={product.nutrition?.basis || "unknown"}
              onChange={(e) => updateNutritionMeta("basis", e.target.value)}
            >
              <option value="100g">Per 100g</option>
              <option value="100ml">Per 100ml</option>
              <option value="serving">Per Serving</option>
              <option value="unknown">Unspecified</option>
            </select>
          </div>
        </div>
      </div>

      {/* Section A: Ingredient Declaration */}
      <div className="verify-section-card">
        <div className="verify-section-header">
          <div>
            <h3 className="verify-section-title">A. Ingredient Declaration</h3>
            <p className="verify-section-desc">
              Edit typos in ingredient names or INS/E-numbers below, then refresh structured extraction if needed.
            </p>
          </div>
          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={onReparseIngredients}
            disabled={reparsing || !product.ingredients?.rawText?.trim()}
          >
            {reparsing ? "Updating..." : "Refresh Structure"}
          </button>
        </div>

        <textarea
          rows={3}
          className="editor-textarea"
          value={product.ingredients?.rawText || ""}
          onChange={(e) => updateIngredientsText(e.target.value)}
          placeholder="Paste or type the declared ingredients list..."
          spellCheck={false}
          autoCorrect="off"
          autoCapitalize="off"
        />

        {ingredientsList.length > 0 && (
          <div className="parsed-order-block">
            <span className="parsed-block-label">
              Declared Order ({ingredientsList.length} item{ingredientsList.length === 1 ? "" : "s"})
            </span>
            <div className="order-chips-row">
              {ingredientsList.map((item) => (
                <span key={`${item.order}-${item.raw}`} className="order-chip">
                  <strong>#{item.order}</strong> {item.raw}
                </span>
              ))}
            </div>
            <p className="order-disclaimer">
              Order reflects packaging sequence only — actual quantities or concentrations are never inferred.
            </p>
          </div>
        )}

        <div className="verify-ing-subgrid">
          <div className="verify-sub-box">
            <span className="parsed-block-label">Detected Additives / INS-E Identifiers</span>
            {additiveCodes.length > 0 ? (
              <div className="order-chips-row">
                {additiveCodes.map((a) => (
                  <span key={a.id || a.code} className="additive-chip-neutral">
                    {a.code} · {a.name}
                  </span>
                ))}
              </div>
            ) : (
              <span className="subtle-dash">None detected</span>
            )}
          </div>

          <div className="verify-sub-box">
            <span className="parsed-block-label">Detected Sugar Sources / Sweeteners</span>
            {sugarSources.length > 0 ? (
              <div className="order-chips-row">
                {sugarSources.map((s, idx) => (
                  <span key={`${s.canonicalName}-${idx}`} className="trigger-pill">
                    {s.matchedAlias || s.canonicalName}
                  </span>
                ))}
              </div>
            ) : (
              <span className="subtle-dash">None detected</span>
            )}
          </div>

          <div className="verify-field">
            <label htmlFor="v-allergens">Declared Allergens (comma-separated)</label>
            <input
              id="v-allergens"
              type="text"
              className="slot-text-input"
              value={allergens.join(", ")}
              onChange={(e) => updateAllergensText(e.target.value)}
              placeholder="e.g., Contains milk, soy, wheat"
            />
          </div>

          <div className="verify-field">
            <label htmlFor="v-dietary">Veg / Non-Veg Indicator (explicit only)</label>
            <select
              id="v-dietary"
              className="slot-text-input"
              value={dietaryStatus}
              onChange={(e) => updateDietaryIndicator(e.target.value)}
            >
              {DIETARY_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Section B: Nutrition Facts */}
      <div className="verify-section-card">
        <div className="verify-section-header">
          <div>
            <h3 className="verify-section-title">B. Nutrition Facts</h3>
            <p className="verify-section-desc">
              Leave blank if not printed on the pack. Enter <code>0</code> only when zero is explicitly declared.
            </p>
          </div>
        </div>

        <div className="verify-nutrition-grid">
          {NUTRITION_ROWS.map((row) => {
            const field = fields[row.key] || {
              value: null,
              unit: row.defaultUnit,
              status: "missing",
              rawMatch: null,
              note: null,
            };
            const status = getFieldStatus(field);
            const displayVal =
              field.value === null || field.value === undefined ? "" : String(field.value);

            return (
              <div key={row.key} className={`verify-nut-row status-${status}`}>
                <div className="verify-nut-top">
                  <label htmlFor={`nut-${row.key}`} className="verify-nut-label">
                    {row.label}
                  </label>
                  <span className={`extract-status-pill status-${status}`}>
                    {status === "extracted"
                      ? "Extracted"
                      : status === "uncertain"
                      ? "Uncertain"
                      : "Missing"}
                  </span>
                </div>

                <div className="verify-nut-controls">
                  <input
                    id={`nut-${row.key}`}
                    type="number"
                    step="any"
                    min="0"
                    className="slot-text-input verify-nut-input"
                    value={displayVal}
                    onChange={(e) => updateNutritionField(row.key, { value: e.target.value })}
                    placeholder="Not declared"
                  />
                  {row.units.length > 1 ? (
                    <select
                      className="slot-text-input verify-unit-select"
                      value={field.unit || row.defaultUnit}
                      onChange={(e) => updateNutritionField(row.key, { unit: e.target.value })}
                      aria-label={`${row.label} unit`}
                    >
                      {row.units.map((u) => (
                        <option key={u} value={u}>
                          {u}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span className="verify-unit-static">{row.defaultUnit}</span>
                  )}
                </div>

                {field.note && <p className="verify-nut-note">{field.note}</p>}
              </div>
            );
          })}
        </div>
      </div>

      {error && <div className="toast-error">{error}</div>}

      {/* Explicit Confirmation Gate */}
      <div className="verify-confirm-footer">
        <label className="ocr-verify-checkbox">
          <input
            type="checkbox"
            checked={confirmed}
            onChange={(e) => onChangeConfirmed(e.target.checked)}
          />
          <span>
            I have reviewed the ingredients and nutrition values against the physical food label.
          </span>
        </label>

        <div className="verify-footer-actions">
          <button
            type="button"
            className="btn btn-glow-primary"
            onClick={onConfirmAndAnalyze}
            disabled={analyzing || !product.ingredients?.rawText?.trim()}
          >
            <ScanIcon className="btn-icon" />
            <span>
              {analyzing
                ? "Analyzing..."
                : confirmed
                ? "Confirm & Analyze Label"
                : "Analyze (Unverified)"}
            </span>
          </button>
        </div>
      </div>
    </section>
  );
}
