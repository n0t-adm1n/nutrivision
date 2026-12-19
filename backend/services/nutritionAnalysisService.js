/**
 * Module 1: Nutrition Analysis Engine (Phase 3)
 * Analyzes nutritional values declared on packaged food labels.
 *
 * Key guarantees:
 * - Calculates per-serving values ONLY when basis is 100g/100ml AND serving size units are compatible.
 * - Uses ONE consistent daily reference standard (FSSAI Labelling & Display Regulations 2020 / ICMR-NIN 2000 kcal Adult RDA).
 * - Never mixes reference standards across jurisdictions.
 * - Never treats missing values as zero or derives added sugars from total sugars.
 * - Explains limitations whenever data is missing or units are incompatible.
 */

const {
  NUTRITION_FIELD_DEFS,
  createEmptyNutritionFields,
  fieldsToNumericMap,
} = require("./nutritionParserService");

const NUTRIMENT_KEYS = [
  { field: "energyKcal", offKey: "energy-kcal", unit: "kcal" },
  { field: "energyKj", offKey: "energy-kj", unit: "kJ" },
  { field: "fat", offKey: "fat", unit: "g" },
  { field: "saturatedFat", offKey: "saturated-fat", unit: "g" },
  { field: "transFat", offKey: "trans-fat", unit: "g" },
  { field: "carbohydrates", offKey: "carbohydrates", unit: "g" },
  { field: "sugars", offKey: "sugars", unit: "g" },
  { field: "addedSugars", offKey: "added-sugars", unit: "g" },
  { field: "fiber", offKey: "fiber", unit: "g" },
  { field: "proteins", offKey: "proteins", unit: "g" },
  { field: "salt", offKey: "salt", unit: "g" },
  { field: "sodium", offKey: "sodium", unit: "g" },
];

// Single consistent jurisdiction reference: India FSSAI (Labelling and Display) Regulations, 2020
// (Based on 2,000 kcal/day average adult reference diet; no mixing with EU RI or US DV)
const REFERENCE_STANDARD = {
  jurisdiction: "India",
  standard: "FSSAI (Labelling and Display) Regulations, 2020 — 2,000 kcal Adult RDA",
  basisNote:
    "Daily Reference % uses a single consistent Indian FSSAI/ICMR-NIN standard and is never mixed with EU or US daily values.",
  limits: {
    energy: { value: 2000, unit: "kcal", label: "2,000 kcal" },
    totalFat: { value: 67, unit: "g", label: "67 g" },
    saturatedFat: { value: 22, unit: "g", label: "22 g" },
    transFat: { value: 2, unit: "g", label: "2 g" },
    addedSugars: { value: 50, unit: "g", label: "50 g" },
    sodium: { value: 2000, unit: "mg", label: "2,000 mg" },
  },
};

function roundVal(num, decimals = 2) {
  const factor = 10 ** decimals;
  return Math.round(num * factor) / factor;
}

function toFiniteNumber(value) {
  if (value === null || value === undefined || value === "") return null;
  const num = Number(value);
  return Number.isFinite(num) ? roundVal(num, 3) : null;
}

function extractUnitMap(nutriments, suffix) {
  const result = {};
  let foundAny = false;

  for (const { field, offKey } of NUTRIMENT_KEYS) {
    const val = toFiniteNumber(nutriments[`${offKey}${suffix}`]);
    if (val !== null) {
      result[field] = val;
      foundAny = true;
    } else {
      result[field] = null;
    }
  }

  return foundAny ? result : null;
}

/**
 * Builds the standardized 9-field Phase 2/3 `fields` map from Open Food Facts numeric values.
 */
function buildFieldsFromOffMap(valuesMap) {
  const fields = createEmptyNutritionFields();
  if (!valuesMap) return fields;

  const setField = (key, value, unit) => {
    if (value !== null && value !== undefined) {
      fields[key] = {
        value,
        unit,
        status: "extracted",
        rawMatch: `${value} ${unit}`,
        note: null,
      };
    }
  };

  if (valuesMap.energyKcal !== null) {
    setField("energy", valuesMap.energyKcal, "kcal");
    if (valuesMap.energyKj !== null) {
      fields.energy.note = `Also declared: ${valuesMap.energyKj} kJ`;
      fields.energyKj = {
        value: valuesMap.energyKj,
        unit: "kJ",
        status: "extracted",
        rawMatch: `${valuesMap.energyKj} kJ`,
      };
    }
  } else if (valuesMap.energyKj !== null) {
    setField("energy", valuesMap.energyKj, "kJ");
    fields.energyKj = {
      value: valuesMap.energyKj,
      unit: "kJ",
      status: "extracted",
      rawMatch: `${valuesMap.energyKj} kJ`,
    };
  }

  setField("totalFat", valuesMap.fat, "g");
  setField("saturatedFat", valuesMap.saturatedFat, "g");
  setField("transFat", valuesMap.transFat, "g");
  setField("carbohydrates", valuesMap.carbohydrates, "g");
  setField("totalSugars", valuesMap.sugars, "g");
  setField("addedSugars", valuesMap.addedSugars, "g");
  setField("protein", valuesMap.proteins, "g");

  if (valuesMap.sodium !== null) {
    const sodiumMg = roundVal(valuesMap.sodium * 1000, 2);
    setField("sodium", sodiumMg, "mg");
    fields.sodium.note = `OFF source: ${valuesMap.sodium} g`;
  }

  return fields;
}

/**
 * Extracts normalized nutrition data from an Open Food Facts v2 product object.
 */
function extractOffNutriments(offProduct) {
  const nutriments = offProduct && offProduct.nutriments;
  const nutriScore = (offProduct?.nutriscore_grade || "").toUpperCase() || null;
  const offNovaGroup = toFiniteNumber(offProduct?.nova_group);
  const servingSize = offProduct?.serving_size || null;
  const basis = offProduct?.nutrition_data_per || "100g";

  if (!nutriments || typeof nutriments !== "object") {
    const emptyFields = createEmptyNutritionFields();
    return {
      available: false,
      basis: "unknown",
      servingSize,
      nutriScore,
      offNovaGroup,
      fields: emptyFields,
      extractedFields: [],
      missingFields: NUTRITION_FIELD_DEFS.map((d) => d.key),
      uncertainFields: [],
      valuesPer100g: null,
      valuesPerServing: null,
      multiColumnDetected: false,
      warnings: ["No declared nutrition values found in Open Food Facts for this barcode."],
    };
  }

  const valuesPer100g = extractUnitMap(nutriments, "_100g");
  const valuesPerServing = extractUnitMap(nutriments, "_serving");
  const sourceMap = valuesPer100g || valuesPerServing;
  const fields = buildFieldsFromOffMap(sourceMap);

  const extractedFields = NUTRITION_FIELD_DEFS.filter(
    (d) => fields[d.key].status === "extracted"
  ).map((d) => d.key);
  const missingFields = NUTRITION_FIELD_DEFS.filter(
    (d) => fields[d.key].status === "missing"
  ).map((d) => d.key);

  return {
    available: Boolean(valuesPer100g || valuesPerServing),
    basis: valuesPer100g ? "100g" : valuesPerServing ? "serving" : basis,
    servingSize,
    nutriScore,
    offNovaGroup,
    fields,
    extractedFields,
    missingFields,
    uncertainFields: [],
    valuesPer100g,
    valuesPerServing,
    multiColumnDetected: false,
    warnings: [],
  };
}

/**
 * Parses a serving size declaration like "30 g", "250ml", "2 biscuits (25 g)", "0.5 l".
 */
function parseServingSize(servingSizeStr) {
  if (!servingSizeStr || typeof servingSizeStr !== "string") return null;

  // Prefer gram/ml inside parentheses when given e.g. "2 biscuits (25 g)"
  const parenMatch = servingSizeStr.match(/\(\s*(\d+(?:\.\d+)?)\s*(gms?|g|ml|l)\s*\)/i);
  const directMatch = servingSizeStr.match(/(\d+(?:\.\d+)?)\s*(gms?|g|ml|l)\b/i);
  const match = parenMatch || directMatch;
  if (!match) return null;

  let amount = Number(match[1]);
  const rawUnit = match[2].toLowerCase();
  if (!Number.isFinite(amount) || amount <= 0) return null;

  let unit = "g";
  if (rawUnit === "l") {
    amount = roundVal(amount * 1000, 2);
    unit = "ml";
  } else if (rawUnit === "ml") {
    unit = "ml";
  } else {
    unit = "g";
  }

  return { amount, unit, raw: servingSizeStr.trim() };
}

/**
 * Calculates per-serving values from per-100g / per-100ml values using:
 *   Nutrient per serving = Nutrient per 100 × Serving size / 100
 * Enforces unit compatibility and preserves missing values as null (never 0).
 */
function computePerServing(valuesPer100, basis, servingSizeStr) {
  if (!valuesPer100) {
    return {
      available: false,
      compatible: false,
      servingSize: servingSizeStr || null,
      servingAmount: null,
      servingUnit: null,
      values: null,
      limitation: "No per-100g or per-100ml values available to compute per-serving nutrients.",
    };
  }

  if (basis !== "100g" && basis !== "100ml") {
    return {
      available: false,
      compatible: false,
      servingSize: servingSizeStr || null,
      servingAmount: null,
      servingUnit: null,
      values: null,
      limitation: `Declared basis is "${basis}". Per-serving calculation requires values declared per 100g or 100ml.`,
    };
  }

  const parsedServe = parseServingSize(servingSizeStr);
  if (!parsedServe) {
    return {
      available: false,
      compatible: false,
      servingSize: servingSizeStr || null,
      servingAmount: null,
      servingUnit: null,
      values: null,
      limitation: "Serving size is missing or not in recognized g/ml units (e.g., '30 g' or '250 ml').",
    };
  }

  const expectedUnit = basis === "100ml" ? "ml" : "g";
  if (parsedServe.unit !== expectedUnit) {
    return {
      available: false,
      compatible: false,
      servingSize: servingSizeStr,
      servingAmount: parsedServe.amount,
      servingUnit: parsedServe.unit,
      values: null,
      limitation: `Incompatible units: nutrition values are per ${basis} (${expectedUnit}) while serving size is in ${parsedServe.unit}. Density conversion is not assumed.`,
    };
  }

  const factor = parsedServe.amount / 100;
  const computed = {};

  for (const [key, val] of Object.entries(valuesPer100)) {
    computed[key] =
      val === null || val === undefined || !Number.isFinite(Number(val))
        ? null
        : roundVal(Number(val) * factor, key === "sodium" ? 4 : 2);
  }

  return {
    available: true,
    compatible: true,
    servingSize: parsedServe.raw,
    servingAmount: parsedServe.amount,
    servingUnit: parsedServe.unit,
    factor: roundVal(factor, 4),
    values: computed,
    formula: `Nutrient per serving = Nutrient per ${basis} × ${parsedServe.amount} / 100`,
    limitation: null,
  };
}

function classifyBand(value, lowMax, highMin) {
  if (value === null || value === undefined) return null;
  if (value <= lowMax) return "LOW";
  if (value > highMin) return "HIGH";
  return "MODERATE";
}

function toFieldDisplayValue(numericMap, key, preferredUnit) {
  if (!numericMap) return { value: null, unit: preferredUnit || "g" };

  switch (key) {
    case "energy":
      if (preferredUnit === "kJ" && numericMap.energyKj !== null) {
        return { value: numericMap.energyKj, unit: "kJ" };
      }
      if (numericMap.energyKcal !== null) {
        return { value: numericMap.energyKcal, unit: "kcal" };
      }
      if (numericMap.energyKj !== null) {
        return { value: numericMap.energyKj, unit: "kJ" };
      }
      return { value: null, unit: preferredUnit || "kcal" };
    case "totalFat":
      return { value: numericMap.fat, unit: "g" };
    case "saturatedFat":
      return { value: numericMap.saturatedFat, unit: "g" };
    case "transFat":
      return { value: numericMap.transFat, unit: "g" };
    case "carbohydrates":
      return { value: numericMap.carbohydrates, unit: "g" };
    case "totalSugars":
      return { value: numericMap.sugars, unit: "g" };
    case "addedSugars":
      return { value: numericMap.addedSugars, unit: "g" };
    case "protein":
      return { value: numericMap.proteins, unit: "g" };
    case "sodium":
      if (numericMap.sodium === null || numericMap.sodium === undefined) {
        return { value: null, unit: preferredUnit || "mg" };
      }
      if (preferredUnit === "g") {
        return { value: roundVal(numericMap.sodium, 3), unit: "g" };
      }
      return { value: roundVal(numericMap.sodium * 1000, 1), unit: "mg" };
    default:
      return { value: null, unit: preferredUnit || "g" };
  }
}

function computeDrvPercent(key, value, unit) {
  const ref = REFERENCE_STANDARD.limits[key];
  if (!ref || value === null || value === undefined || !Number.isFinite(Number(value))) {
    return null;
  }

  let comparable = Number(value);
  if (key === "energy" && unit !== "kcal") {
    // Do not compute kcal-based %RDA directly from kJ without explicit conversion note
    return null;
  }
  if (key === "sodium" && unit === "g") {
    comparable = comparable * 1000;
  } else if (unit !== ref.unit) {
    return null;
  }

  return roundVal((comparable / ref.value) * 100, 1);
}

/**
 * Generates a complete, transparent nutrition analysis summary.
 * Accepts either normalized OFF nutrition objects OR Phase 2 `fields`-based nutrition objects.
 */
function analyzeNutrition(nutrition) {
  const disclaimer =
    "Calculated strictly from declared packaged-food label information. Does not determine actual chemical composition, predict medical effects, or provide personalized medical advice.";

  if (!nutrition) {
    return {
      available: false,
      basis: "unknown",
      servingSize: null,
      nutriScore: null,
      values: null,
      perServing: computePerServing(null, "unknown", null),
      breakdown: [],
      missingFields: NUTRITION_FIELD_DEFS.map((d) => d.key),
      referenceStandard: REFERENCE_STANDARD,
      sourceNote:
        "No declared nutrition facts available for this input. Nutrition values are read only from label/barcode declarations and are never estimated from photos.",
      bandsPer100g: null,
      highlights: [],
      disclaimer,
    };
  }

  const basis = nutrition.basis || "unknown";
  const fieldsObj = nutrition.fields || null;
  const numericMap = nutrition.valuesPer100g || fieldsToNumericMap(fieldsObj);

  if (!numericMap) {
    return {
      available: false,
      basis,
      servingSize: nutrition.servingSize || null,
      nutriScore: nutrition.nutriScore || null,
      values: null,
      perServing: computePerServing(null, basis, nutrition.servingSize),
      breakdown: [],
      missingFields: NUTRITION_FIELD_DEFS.map((d) => d.key),
      referenceStandard: REFERENCE_STANDARD,
      sourceNote:
        "No declared nutrition facts available for this input. Nutrition values are read only from label/barcode declarations and are never estimated from photos.",
      bandsPer100g: null,
      highlights: [],
      disclaimer,
    };
  }

  const isPer100Basis = basis === "100g" || basis === "100ml";
  const perServing =
    isPer100Basis
      ? computePerServing(numericMap, basis, nutrition.servingSize)
      : nutrition.valuesPerServing
      ? {
          available: true,
          compatible: true,
          servingSize: nutrition.servingSize || null,
          servingAmount: null,
          servingUnit: null,
          values: nutrition.valuesPerServing,
          formula: "Directly declared per serving on label/source.",
          limitation: null,
        }
      : {
          available: false,
          compatible: false,
          servingSize: nutrition.servingSize || null,
          servingAmount: null,
          servingUnit: null,
          values: null,
          limitation:
            basis === "serving"
              ? "Values are already declared per serving."
              : "Basis is unspecified; cannot compute per-serving values reliably.",
        };

  const bandsPer100g = isPer100Basis
    ? {
        sugars: classifyBand(numericMap.sugars, 5, 22.5),
        saturatedFat: classifyBand(numericMap.saturatedFat, 1.5, 5),
        fat: classifyBand(numericMap.fat, 3, 17.5),
        salt: classifyBand(numericMap.salt, 0.3, 1.5),
        sodium: classifyBand(numericMap.sodium, 0.12, 0.6),
      }
    : null;

  const bandKeyMap = {
    totalFat: "fat",
    saturatedFat: "saturatedFat",
    totalSugars: "sugars",
    sodium: "sodium",
  };

  const drvTargetMap = perServing.available ? perServing.values : numericMap;
  const drvBasisLabel = perServing.available
    ? `per serving${perServing.servingSize ? ` (${perServing.servingSize})` : ""}`
    : isPer100Basis
    ? `per ${basis}`
    : "declared basis";

  const breakdown = [];
  const missingFields = [];

  for (const def of NUTRITION_FIELD_DEFS) {
    const rawField = fieldsObj ? fieldsObj[def.key] : null;
    const preferredUnit = rawField?.unit || def.defaultUnit;
    const baseVal = toFieldDisplayValue(numericMap, def.key, preferredUnit);
    const serveVal = perServing.available
      ? toFieldDisplayValue(perServing.values, def.key, preferredUnit)
      : { value: null, unit: preferredUnit };
    const drvValObj = toFieldDisplayValue(drvTargetMap, def.key, preferredUnit);
    const drvPercent = computeDrvPercent(def.key, drvValObj.value, drvValObj.unit);
    const refLimit = REFERENCE_STANDARD.limits[def.key] || null;
    const status =
      baseVal.value !== null
        ? rawField?.status === "uncertain"
          ? "uncertain"
          : "extracted"
        : rawField?.status === "uncertain"
        ? "uncertain"
        : "missing";

    if (status === "missing") missingFields.push(def.key);

    breakdown.push({
      key: def.key,
      label: def.label,
      value: baseVal.value,
      unit: baseVal.unit,
      status,
      perServing: serveVal.value,
      perServingUnit: serveVal.unit,
      drvPercent,
      drvBasis: drvPercent !== null ? drvBasisLabel : null,
      drvReference: refLimit ? refLimit.label : null,
      band: bandsPer100g && bandKeyMap[def.key] ? bandsPer100g[bandKeyMap[def.key]] : null,
    });
  }

  const highlights = [];
  if (bandsPer100g) {
    if (bandsPer100g.sugars === "HIGH") highlights.push(`High total sugars (${numericMap.sugars}g/${basis})`);
    if (bandsPer100g.saturatedFat === "HIGH") highlights.push(`High saturated fat (${numericMap.saturatedFat}g/${basis})`);
    if (bandsPer100g.fat === "HIGH") highlights.push(`High total fat (${numericMap.fat}g/${basis})`);
    if (bandsPer100g.salt === "HIGH") highlights.push(`High salt (${numericMap.salt}g/${basis})`);
    else if (bandsPer100g.sodium === "HIGH") {
      highlights.push(`High sodium (${Math.round(numericMap.sodium * 1000)}mg/${basis})`);
    }
  }

  return {
    available: true,
    basis,
    servingSize: nutrition.servingSize || null,
    nutriScore: nutrition.nutriScore || null,
    values: numericMap,
    perServing,
    breakdown,
    missingFields,
    referenceStandard: REFERENCE_STANDARD,
    sourceNote: isPer100Basis
      ? `Declared per-${basis} nutrition analysis with ${REFERENCE_STANDARD.standard}. Missing fields are never treated as zero.`
      : "Nutrition facts are declared per serving (or unspecified basis). Per-100g reference bands are only computed when values are declared per 100g/100ml.",
    bandsPer100g,
    highlights,
    disclaimer,
  };
}

/**
 * Compares two nutrition objects across both per-100g/ml and per-serving bases.
 * Never treats missing values as zero and clearly explains incompatible bases.
 */
function compareNutrition(nutritionA, nutritionB) {
  const analysisA = analyzeNutrition(nutritionA);
  const analysisB = analyzeNutrition(nutritionB);

  const buildDiffRows = (mapA, mapB) =>
    NUTRITION_FIELD_DEFS.map((def) => {
      const a = toFieldDisplayValue(mapA, def.key, def.defaultUnit);
      const b = toFieldDisplayValue(mapB, def.key, def.defaultUnit);
      const canDiff =
        a.value !== null &&
        b.value !== null &&
        a.unit === b.unit &&
        Number.isFinite(Number(a.value)) &&
        Number.isFinite(Number(b.value));

      return {
        key: def.key,
        label: def.label,
        unit: a.value !== null ? a.unit : b.unit,
        valueA: a.value,
        valueB: b.value,
        delta: canDiff ? roundVal(Number(b.value) - Number(a.value), 2) : null,
        percentDiff:
          canDiff && Number(a.value) !== 0
            ? roundVal(((Number(b.value) - Number(a.value)) / Number(a.value)) * 100, 1)
            : null,
      };
    });

  // 1. Per-100g / 100ml comparison
  const per100Compatible =
    analysisA.available &&
    analysisB.available &&
    (analysisA.basis === "100g" || analysisA.basis === "100ml") &&
    analysisA.basis === analysisB.basis;

  const per100Comparison = per100Compatible
    ? {
        available: true,
        basis: analysisA.basis,
        rows: buildDiffRows(analysisA.values, analysisB.values),
        limitation: null,
      }
    : {
        available: false,
        basis: null,
        rows: [],
        limitation: !analysisA.available || !analysisB.available
          ? "Both products need declared nutrition values for a numeric comparison."
          : analysisA.basis !== analysisB.basis
          ? `Incompatible bases: Item A is per ${analysisA.basis} while Item B is per ${analysisB.basis}.`
          : "Per-100 comparison requires both products to be declared per 100g or 100ml.",
      };

  // 2. Per-serving comparison
  const servingCompatible =
    Boolean(analysisA.perServing?.available && analysisB.perServing?.available);

  const perServingComparison = servingCompatible
    ? {
        available: true,
        servingSizeA: analysisA.perServing.servingSize,
        servingSizeB: analysisB.perServing.servingSize,
        rows: buildDiffRows(analysisA.perServing.values, analysisB.perServing.values),
        limitation: null,
      }
    : {
        available: false,
        servingSizeA: analysisA.servingSize,
        servingSizeB: analysisB.servingSize,
        rows: [],
        limitation:
          analysisA.perServing?.limitation ||
          analysisB.perServing?.limitation ||
          "Compatible serving sizes are required for both products to compare per serving.",
      };

  return {
    comparedAt: new Date().toISOString(),
    referenceStandard: REFERENCE_STANDARD,
    per100Comparison,
    perServingComparison,
    disclaimer: analysisA.disclaimer,
  };
}

module.exports = {
  NUTRIMENT_KEYS,
  REFERENCE_STANDARD,
  buildFieldsFromOffMap,
  extractOffNutriments,
  parseServingSize,
  computePerServing,
  analyzeNutrition,
  compareNutrition,
};
