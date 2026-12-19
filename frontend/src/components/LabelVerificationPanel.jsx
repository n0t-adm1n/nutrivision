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

const SOURCE_LABELS = {
  ocr: "Photo OCR",
  open_food_facts: "Open Food Facts",
  manual: "Manual entry",
  sample: "Sample label",
};

const BASIS_LABELS = {
  "100g": "Per 100 g",
  "100ml": "Per 100 ml",
  serving: "Per serving",
  unknown: "Unspecified",
};

const DIETARY_OPTIONS = [
  { value: "unknown", label: "Unknown / not declared" },
  { value: "vegetarian", label: "Vegetarian" },
  { value: "non_vegetarian", label: "Non-vegetarian" },
  { value: "vegan", label: "Vegan" },
];

const STATUS_LABEL_MAP = {
  extracted: "Extracted",
  edited: "Edited",
  uncertain: "Check value",
  missing: "Missing",
};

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
  onConfirmAndAnalyze,
  analyzing,
  onBackToInput,
  error,
}) {
  const [isEditing, setIsEditing] = useState(false);
  const [showRawOcr, setShowRawOcr] = useState(false);

  if (!product) return null;

  const source = product.source || "manual";
  const isOcr = source === "ocr";
  const counts = getCompletenessCounts(product);
  const fields = product.nutrition?.fields || {};
  const rawIngredients = product.ingredients?.rawText || "";
  const ingredientsList = product.ingredients?.items || [];
  const allergens = product.ingredients?.declaredAllergens || [];
  const dietaryStatus = product.ingredients?.dietaryIndicator?.status || "unknown";
  const warnings = product.verification?.warnings || [];
  const basis = product.nutrition?.basis || "unknown";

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
        valuesPer100g: null,
      },
    });
  };

  const hasOriginalOcr =
    product.originalOcrText &&
    (product.originalOcrText.full ||
      product.originalOcrText.ingredients ||
      product.originalOcrText.nutrition);

  const metaParts = [
    product.brand || null,
    product.barcode || null,
    product.countryOfOrigin || null,
    product.servingSize ? `Serving: ${product.servingSize}` : null,
    BASIS_LABELS[basis] || basis,
  ].filter(Boolean);

  return (
    <section className="lv-panel" aria-label="Label Verification">
      {/* Header with Single-Click Edit Toggle */}
      <div className="lv-header">
        <div>
          <span className="lv-eyebrow">
            {SOURCE_LABELS[source] || source}
            {isOcr && typeof product.verification?.confidence === "number"
              ? ` · ${product.verification.confidence}% OCR confidence`
              : ""}
            {` · ${counts.ready}/${NUTRITION_ROWS.length + 1} ready`}
            {counts.uncertain > 0 ? ` · ${counts.uncertain} to check` : ""}
          </span>
          <h2 className="lv-title">
            {isEditing ? "Edit label details" : product.productName || "Verify label information"}
          </h2>
          {!isEditing && metaParts.length > 0 && (
            <p className="lv-meta-line">{metaParts.join(" · ")}</p>
          )}
        </div>

        <div className="lv-header-actions">
          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={() => setIsEditing((v) => !v)}
          >
            {isEditing ? "Done editing" : "Edit"}
          </button>
          <button type="button" className="sr-link-btn" onClick={onBackToInput}>
            Change input
          </button>
        </div>
      </div>

      {/* Important OCR / Extraction Warning */}
      {warnings.length > 0 && (
        <div className="lv-warning-note">
          {warnings[0]}
          {warnings.length > 1 && ` (+${warnings.length - 1} more note${warnings.length > 2 ? "s" : ""})`}
        </div>
      )}

      {/* UNIFIED REVIEW VIEW (Single Tab — Everything Scannable at Once) */}
      {!isEditing && (
        <div className="lv-review-stack">
          {/* Ingredients Summary Block */}
          <div className="lv-review-block">
            <div className="lv-review-block-head">
              <h3 className="lv-block-title">Ingredients</h3>
              <span className="lv-block-meta">
                {ingredientsList.length > 0
                  ? `${ingredientsList.length} item${ingredientsList.length === 1 ? "" : "s"}`
                  : rawIngredients.trim()
                  ? "Unparsed text"
                  : "Missing"}
              </span>
            </div>

            {rawIngredients.trim() ? (
              <p className="lv-review-text">{rawIngredients}</p>
            ) : (
              <p className="sr-muted-line">
                No ingredients detected.{" "}
                <button
                  type="button"
                  className="sr-learn-more-btn"
                  onClick={() => setIsEditing(true)}
                >
                  Add ingredients
                </button>
              </p>
            )}

            {(allergens.length > 0 || dietaryStatus !== "unknown") && (
              <p className="lv-review-sub">
                {allergens.length > 0 ? `Allergens: ${allergens.join(", ")}` : ""}
                {allergens.length > 0 && dietaryStatus !== "unknown" ? " · " : ""}
                {dietaryStatus !== "unknown"
                  ? `Indicator: ${DIETARY_OPTIONS.find((o) => o.value === dietaryStatus)?.label}`
                  : ""}
              </p>
            )}
          </div>

          {/* Nutrition Summary Block (Clean 2-Column List) */}
          <div className="lv-review-block">
            <div className="lv-review-block-head">
              <h3 className="lv-block-title">Nutrition facts</h3>
              <span className="lv-block-meta">{BASIS_LABELS[basis] || basis}</span>
            </div>

            <div className="lv-review-nut-grid">
              {NUTRITION_ROWS.map((row) => {
                const field = fields[row.key] || {
                  value: null,
                  unit: row.defaultUnit,
                  status: "missing",
                };
                const status = getFieldStatus(field);
                const hasVal =
                  field.value !== null && field.value !== undefined && field.value !== "";

                return (
                  <div key={row.key} className="lv-review-nut-item">
                    <span className="lv-review-nut-label">
                      {row.label}
                      {status === "uncertain" && (
                        <span className="lv-status-text uncertain"> · Check</span>
                      )}
                      {status === "edited" && (
                        <span className="lv-status-text edited"> · Edited</span>
                      )}
                    </span>
                    <span className={`lv-review-nut-val ${hasVal ? "" : "missing"}`}>
                      {hasVal ? `${field.value} ${field.unit || row.defaultUnit}` : "Not declared"}
                    </span>
                  </div>
                );
              })}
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
                <span>{showRawOcr ? "Hide original OCR text" : "View original OCR text"}</span>
                {showRawOcr ? (
                  <ChevronUp className="sr-chevron-sm" />
                ) : (
                  <ChevronDown className="sr-chevron-sm" />
                )}
              </button>
              {showRawOcr && (
                <pre className="raw-ocr-pre lv-raw-pre">
                  {product.originalOcrText.full ||
                    [product.originalOcrText.ingredients, product.originalOcrText.nutrition]
                      .filter(Boolean)
                      .join("\n\n")}
                </pre>
              )}
            </div>
          )}
        </div>
      )}

      {/* FULL EDIT MODE (Edit Everything in One Clean Scrollable Form) */}
      {isEditing && (
        <div className="lv-review-stack">
          <div className="lv-review-block">
            <h3 className="lv-block-title">Product info</h3>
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
                  value={basis}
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

          <div className="lv-review-block">
            <div className="lv-step-head-inline">
              <h3 className="lv-block-title">Ingredients</h3>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={onReparseIngredients}
                disabled={reparsing || !rawIngredients.trim()}
              >
                {reparsing ? "Refreshing..." : "Refresh parsed list"}
              </button>
            </div>
            <textarea
              rows={3}
              className="editor-textarea"
              value={rawIngredients}
              onChange={(e) => updateIngredientsText(e.target.value)}
              placeholder="Type or paste the declared ingredients list..."
              spellCheck={false}
              autoCorrect="off"
              autoCapitalize="off"
            />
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
          </div>

          <div className="lv-review-block">
            <h3 className="lv-block-title">Nutrition facts</h3>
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
                        {STATUS_LABEL_MAP[status]}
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
        </div>
      )}

      {!rawIngredients.trim() && (
        <div className="toast-error">
          Ingredient declaration is required before running analysis.
        </div>
      )}
      {error && <div className="toast-error">{error}</div>}

      {/* Confirm & Analyze Footer */}
      <div className="lv-footer lv-footer-end">
        <button
          type="button"
          className="btn btn-glow-primary"
          onClick={onConfirmAndAnalyze}
          disabled={analyzing || !rawIngredients.trim()}
        >
          <ScanIcon className="btn-icon" />
          <span>{analyzing ? "Analyzing..." : "Confirm & analyze"}</span>
        </button>
      </div>
    </section>
  );
}
