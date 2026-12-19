import { useState } from "react";
import { ScanIcon, ChevronDown, ChevronUp } from "./Icons";

const NUTRITION_ROWS = [
  { key: "energy", label: "Energy", units: ["kcal", "kJ"], defaultUnit: "kcal" },
  { key: "totalFat", label: "Total fat", units: ["g"], defaultUnit: "g" },
  { key: "saturatedFat", label: "Saturated fat", units: ["g"], defaultUnit: "g" },
  { key: "transFat", label: "Trans fat", units: ["g"], defaultUnit: "g" },
  { key: "carbohydrates", label: "Carbohydrates", units: ["g"], defaultUnit: "g" },
  { key: "totalSugars", label: "Total sugars", units: ["g"], defaultUnit: "g" },
  { key: "addedSugars", label: "Added sugars", units: ["g"], defaultUnit: "g" },
  { key: "protein", label: "Protein", units: ["g"], defaultUnit: "g" },
  { key: "sodium", label: "Sodium", units: ["mg", "g"], defaultUnit: "mg" },
];

const STEPS = [
  { id: 1, label: "Product info" },
  { id: 2, label: "Ingredients" },
  { id: 3, label: "Nutrition facts" },
  { id: 4, label: "Review & confirm" },
];

const SOURCE_LABELS = {
  ocr: "Photo OCR",
  open_food_facts: "Open Food Facts",
  manual: "Manual entry",
  sample: "Sample label",
};

const DIETARY_OPTIONS = [
  { value: "unknown", label: "Unknown / not declared" },
  { value: "vegetarian", label: "Vegetarian" },
  { value: "non_vegetarian", label: "Non-vegetarian" },
  { value: "vegan", label: "Vegan" },
];

function getFieldStatus(field) {
  if (!field) return "missing";
  if (field.status === "edited") return "edited";
  if (field.status === "uncertain") return "uncertain";
  if (field.value !== null && field.value !== undefined && field.value !== "") {
    return "extracted";
  }
  return "missing";
}

function getCompletenessCounts(product) {
  const fields = product?.nutrition?.fields || {};
  let ready = 0;
  let uncertain = 0;
  let missing = 0;

  if (product?.ingredients?.rawText?.trim()) ready += 1;
  else missing += 1;

  for (const row of NUTRITION_ROWS) {
    const st = getFieldStatus(fields[row.key]);
    if (st === "extracted" || st === "edited") ready += 1;
    else if (st === "uncertain") uncertain += 1;
    else missing += 1;
  }

  return { ready, uncertain, missing };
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
  const [step, setStep] = useState(1);
  const [showRawOcr, setShowRawOcr] = useState(false);

  if (!product) return null;

  const source = product.source || "manual";
  const isOcr = source === "ocr";
  const counts = getCompletenessCounts(product);
  const fields = product.nutrition?.fields || {};
  const ingredientsList = product.ingredients?.items || [];
  const allergens = product.ingredients?.declaredAllergens || [];
  const dietaryStatus = product.ingredients?.dietaryIndicator?.status || "unknown";
  const warnings = product.verification?.warnings || [];

  const updateTopField = (key, value) => {
    onChangeProduct({ ...product, [key]: value });
  };

  const updateIngredientsText = (rawText) => {
    onChangeProduct({
      ...product,
      ingredients: { ...product.ingredients, rawText },
    });
  };

  const updateAllergensText = (value) => {
    const list = value
      .split(/[\n,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    onChangeProduct({
      ...product,
      ingredients: { ...product.ingredients, declaredAllergens: list },
    });
  };

  const updateDietaryIndicator = (status) => {
    onChangeProduct({
      ...product,
      ingredients: {
        ...product.ingredients,
        dietaryIndicator: { ...product.ingredients?.dietaryIndicator, status },
      },
    });
  };

  const updateNutritionMeta = (key, value) => {
    onChangeProduct({
      ...product,
      ...(key === "servingSize" ? { servingSize: value } : {}),
      nutrition: { ...product.nutrition, [key]: value },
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
        nextField.status = Number.isFinite(parsed) ? "edited" : "uncertain";
      }
      nextField.note = null;
    } else if ("unit" in patch && nextField.value !== null) {
      nextField.status = "edited";
    }

    const nextFields = { ...fields, [fieldKey]: nextField };
    const hasAny = NUTRITION_ROWS.some(
      (r) =>
        nextFields[r.key] &&
        nextFields[r.key].value !== null &&
        nextFields[r.key].value !== ""
    );

    onChangeProduct({
      ...product,
      nutrition: {
        ...product.nutrition,
        available: hasAny,
        fields: nextFields,
        valuesPer100g: null, // Recomputed cleanly from reviewed fields
      },
    });
  };

  const hasOriginalOcr =
    product.originalOcrText &&
    (product.originalOcrText.full ||
      product.originalOcrText.ingredients ||
      product.originalOcrText.nutrition);

  const statusLabelMap = {
    extracted: "Extracted",
    edited: "Edited",
    uncertain: "Check value",
    missing: "Missing",
  };

  return (
    <section className="lv-panel" aria-label="Label Verification">
      {/* Compact Header */}
      <div className="lv-header">
        <div>
          <span className="lv-eyebrow">
            {SOURCE_LABELS[source] || source}
            {isOcr && typeof product.verification?.confidence === "number"
              ? ` · ${product.verification.confidence}% OCR confidence`
              : ""}
          </span>
          <h2 className="lv-title">Verify label information</h2>
        </div>
        <button type="button" className="sr-link-btn" onClick={onBackToInput}>
          Change input
        </button>
      </div>

      {/* 4-Step Navigation */}
      <nav className="lv-steps" aria-label="Verification steps">
        {STEPS.map((s) => (
          <button
            key={s.id}
            type="button"
            className={`lv-step-btn ${step === s.id ? "active" : ""}`}
            onClick={() => setStep(s.id)}
            aria-current={step === s.id ? "step" : undefined}
          >
            <span className="lv-step-num">{s.id}</span>
            <span className="lv-step-label">{s.label}</span>
          </button>
        ))}
      </nav>

      {/* Surface Important Validation Warnings */}
      {warnings.length > 0 && (
        <div className="lv-warning-note">
          {warnings[0]}
          {warnings.length > 1 && ` (+${warnings.length - 1} more note${warnings.length > 2 ? "s" : ""})`}
        </div>
      )}

      {/* Step 1: Product Info */}
      {step === 1 && (
        <div className="lv-step-body">
          <p className="lv-step-desc">
            Confirm basic product details and the nutrition basis declared on the package.
          </p>

          <div className="lv-form-grid">
            <div className="verify-field">
              <label htmlFor="v-name">Product name</label>
              <input
                id="v-name"
                type="text"
                className="slot-text-input"
                value={product.productName || ""}
                onChange={(e) => updateTopField("productName", e.target.value)}
                placeholder="e.g., Classic Salted Chips"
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
                placeholder="e.g., Brand name"
              />
            </div>

            <div className="verify-field">
              <label htmlFor="v-barcode">Barcode (optional)</label>
              <input
                id="v-barcode"
                type="text"
                className="slot-text-input"
                value={product.barcode || ""}
                onChange={(e) => updateTopField("barcode", e.target.value)}
                placeholder="8–13 digit EAN/UPC"
              />
            </div>

            <div className="verify-field">
              <label htmlFor="v-country">Country of origin (optional)</label>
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
              <label htmlFor="v-serving">Serving size (optional)</label>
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
              <label htmlFor="v-basis">Nutrition values declared per</label>
              <select
                id="v-basis"
                className="slot-text-input"
                value={product.nutrition?.basis || "unknown"}
                onChange={(e) => updateNutritionMeta("basis", e.target.value)}
              >
                <option value="100g">Per 100 g</option>
                <option value="100ml">Per 100 ml</option>
                <option value="serving">Per serving</option>
                <option value="unknown">Unspecified</option>
              </select>
            </div>
          </div>
        </div>
      )}

      {/* Step 2: Ingredients */}
      {step === 2 && (
        <div className="lv-step-body">
          <div className="lv-step-head-inline">
            <p className="lv-step-desc">
              Correct any OCR typos in ingredient names or INS/E-numbers as printed on the pack.
            </p>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={onReparseIngredients}
              disabled={reparsing || !product.ingredients?.rawText?.trim()}
            >
              {reparsing ? "Refreshing..." : "Refresh parsed list"}
            </button>
          </div>

          <textarea
            rows={4}
            className="editor-textarea"
            value={product.ingredients?.rawText || ""}
            onChange={(e) => updateIngredientsText(e.target.value)}
            placeholder="Type or paste the declared ingredients list..."
            spellCheck={false}
            autoCorrect="off"
            autoCapitalize="off"
          />

          {ingredientsList.length > 0 && (
            <p className="sr-footnote">
              Parsed {ingredientsList.length} ingredient{ingredientsList.length === 1 ? "" : "s"} in packaging order. Order does not indicate exact quantity.
            </p>
          )}

          <div className="lv-form-grid">
            <div className="verify-field">
              <label htmlFor="v-allergens">Declared allergens (comma-separated)</label>
              <input
                id="v-allergens"
                type="text"
                className="slot-text-input"
                value={allergens.join(", ")}
                onChange={(e) => updateAllergensText(e.target.value)}
                placeholder="e.g., Contains milk, wheat"
              />
            </div>

            <div className="verify-field">
              <label htmlFor="v-dietary">Veg / non-veg indicator (explicit only)</label>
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

          {hasOriginalOcr && (
            <div>
              <button
                type="button"
                className="sr-text-toggle"
                onClick={() => setShowRawOcr((v) => !v)}
                aria-expanded={showRawOcr}
              >
                <span>{showRawOcr ? "Hide original OCR text" : "Compare with original OCR text"}</span>
                {showRawOcr ? (
                  <ChevronUp className="sr-chevron-sm" />
                ) : (
                  <ChevronDown className="sr-chevron-sm" />
                )}
              </button>
              {showRawOcr && (
                <pre className="raw-ocr-pre lv-raw-pre">
                  {product.originalOcrText.ingredients || product.originalOcrText.full}
                </pre>
              )}
            </div>
          )}
        </div>
      )}

      {/* Step 3: Nutrition Facts */}
      {step === 3 && (
        <div className="lv-step-body">
          <p className="lv-step-desc">
            Leave blank if not printed on the pack. Enter <code>0</code> only when zero is explicitly declared.
          </p>

          <div className="lv-nut-list">
            {NUTRITION_ROWS.map((row) => {
              const field = fields[row.key] || {
                value: null,
                unit: row.defaultUnit,
                status: "missing",
                note: null,
              };
              const status = getFieldStatus(field);
              const displayVal =
                field.value === null || field.value === undefined ? "" : String(field.value);

              return (
                <div key={row.key} className="lv-nut-row">
                  <div className="lv-nut-label-col">
                    <label htmlFor={`nut-${row.key}`} className="lv-nut-name">
                      {row.label}
                    </label>
                    <span className={`lv-status-text ${status}`}>
                      {statusLabelMap[status]}
                    </span>
                    {field.note && <span className="lv-nut-note">{field.note}</span>}
                  </div>

                  <div className="lv-nut-input-col">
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
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Step 4: Review & Confirm */}
      {step === 4 && (
        <div className="lv-step-body">
          <p className="lv-step-desc">
            Review the summary below before running the analysis.
          </p>

          <dl className="sr-tech-dl">
            <div>
              <dt>Product</dt>
              <dd>{product.productName || "Unnamed product"}</dd>
            </div>
            <div>
              <dt>Fields ready</dt>
              <dd>{counts.ready} of {NUTRITION_ROWS.length + 1}</dd>
            </div>
            <div>
              <dt>Needs check / uncertain</dt>
              <dd>{counts.uncertain}</dd>
            </div>
            <div>
              <dt>Missing (kept blank)</dt>
              <dd>{counts.missing}</dd>
            </div>
          </dl>

          {!product.ingredients?.rawText?.trim() && (
            <div className="toast-error">
              Ingredient declaration is required before running analysis. Go back to Step 2 to add it.
            </div>
          )}

          <label className="lv-confirm-check">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(e) => onChangeConfirmed(e.target.checked)}
            />
            <span>
              I have reviewed the ingredients and nutrition values against the physical food label.
            </span>
          </label>
        </div>
      )}

      {error && <div className="toast-error">{error}</div>}

      {/* Step Footer Controls */}
      <div className="lv-footer">
        <div className="lv-footer-left">
          {step > 1 && (
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => setStep((s) => Math.max(1, s - 1))}
            >
              ← Back
            </button>
          )}
        </div>

        <div className="lv-footer-right">
          {step < 4 ? (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => setStep((s) => Math.min(4, s + 1))}
            >
              Continue →
            </button>
          ) : (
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
                  ? "Confirm & analyze label"
                  : "Analyze without confirming"}
              </span>
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
