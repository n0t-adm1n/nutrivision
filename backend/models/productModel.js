/**
 * Canonical Product Data Structure shared across OCR, Open Food Facts, Manual, and Comparison flows.
 * Stateless: constructed strictly in memory per request/analysis.
 * Keeps Phase 1 fields (`identity`, `ingredients.parsedItems`, etc.) for full backwards compatibility.
 */

const VALID_SOURCES = new Set(["ocr", "open_food_facts", "barcode", "manual", "sample"]);

const VERIFICATION_STATUS = {
  UNVERIFIED_OCR: "unverified_ocr",
  VERIFIED: "verified",
  EXTERNAL_UNVERIFIED: "external_unverified",
  MANUAL_INPUT: "manual_input",
};

function normalizeSourceName(source) {
  if (!source) return "manual";
  const s = String(source).toLowerCase();
  if (s === "barcode") return "open_food_facts";
  if (VALID_SOURCES.has(s)) return s;
  return "manual";
}

function createVerificationState({
  source = "manual",
  verified = false,
  ocrConfidence = null,
  confidenceLevel = null,
  warnings = [],
  extractedFields = [],
  missingFields = [],
  uncertainFields = [],
} = {}) {
  const normalizedSource = normalizeSourceName(source);

  let status = VERIFICATION_STATUS.MANUAL_INPUT;
  let requiresReview = false;

  if (normalizedSource === "ocr") {
    if (verified) {
      status = VERIFICATION_STATUS.VERIFIED;
      requiresReview = false;
    } else {
      status = VERIFICATION_STATUS.UNVERIFIED_OCR;
      requiresReview = true;
    }
  } else if (normalizedSource === "open_food_facts") {
    status = verified
      ? VERIFICATION_STATUS.VERIFIED
      : VERIFICATION_STATUS.EXTERNAL_UNVERIFIED;
    requiresReview = false;
  } else if (verified) {
    status = VERIFICATION_STATUS.VERIFIED;
  }

  return {
    status,
    source: normalizedSource,
    confidence: typeof ocrConfidence === "number" ? ocrConfidence : null,
    confidenceLevel: confidenceLevel || null,
    requiresReview,
    verified: Boolean(verified),
    verifiedAt: verified ? new Date().toISOString() : null,
    extractedFields: Array.isArray(extractedFields) ? extractedFields : [],
    missingFields: Array.isArray(missingFields) ? missingFields : [],
    uncertainFields: Array.isArray(uncertainFields) ? uncertainFields : [],
    warnings: Array.isArray(warnings) ? warnings : [],
  };
}

function createNormalizedProduct({
  name = "Unnamed Product",
  brand = null,
  barcode = null,
  quantity = null,
  countries = null,
  countryOfOrigin = null,
  imageUrl = null,
  source = "manual",
  rawIngredientsText = "",
  parsedLabel = null,
  additivesFound = [],
  sugarSourcesFound = [],
  nutrition = null,
  servingSize = null,
  verification = null,
  originalOcrText = null,
  analysis = null,
} = {}) {
  const normalizedSource = normalizeSourceName(source);
  const resolvedCountry = countryOfOrigin || countries || parsedLabel?.countryOfOrigin || null;
  const resolvedServingSize = servingSize || nutrition?.servingSize || null;

  const ingredientsBlock = {
    rawText: String(rawIngredientsText || ""),
    items: parsedLabel ? parsedLabel.ingredients : [],
    parsedItems: parsedLabel ? parsedLabel.ingredients : [],
    count: parsedLabel ? parsedLabel.ingredientCount : 0,
    declaredAdditiveCodes: parsedLabel ? parsedLabel.declaredAdditiveCodes || [] : [],
    additivesFound: Array.isArray(additivesFound) ? additivesFound : [],
    sugarSourcesFound: Array.isArray(sugarSourcesFound) ? sugarSourcesFound : [],
    declaredAllergens: parsedLabel ? parsedLabel.declaredAllergens || [] : [],
    declaredWarnings: parsedLabel ? parsedLabel.declaredWarnings || [] : [],
    dietaryIndicator: parsedLabel
      ? parsedLabel.dietaryIndicator || { status: "unknown", rawMatch: null }
      : { status: "unknown", rawMatch: null },
    hasPercentages: parsedLabel ? Boolean(parsedLabel.hasPercentages) : false,
    orderDisclaimer:
      parsedLabel?.orderDisclaimer ||
      "Ingredient order reflects packaging sequence only. Actual quantities are not inferred.",
  };

  const nutritionBlock = nutrition || {
    available: false,
    basis: "unknown",
    servingSize: resolvedServingSize,
    nutriScore: null,
    offNovaGroup: null,
    fields: null,
    valuesPer100g: null,
    valuesPerServing: null,
    multiColumnDetected: false,
    warnings: [],
  };

  return {
    // Phase 2 top-level canonical fields
    productName: String(name || "Unnamed Product").trim(),
    brand: brand ? String(brand).trim() : null,
    barcode: barcode ? String(barcode).trim() : null,
    countryOfOrigin: resolvedCountry,
    servingSize: resolvedServingSize,
    source: normalizedSource,
    originalOcrText: originalOcrText || null,

    // Structured sections (also maintains Phase 1 `identity` shape)
    identity: {
      name: String(name || "Unnamed Product").trim(),
      brand: brand ? String(brand).trim() : null,
      barcode: barcode ? String(barcode).trim() : null,
      quantity: quantity || null,
      countries: resolvedCountry,
      imageUrl: imageUrl || null,
      source: normalizedSource,
    },
    ingredients: ingredientsBlock,
    nutrition: nutritionBlock,
    verification: verification || createVerificationState({ source: normalizedSource }),
    analysis: analysis || null,
  };
}

module.exports = {
  VERIFICATION_STATUS,
  normalizeSourceName,
  createVerificationState,
  createNormalizedProduct,
};
