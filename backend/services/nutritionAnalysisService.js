/**
 * Nutrition Analysis Service
 * Normalizes declared nutrition facts (from Open Food Facts `nutriments` or verified label fields)
 * and evaluates transparent per-100g intake bands.
 *
 * Strict integrity rules:
 * - Never estimates nutrients from photographs of prepared meals.
 * - Never derives added sugars from total sugars.
 * - Never treats missing values as zero.
 */

const { NUTRITION_FIELD_DEFS, createEmptyNutritionFields, fieldsToNumericMap } = require("./nutritionParserService");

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

function toFiniteNumber(value) {
  if (value === null || value === undefined || value === "") return null;
  const num = Number(value);
  return Number.isFinite(num) ? Math.round(num * 1000) / 1000 : null;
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
 * Builds the standardized 9-field Phase 2 `fields` map from Open Food Facts per-100g/serving values.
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
    // Open Food Facts reports sodium in grams; express in mg with exact numeric conversion
    const sodiumMg = Math.round(valuesMap.sodium * 1000 * 100) / 100;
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

  const extractedFields = NUTRITION_FIELD_DEFS.filter((d) => fields[d.key].status === "extracted").map((d) => d.key);
  const missingFields = NUTRITION_FIELD_DEFS.filter((d) => fields[d.key].status === "missing").map((d) => d.key);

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
 * Evaluates a single nutrient against low / moderate / high per-100g solid-food thresholds
 * (aligned with UK FSA front-of-pack reference bands).
 */
function classifyBand(value, lowMax, highMin) {
  if (value === null || value === undefined) return null;
  if (value <= lowMax) return "LOW";
  if (value > highMin) return "HIGH";
  return "MODERATE";
}

/**
 * Generates a transparent nutrition analysis summary when declared nutrition facts exist.
 * Accepts either normalized OFF nutrition objects OR Phase 2 `fields`-based nutrition objects.
 */
function analyzeNutrition(nutrition) {
  if (!nutrition) {
    return {
      available: false,
      sourceNote:
        "No declared nutrition facts available for this input. Nutrition values are read only from label/barcode declarations and are never estimated from photos.",
      bandsPer100g: null,
      highlights: [],
    };
  }

  const basis = nutrition.basis || "unknown";
  const numericMap = nutrition.valuesPer100g || fieldsToNumericMap(nutrition.fields);

  if (!numericMap) {
    return {
      available: false,
      sourceNote:
        "No declared nutrition facts available for this input. Nutrition values are read only from label/barcode declarations and are never estimated from photos.",
      bandsPer100g: null,
      highlights: [],
    };
  }

  // Only apply per-100g reference bands when basis is explicitly 100g or 100ml
  const isPer100Basis = basis === "100g" || basis === "100ml";
  if (!isPer100Basis) {
    return {
      available: true,
      basis,
      servingSize: nutrition.servingSize || null,
      nutriScore: nutrition.nutriScore || null,
      values: numericMap,
      sourceNote:
        "Nutrition facts are declared per serving (or unspecified basis). Per-100g reference bands are only computed when values are declared per 100g/100ml.",
      bandsPer100g: null,
      highlights: [],
    };
  }

  const bandsPer100g = {
    sugars: classifyBand(numericMap.sugars, 5, 22.5),
    saturatedFat: classifyBand(numericMap.saturatedFat, 1.5, 5),
    fat: classifyBand(numericMap.fat, 3, 17.5),
    salt: classifyBand(numericMap.salt, 0.3, 1.5),
    sodium: classifyBand(numericMap.sodium, 0.12, 0.6),
  };

  const highlights = [];
  if (bandsPer100g.sugars === "HIGH") highlights.push(`High total sugars (${numericMap.sugars}g/100g)`);
  if (bandsPer100g.saturatedFat === "HIGH") highlights.push(`High saturated fat (${numericMap.saturatedFat}g/100g)`);
  if (bandsPer100g.fat === "HIGH") highlights.push(`High total fat (${numericMap.fat}g/100g)`);
  if (bandsPer100g.salt === "HIGH") highlights.push(`High salt (${numericMap.salt}g/100g)`);
  else if (bandsPer100g.sodium === "HIGH") {
    highlights.push(`High sodium (${Math.round(numericMap.sodium * 1000)}mg/100g)`);
  }

  return {
    available: true,
    basis,
    servingSize: nutrition.servingSize || null,
    nutriScore: nutrition.nutriScore || null,
    values: numericMap,
    sourceNote: "Declared per-100g reference bands (UK FSA solid-food thresholds for reference). Missing fields are never treated as zero.",
    bandsPer100g,
    highlights,
  };
}

module.exports = {
  NUTRIMENT_KEYS,
  buildFieldsFromOffMap,
  extractOffNutriments,
  analyzeNutrition,
};
