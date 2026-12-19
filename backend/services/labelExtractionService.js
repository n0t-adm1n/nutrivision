/**
 * Label Extraction Orchestrator Service (Phase 2)
 * Coordinates independent parsing of Section A (Ingredient Declaration) and
 * Section B (Nutrition Facts) into a consistent, unverified `structuredProduct`
 * ready for the Human-in-the-Loop Verification Screen.
 *
 * Strictly separates ingredient extraction from nutrition calculation/analysis.
 */

const { splitLabelSections, parseLabel } = require("./labelParserService");
const { detectAdditives, detectHiddenSugars } = require("./ingredientAnalysisService");
const { parseNutritionFacts, fieldsToNumericMap } = require("./nutritionParserService");
const {
  createNormalizedProduct,
  createVerificationState,
  normalizeSourceName,
} = require("../models/productModel");

/**
 * Extracts a structured product object from raw text sections (OCR or manual paste).
 */
function extractStructuredProduct({
  fullText = "",
  ingredientsText = "",
  nutritionText = "",
  source = "manual",
  verified = false,
  ocrConfidence = null,
  confidenceLevel = null,
  ocrWarnings = [],
  originalOcrText = null,
  productName = "",
  brand = null,
  barcode = null,
  countryOfOrigin = null,
  servingSize = null,
} = {}) {
  const normalizedSource = normalizeSourceName(source);

  let resolvedIngredientsText = String(ingredientsText || "").trim();
  let resolvedNutritionText = String(nutritionText || "").trim();
  let splitDetected = false;

  // If a combined label block is provided without explicit section separation, split it
  if ((!resolvedIngredientsText || !resolvedNutritionText) && String(fullText || "").trim()) {
    const split = splitLabelSections(fullText);
    splitDetected = split.splitDetected;
    if (!resolvedIngredientsText) resolvedIngredientsText = split.ingredientsText;
    if (!resolvedNutritionText) resolvedNutritionText = split.nutritionText;
  }

  // Section A: Ingredient Declaration (purely syntactic + identifier/sugar-source tagging)
  const parsedLabel = parseLabel(resolvedIngredientsText);
  const additiveMatches = resolvedIngredientsText
    ? detectAdditives(resolvedIngredientsText).map((a) => ({
        id: a.id,
        code: a.code,
        name: a.name,
        category: a.category,
        matchedSnippet: a.matchedSnippet,
      }))
    : [];
  const sugarMatches = resolvedIngredientsText
    ? detectHiddenSugars(resolvedIngredientsText).detectedSugars.map((s) => ({
        canonicalName: s.canonicalName,
        matchedAlias: s.matchedAlias,
        type: s.type,
      }))
    : [];

  // Section B: Nutrition Facts (strictly separated; never invents missing values or guesses zeros)
  const parsedNutrition = parseNutritionFacts(resolvedNutritionText);
  const numericMap = fieldsToNumericMap(parsedNutrition.fields);

  const nutritionBlock = {
    available: parsedNutrition.available,
    basis: parsedNutrition.basis,
    servingSize: servingSize || parsedNutrition.servingSize || null,
    nutriScore: null,
    offNovaGroup: null,
    fields: parsedNutrition.fields,
    valuesPer100g:
      parsedNutrition.basis === "100g" || parsedNutrition.basis === "100ml" ? numericMap : null,
    valuesPerServing: parsedNutrition.basis === "serving" ? numericMap : null,
    multiColumnDetected: parsedNutrition.multiColumnDetected,
    extractedFields: parsedNutrition.extractedFields || [],
    missingFields: parsedNutrition.missingFields || [],
    uncertainFields: parsedNutrition.uncertainFields || [],
    warnings: parsedNutrition.warnings || [],
  };

  // Track completeness across both sections
  const extractedFields = [
    ...(parsedLabel.ingredientCount > 0 ? ["ingredients"] : []),
    ...(parsedLabel.declaredAllergens.length > 0 ? ["allergens"] : []),
    ...(parsedLabel.dietaryIndicator.status !== "unknown" ? ["dietaryIndicator"] : []),
    ...(parsedNutrition.extractedFields || []).map((k) => `nutrition.${k}`),
  ];

  const missingFields = [
    ...(parsedLabel.ingredientCount === 0 ? ["ingredients"] : []),
    ...(parsedNutrition.missingFields || []).map((k) => `nutrition.${k}`),
  ];

  const uncertainFields = (parsedNutrition.uncertainFields || []).map((k) => `nutrition.${k}`);

  const warnings = [
    ...(Array.isArray(ocrWarnings) ? ocrWarnings : []),
    ...(parsedNutrition.warnings || []),
  ];

  const ocrTextRecord =
    normalizedSource === "ocr" || originalOcrText
      ? {
          full: originalOcrText?.full ?? (fullText || null),
          ingredients: originalOcrText?.ingredients ?? (resolvedIngredientsText || null),
          nutrition: originalOcrText?.nutrition ?? (resolvedNutritionText || null),
          splitDetected,
        }
      : null;

  const verification = createVerificationState({
    source: normalizedSource,
    verified: normalizedSource === "ocr" ? false : Boolean(verified), // Never auto-verify OCR
    ocrConfidence,
    confidenceLevel,
    warnings,
    extractedFields,
    missingFields,
    uncertainFields,
  });

  return createNormalizedProduct({
    name: productName || "Scanned Food Product",
    brand,
    barcode,
    countryOfOrigin: countryOfOrigin || parsedLabel.countryOfOrigin || null,
    servingSize: servingSize || parsedNutrition.servingSize || null,
    source: normalizedSource,
    rawIngredientsText: resolvedIngredientsText,
    parsedLabel,
    additivesFound: additiveMatches,
    sugarSourcesFound: sugarMatches,
    nutrition: nutritionBlock,
    verification,
    originalOcrText: ocrTextRecord,
  });
}

module.exports = {
  extractStructuredProduct,
};
