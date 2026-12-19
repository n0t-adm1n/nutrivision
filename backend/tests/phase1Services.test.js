const assert = require("assert");
const { parseLabel } = require("../services/labelParserService");
const { extractOffNutriments, analyzeNutrition } = require("../services/nutritionAnalysisService");
const { evaluateEuCompliance } = require("../services/regulatoryService");
const { detectAdditives } = require("../services/ingredientAnalysisService");
const { classifyConfidenceLevel } = require("../services/ocrService");
const { createNormalizedProduct, VERIFICATION_STATUS } = require("../models/productModel");
const { analyzeIngredients } = require("../services/analyzerService");

console.log("=================================================");
console.log("Running NutriVision 2.0 Phase 1 Service Tests...");
console.log("=================================================\n");

let passed = 0;

// 1. labelParserService preserves parenthetical additive lists & extracts percentages/warnings
{
  const raw =
    "Ingredients: Popped Corn (88.7%), Colours (INS 102, E171), Salt. May have an adverse effect on activity and attention in children. Contains milk.";
  const parsed = parseLabel(raw);

  assert.strictEqual(parsed.ingredientCount, 3, `Expected 3 top-level ingredients, got ${parsed.ingredientCount}`);
  assert.strictEqual(parsed.ingredients[0].declaredPercentage, 88.7);
  assert.strictEqual(parsed.ingredients[1].subDeclaration, "INS 102, E171");
  assert.strictEqual(parsed.hasPercentages, true);
  assert.strictEqual(parsed.hasAnnexVWarning, true);
  assert(parsed.declaredWarnings.some((w) => w.type === "ALLERGEN_DECLARATION"));
  console.log("  ✓ Test 1: labelParserService (parentheticals, %, Annex V & allergen warnings)");
  passed++;
}

// 2. nutritionAnalysisService extracts real Open Food Facts nutriments shape
{
  const laysOffSample = {
    nutriscore_grade: "d",
    nova_group: 3,
    nutrition_data_per: "100g",
    nutriments: {
      "energy-kcal_100g": 554,
      "energy-kj_100g": 2311.4,
      fat_100g: 35.5,
      "saturated-fat_100g": 14,
      "trans-fat_100g": 0.1,
      carbohydrates_100g: 51.7,
      sugars_100g: 2.6,
      "added-sugars_100g": 0.51,
      fiber_100g: 0,
      proteins_100g: 7,
      salt_100g: 0.51,
      sodium_100g: 0.204,
    },
  };

  const nutrition = extractOffNutriments(laysOffSample);
  assert.strictEqual(nutrition.available, true);
  assert.strictEqual(nutrition.nutriScore, "D");
  assert.strictEqual(nutrition.valuesPer100g.energyKcal, 554);
  assert.strictEqual(nutrition.valuesPer100g.saturatedFat, 14);
  assert.strictEqual(nutrition.valuesPerServing, null);

  const summary = analyzeNutrition(nutrition);
  assert.strictEqual(summary.available, true);
  assert.strictEqual(summary.bandsPer100g.sugars, "LOW");
  assert.strictEqual(summary.bandsPer100g.fat, "HIGH");
  assert.strictEqual(summary.bandsPer100g.saturatedFat, "HIGH");
  assert.strictEqual(summary.bandsPer100g.salt, "MODERATE");

  const empty = analyzeNutrition(extractOffNutriments({}));
  assert.strictEqual(empty.available, false);
  console.log("  ✓ Test 2: nutritionAnalysisService (OFF normalization, bands, missing-data safety)");
  passed++;
}

// 3. regulatoryService preserves co-occurring restrictedAdditives on NON_COMPLIANT labels
{
  const text = "Potatoes, Palmolein Oil, Antioxidant (INS 319), Colour (E171)";
  const flagged = detectAdditives(text);
  const verdict = evaluateEuCompliance(flagged, text);

  assert.strictEqual(verdict.verdict, "NON_COMPLIANT");
  assert.strictEqual(verdict.hasRestrictedAdditives, true);
  assert(verdict.restrictedAdditives.some((a) => a.id === "ins319"));
  assert(verdict.cautionNote && verdict.cautionNote.includes("TBHQ"));
  console.log("  ✓ Test 3: regulatoryService preserves co-occurring TBHQ restriction on EU-banned product");
  passed++;
}

// 4. OCR confidence levels & unverified OCR safeguard
{
  assert.strictEqual(classifyConfidenceLevel("", 90), "UNREADABLE");
  assert.strictEqual(classifyConfidenceLevel("Salt", 40), "LOW");
  assert.strictEqual(classifyConfidenceLevel("Salt", 65), "MEDIUM");
  assert.strictEqual(classifyConfidenceLevel("Salt", 88), "HIGH");

  const unverifiedAnalysis = analyzeIngredients("Sugar, Salt", {
    source: "ocr",
    verified: false,
    ocrConfidence: 55,
    confidenceLevel: "MEDIUM",
  });
  assert.strictEqual(unverifiedAnalysis.verification.status, VERIFICATION_STATUS.UNVERIFIED_OCR);
  assert.strictEqual(unverifiedAnalysis.verification.requiresReview, true);

  const verifiedAnalysis = analyzeIngredients("Sugar, Salt", {
    source: "ocr",
    verified: true,
    ocrConfidence: 55,
    confidenceLevel: "MEDIUM",
  });
  assert.strictEqual(verifiedAnalysis.verification.status, VERIFICATION_STATUS.VERIFIED);
  assert.strictEqual(verifiedAnalysis.verification.requiresReview, false);
  console.log("  ✓ Test 4: OCR confidence classification & explicit verification status tracking");
  passed++;
}

// 5. Canonical product model structure
{
  const prod = createNormalizedProduct({
    name: "Sample Snack",
    source: "manual",
    rawIngredientsText: "Oats, Salt",
    parsedLabel: parseLabel("Oats, Salt"),
  });
  assert(prod.identity && prod.ingredients && prod.nutrition && prod.verification);
  assert.strictEqual(prod.ingredients.count, 2);
  assert.strictEqual(prod.nutrition.available, false);
  assert.strictEqual(prod.verification.status, VERIFICATION_STATUS.MANUAL_INPUT);
  console.log("  ✓ Test 5: productModel canonical schema verified");
  passed++;
}

console.log(`\nAll ${passed} Phase 1 Service Tests Passed Successfully!`);
