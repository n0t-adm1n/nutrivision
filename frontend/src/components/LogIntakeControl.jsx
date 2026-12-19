import { useState } from "react";
import { createIntakeLog } from "../services/api";

const NUTRIENT_KEYS = [
  "energy",
  "totalFat",
  "saturatedFat",
  "transFat",
  "carbohydrates",
  "totalSugars",
  "addedSugars",
  "protein",
  "sodium",
];

const PREVIEW_FIELDS = [
  { key: "energy", label: "Energy", unit: "kcal" },
  { key: "addedSugars", label: "Added sugars", unit: "g" },
  { key: "sodium", label: "Sodium", unit: "mg" },
  { key: "protein", label: "Protein", unit: "g" },
];

const SERVING_PRESETS = [0.5, 1, 2];
const AMOUNT_PRESETS = [25, 50, 100];

function round2(value) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function normalizeUnit(unit) {
  if (!unit || typeof unit !== "string") return null;
  const cleaned = unit.trim().toLowerCase();

  if (
    cleaned === "g" ||
    cleaned === "gm" ||
    cleaned === "gms" ||
    cleaned === "gram" ||
    cleaned === "grams" ||
    /^(?:per\s*)?100\s*(?:g|gm|gms|grams?)$/.test(cleaned)
  ) {
    return "g";
  }

  if (
    cleaned === "ml" ||
    cleaned === "millilitre" ||
    cleaned === "millilitres" ||
    cleaned === "milliliter" ||
    cleaned === "milliliters" ||
    /^(?:per\s*)?100\s*(?:ml|millilit(?:re|er)s?)$/.test(cleaned)
  ) {
    return "ml";
  }

  return null;
}

function parseServingSize(servingSize) {
  if (!servingSize) return { value: null, unit: null };

  if (typeof servingSize === "object") {
    const num = Number(servingSize.value);
    const unit = normalizeUnit(servingSize.unit);
    if (Number.isFinite(num) && num > 0 && unit) {
      return { value: round2(num), unit };
    }
    return { value: null, unit: null };
  }

  if (typeof servingSize === "string") {
    const match = servingSize.match(
      /(\d+(?:[.,]\d+)?)\s*(g|gm|gms|grams?|ml|millilit(?:re|er)s?)\b/i
    );
    if (!match) return { value: null, unit: null };
    const num = Number(match[1].replace(",", "."));
    const unit = normalizeUnit(match[2]);
    if (Number.isFinite(num) && num > 0 && unit) {
      return { value: round2(num), unit };
    }
  }

  return { value: null, unit: null };
}

// Preserves explicit 0 as 0 and keeps missing/uncertain values strictly null.
function extractNumericValue(raw) {
  if (raw === null || raw === undefined || raw === "") return null;

  if (typeof raw === "object") {
    if (raw.status === "missing" || raw.status === "uncertain") {
      return null;
    }
    const candidate = raw.value;
    if (candidate === null || candidate === undefined || candidate === "") {
      return null;
    }
    const num = Number(candidate);
    if (!Number.isFinite(num) || num < 0) return null;
    return num;
  }

  const num = Number(raw);
  if (!Number.isFinite(num) || num < 0) return null;
  return num;
}

function readNutrientsFromSource(source) {
  if (!source || typeof source !== "object") return null;

  const extracted = {};
  let foundCount = 0;

  for (const key of NUTRIENT_KEYS) {
    const raw =
      source[key] !== undefined
        ? source[key]
        : key === "energy" && source.energyKcal !== undefined
        ? source.energyKcal
        : null;
    const val = extractNumericValue(raw);
    extracted[key] = val;
    if (val !== null) {
      foundCount += 1;
    }
  }

  return foundCount > 0 ? extracted : null;
}

function createEmptyNutrients() {
  const empty = {};
  for (const key of NUTRIENT_KEYS) {
    empty[key] = null;
  }
  return empty;
}

function extractPer100Nutrients(product, nutritionAnalysis) {
  // Prefer nutrition.fields first so edits made on LabelVerificationPanel stay authoritative.
  const candidates = [
    product?.nutrition?.fields,
    product?.nutrition?.valuesPer100g,
    product?.nutrition?.per100,
    nutritionAnalysis?.per100,
    product?.nutrition,
  ];

  for (const source of candidates) {
    const parsed = readNutrientsFromSource(source);
    if (parsed) {
      return parsed;
    }
  }

  return createEmptyNutrients();
}

function resolveBasisUnit(product, nutritionAnalysis) {
  const candidates = [
    product?.nutrition?.basis,
    product?.nutrition?.basisUnit,
    product?.nutrition?.per100?.basisUnit,
    product?.nutrition?.unit,
    nutritionAnalysis?.basis,
    nutritionAnalysis?.basisUnit,
    nutritionAnalysis?.basis?.unit,
  ];

  for (const candidate of candidates) {
    const normalized = normalizeUnit(candidate);
    if (normalized) return normalized;
  }

  return null;
}

function resolveServingSize(product, nutritionAnalysis) {
  const candidates = [
    product?.servingSize,
    product?.nutrition?.servingSize,
    nutritionAnalysis?.servingSize,
  ];

  for (const candidate of candidates) {
    const parsed = parseServingSize(candidate);
    if (parsed.value && parsed.unit) {
      return parsed;
    }
  }

  return { value: null, unit: null };
}

function resolveNovaInfo(analysis, ingredientIntelligence) {
  const processing =
    ingredientIntelligence?.processingIndicator ||
    analysis?.processingIndicator ||
    analysis?.nova ||
    null;

  const rawGroup =
    processing?.novaGroup ??
    processing?.group ??
    analysis?.novaGroup ??
    null;
  const groupNum =
    rawGroup !== null && rawGroup !== undefined ? Number(rawGroup) : null;
  const novaGroup =
    Number.isInteger(groupNum) && groupNum >= 1 && groupNum <= 4
      ? groupNum
      : null;

  const provisionalFlag =
    processing?.isProvisional ??
    processing?.provisional ??
    (typeof processing?.confidence === "string"
      ? processing.confidence.toUpperCase() === "PROVISIONAL"
      : true);

  return {
    novaGroup,
    novaProvisional: Boolean(provisionalFlag),
  };
}

function formatPreviewValue(value, unit) {
  if (value === null || value === undefined) return "Not declared";
  const rounded = round2(value);
  const formatted = Number.isInteger(rounded)
    ? String(rounded)
    : String(Number(rounded.toFixed(2)));
  return `${formatted} ${unit}`;
}

export default function LogIntakeControl({
  product = null,
  analysis = null,
  nutritionAnalysis = null,
  ingredientIntelligence = null,
  user = null,
  onOpenAuth,
  onOpenDailyLog,
  onLogged,
}) {
  const resolvedNutritionAnalysis =
    nutritionAnalysis || analysis?.nutritionAnalysis || null;
  const resolvedIngredientIntel =
    ingredientIntelligence || analysis?.ingredientIntelligence || null;

  const per100 = extractPer100Nutrients(product, resolvedNutritionAnalysis);
  const basisUnit = resolveBasisUnit(product, resolvedNutritionAnalysis);
  const serving = resolveServingSize(product, resolvedNutritionAnalysis);

  const hasUnitMismatchForServing = Boolean(
    serving.value && serving.unit && basisUnit && serving.unit !== basisUnit
  );
  const canUseServings = Boolean(
    serving.value && serving.unit && !hasUnitMismatchForServing
  );

  const allowedModes = [];
  if (canUseServings) allowedModes.push("servings");
  if (!basisUnit || basisUnit === "g") allowedModes.push("amount_g");
  if (!basisUnit || basisUnit === "ml") allowedModes.push("amount_ml");

  const defaultMode = allowedModes[0] || "amount_g";

  const [selectedMode, setSelectedMode] = useState(defaultMode);
  const [quantityInput, setQuantityInput] = useState(
    defaultMode === "servings" ? "1" : "100"
  );
  const [customName, setCustomName] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [savedLog, setSavedLog] = useState(null);

  const effectiveMode = allowedModes.includes(selectedMode)
    ? selectedMode
    : defaultMode;

  const detectedProductName = String(
    product?.productName || product?.identity?.productName || ""
  ).trim();
  const resolvedProductName = detectedProductName || customName.trim();

  const quantityNum = Number(quantityInput);
  const isQuantityValid = Number.isFinite(quantityNum) && quantityNum > 0;

  let scaleFactor = null;
  if (isQuantityValid) {
    if (effectiveMode === "servings" && serving.value) {
      scaleFactor = (serving.value * quantityNum) / 100;
    } else if (effectiveMode === "amount_g" || effectiveMode === "amount_ml") {
      scaleFactor = quantityNum / 100;
    }
  }

  function handleModeSelect(nextMode) {
    if (nextMode === effectiveMode) return;
    setSelectedMode(nextMode);
    setQuantityInput(nextMode === "servings" ? "1" : "100");
    setError("");
    setSavedLog(null);
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");

    if (!user) {
      onOpenAuth?.("login");
      return;
    }

    if (!resolvedProductName) {
      setError("Please enter a product name before logging.");
      return;
    }

    if (!isQuantityValid) {
      setError("Please enter a positive portion quantity.");
      return;
    }

    const { novaGroup, novaProvisional } = resolveNovaInfo(
      analysis,
      resolvedIngredientIntel
    );

    const additives =
      analysis?.detectedAdditives ||
      resolvedIngredientIntel?.additives ||
      product?.ingredients?.additivesFound ||
      [];
    const hiddenSugars =
      analysis?.hiddenSugars ||
      resolvedIngredientIntel?.sugarSources?.detected ||
      product?.ingredients?.sugarSourcesFound ||
      [];
    const regulatoryStatusLabel =
      analysis?.statusLabel ||
      analysis?.regulatorySummary?.statusLabel ||
      null;

    const payload = {
      productName: resolvedProductName.slice(0, 200),
      brand: product?.brand || product?.identity?.brand || null,
      barcode: product?.barcode || product?.identity?.barcode || null,
      countryOfOrigin:
        product?.countryOfOrigin || product?.identity?.countryOfOrigin || null,
      source: product?.source || "manual",
      verifiedByUser: product?.verification?.verified !== false,
      basisUnit,
      servingSize:
        serving.value && serving.unit
          ? { value: serving.value, unit: serving.unit }
          : null,
      intakeMode: effectiveMode,
      quantityConsumed: round2(quantityNum),
      nutritionPer100: per100,
      novaGroup,
      novaProvisional,
      regulatoryStatusLabel,
      additiveCount: Array.isArray(additives) ? additives.length : 0,
      hiddenSugarCount: Array.isArray(hiddenSugars) ? hiddenSugars.length : 0,
      analysisSnapshot: {
        regulatoryStatusLabel,
        novaGroup,
        novaProvisional,
        additives: Array.isArray(additives)
          ? additives
              .map((item) => item?.code || item?.name || String(item))
              .slice(0, 40)
          : [],
        hiddenSugars: Array.isArray(hiddenSugars)
          ? hiddenSugars
              .map((item) => item?.canonicalName || item?.name || String(item))
              .slice(0, 25)
          : [],
        declaredAllergens: product?.ingredients?.declaredAllergens || [],
        capturedAt: new Date().toISOString(),
      },
    };

    setSubmitting(true);
    try {
      const response = await createIntakeLog(payload);
      setSavedLog(response.log || { ok: true });
      onLogged?.(response.log);
    } catch (err) {
      setError(
        err?.response?.data?.error ||
          err?.message ||
          "Could not save this item to your daily intake log."
      );
    } finally {
      setSubmitting(false);
    }
  }

  const presets = effectiveMode === "servings" ? SERVING_PRESETS : AMOUNT_PRESETS;
  const unitSuffix =
    effectiveMode === "servings"
      ? Number(quantityNum) === 1
        ? "serving"
        : "servings"
      : effectiveMode === "amount_ml"
      ? "ml"
      : "g";

  return (
    <section className="nv-log-control" aria-labelledby="nv-log-control-title">
      <div className="nv-log-control-head">
        <div>
          <h3 id="nv-log-control-title" className="nv-log-control-title">
            Log to today&apos;s intake
          </h3>
          <p className="nv-log-control-subtitle">
            Record the portion you ate to track declared nutrients against India FSSAI 2020 daily reference limits.
          </p>
        </div>
      </div>

      {!user ? (
        <div className="nv-log-guest-row">
          <p className="nv-log-guest-text">
            Sign in to save this product to your daily intake log. Scanning and analysis remain available without an account.
          </p>
          <div className="nv-log-guest-actions">
            <button
              type="button"
              className="nv-log-primary-btn"
              onClick={() => onOpenAuth?.("login")}
            >
              Sign in to log
            </button>
            <button
              type="button"
              className="nv-log-text-btn"
              onClick={() => onOpenAuth?.("register")}
            >
              Create account
            </button>
          </div>
        </div>
      ) : savedLog ? (
        <div className="nv-log-success" role="status">
          <p className="nv-log-success-text">
            Logged <strong>{resolvedProductName}</strong> ({quantityInput} {unitSuffix}) to today&apos;s intake.
          </p>
          <div className="nv-log-success-actions">
            {onOpenDailyLog && (
              <button
                type="button"
                className="nv-log-primary-btn"
                onClick={onOpenDailyLog}
              >
                View Daily Log
              </button>
            )}
            <button
              type="button"
              className="nv-log-text-btn"
              onClick={() => {
                setSavedLog(null);
                setError("");
              }}
            >
              Log another portion
            </button>
          </div>
        </div>
      ) : (
        <form className="nv-log-form" onSubmit={handleSubmit} noValidate>
          {!detectedProductName && (
            <label className="nv-log-name-field">
              <span>Product name</span>
              <input
                type="text"
                placeholder="e.g., Salted Potato Chips"
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
                disabled={submitting}
                maxLength={200}
                required
              />
            </label>
          )}

          {hasUnitMismatchForServing && (
            <p className="nv-log-unit-note">
              Per-serving logging is disabled because nutrition values are declared per 100 {basisUnit} while the serving size is in {serving.unit}. Log directly in {basisUnit} instead.
            </p>
          )}

          <div className="nv-log-controls-row">
            <div
              className="nv-log-mode-group"
              role="group"
              aria-label="Portion unit mode"
            >
              {allowedModes.includes("servings") && (
                <button
                  type="button"
                  className={`nv-log-mode-btn ${
                    effectiveMode === "servings" ? "is-active" : ""
                  }`}
                  onClick={() => handleModeSelect("servings")}
                  disabled={submitting}
                >
                  Servings ({serving.value} {serving.unit})
                </button>
              )}
              {allowedModes.includes("amount_g") && (
                <button
                  type="button"
                  className={`nv-log-mode-btn ${
                    effectiveMode === "amount_g" ? "is-active" : ""
                  }`}
                  onClick={() => handleModeSelect("amount_g")}
                  disabled={submitting}
                >
                  Grams (g)
                </button>
              )}
              {allowedModes.includes("amount_ml") && (
                <button
                  type="button"
                  className={`nv-log-mode-btn ${
                    effectiveMode === "amount_ml" ? "is-active" : ""
                  }`}
                  onClick={() => handleModeSelect("amount_ml")}
                  disabled={submitting}
                >
                  Millilitres (ml)
                </button>
              )}
            </div>

            <div className="nv-log-qty-wrap">
              <input
                type="number"
                inputMode="decimal"
                min="0.01"
                step="any"
                className="nv-log-qty-input"
                aria-label={`Quantity in ${unitSuffix}`}
                value={quantityInput}
                onChange={(e) => {
                  setQuantityInput(e.target.value);
                  setError("");
                }}
                disabled={submitting}
                required
              />
              <span className="nv-log-qty-unit">{unitSuffix}</span>
            </div>

            <button
              type="submit"
              className="nv-log-primary-btn"
              disabled={submitting || !isQuantityValid}
            >
              {submitting ? "Logging..." : "Log to today"}
            </button>
          </div>

          <div className="nv-log-presets" aria-label="Quick portion presets">
            {presets.map((preset) => (
              <button
                key={preset}
                type="button"
                className="nv-log-preset-btn"
                onClick={() => {
                  setQuantityInput(String(preset));
                  setError("");
                }}
                disabled={submitting}
              >
                {preset}{" "}
                {effectiveMode === "servings"
                  ? preset === 1
                    ? "serving"
                    : "servings"
                  : unitSuffix}
              </button>
            ))}
          </div>

          {scaleFactor !== null && (
            <div
              className="nv-log-preview"
              aria-label="Estimated nutrients for this portion"
            >
              {PREVIEW_FIELDS.map(({ key, label, unit }) => {
                const baseVal = per100[key];
                const scaledVal = baseVal === null ? null : baseVal * scaleFactor;
                return (
                  <span key={key} className="nv-log-preview-item">
                    <span className="nv-log-preview-label">{label}:</span>{" "}
                    <strong className={scaledVal === null ? "is-undeclared" : ""}>
                      {formatPreviewValue(scaledVal, unit)}
                    </strong>
                  </span>
                );
              })}
            </div>
          )}

          {error && (
            <p className="nv-log-error" role="alert">
              {error}
            </p>
          )}
        </form>
      )}
    </section>
  );
}