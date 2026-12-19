const assert = require("assert");
const {
  parseServingSize,
  computePerServing,
  analyzeNutrition,
  compareNutrition,
  REFERENCE_STANDARD,
} = require("../services/nutritionAnalysisService");
const {
  buildIngredientExplanations,
  analyzeSugarSources,
  detectAllergens,
  assessProcessingIndicator,
  analyzeIngredientIntelligence,
} = require("../services/ingredientIntelligenceService");
const { detectAdditives, detectHiddenSugars } = require("../services/ingredientAnalysisService");

console.log("=================================================");
console.log("Running NutriVision 2.0 Phase 3 Tests...");
console.log("=================================================\n");

let passed = 0;

// Test 1: Per-serving calculations, unit compatibility & FSSAI 2020 %RDA
{
  const nutrition = {
    basis: "100g",
    servingSize: "30 g",
    valuesPer100g: {
      energyKcal: 500,
      energyKj: 2092,
      fat: 30,
      saturatedFat: 10,
      transFat: 0,
      carbohydrates: 50,
      sugars: 20,
      addedSugars: 10,
      fiber: null,
      proteins: 8,
      salt: null,
      sodium: 0.4, // 400 mg per 100g
    },
  };

  const result = analyzeNutrition(nutrition);
  assert.strictEqual(result.available, true);
  assert.strictEqual(result.perServing.available, true);
  assert.strictEqual(result.perServing.values.energyKcal, 150);
  assert.strictEqual(result.perServing.values.fat, 9);
  assert.strictEqual(result.perServing.values.transFat, 0);
  assert.strictEqual(result.perServing.values.sodium, 0.12); // 120 mg per serving
  // Single consistent FSSAI India 2020 reference standard
  assert.strictEqual(result.referenceStandard.jurisdiction, "India");
  assert.strictEqual(REFERENCE_STANDARD.limits.energy.value, 2000);
  const energyRow = result.breakdown.find((r) => r.key === "energy");
  assert.strictEqual(energyRow.perServing, 150);
  assert.strictEqual(energyRow.drvPercent, 7.5); // 150 / 2000 * 100
  const addedSugarRow = result.breakdown.find((r) => r.key === "addedSugars");
  assert.strictEqual(addedSugarRow.perServing, 3);
  assert.strictEqual(addedSugarRow.drvPercent, 6); // 3 / 50 * 100
  const sodiumRow = result.breakdown.find((r) => r.key === "sodium");
  assert.strictEqual(sodiumRow.perServing, 120);
  assert.strictEqual(sodiumRow.drvPercent, 6); // 120 / 2000 * 100
  console.log("  ✓ Test 1: Per-serving formula (100g -> 30g) & single FSSAI 2020 %RDA standard");
  passed++;
}

// Test 2: Incompatible units & missing data never treated as zero
{
  const parsedL = parseServingSize("250 ml");
  assert.strictEqual(parsedL.unit, "ml");
  const mismatch = computePerServing({ energyKcal: 200 }, "100g", "250 ml");
  assert.strictEqual(mismatch.available, false);
  assert.strictEqual(mismatch.compatible, false);
  assert(mismatch.limitation.includes("Incompatible units"));

  const missingAdded = analyzeNutrition({
    basis: "100g",
    servingSize: "20 g",
    valuesPer100g: {
      energyKcal: 400,
      energyKj: null,
      fat: 10,
      saturatedFat: null,
      transFat: null,
      carbohydrates: 60,
      sugars: 25,
      addedSugars: null, // missing!
      fiber: null,
      proteins: 5,
      salt: null,
      sodium: null,
    },
  });
  const addedRow = missingAdded.breakdown.find((r) => r.key === "addedSugars");
  assert.strictEqual(addedRow.value, null);
  assert.strictEqual(addedRow.perServing, null);
  assert.strictEqual(addedRow.drvPercent, null);
  assert.strictEqual(addedRow.status, "missing");
  console.log("  ✓ Test 2: Incompatible g/ml rejected & missing fields kept null (never 0)");
  passed++;
}

// Test 3: Nutritional comparison (per 100g + per serving + incompatible basis notice)
{
  const a = {
    basis: "100g",
    servingSize: "30 g",
    valuesPer100g: { energyKcal: 500, fat: 30, sugars: 20, proteins: 6, sodium: 0.4, addedSugars: null, saturatedFat: 12, transFat: 0, carbohydrates: 50, energyKj: null, fiber: null, salt: null },
  };
  const b = {
    basis: "100g",
    servingSize: "40 g",
    valuesPer100g: { energyKcal: 400, fat: 15, sugars: 10, proteins: 10, sodium: 0.2, addedSugars: null, saturatedFat: 4, transFat: 0, carbohydrates: 55, energyKj: null, fiber: null, salt: null },
  };
  const comp = compareNutrition(a, b);
  assert.strictEqual(comp.per100Comparison.available, true);
  assert.strictEqual(comp.perServingComparison.available, true);
  const energy100 = comp.per100Comparison.rows.find((r) => r.key === "energy");
  assert.strictEqual(energy100.delta, -100);
  const energyServe = comp.perServingComparison.rows.find((r) => r.key === "energy");
  assert.strictEqual(energyServe.valueA, 150);
  assert.strictEqual(energyServe.valueB, 160);
  assert.strictEqual(energyServe.delta, 10);

  const incompat = compareNutrition(a, { ...b, basis: "100ml" });
  assert.strictEqual(incompat.per100Comparison.available, false);
  assert(incompat.per100Comparison.limitation.includes("Incompatible bases"));
  console.log("  ✓ Test 3: Nutritional comparison (per-100g, per-serving & incompatible basis guard)");
  passed++;
}

// Test 4: Ingredient knowledge explanations & expanded hidden sugars
{
  const text = "Refined Wheat Flour (Maida), Coconut Sugar, Brown Rice Syrup, Palmolein Oil, Citric Acid (INS 330)";
  const explanations = buildIngredientExplanations(text);
  assert(explanations.some((e) => e.id === "refined-wheat-flour"));
  assert(explanations.some((e) => e.id === "palm-oil" && e.regulatoryRef !== null));
  assert(explanations.some((e) => e.id === "citric-acid"));

  const sugars = analyzeSugarSources(text);
  assert.strictEqual(sugars.detectedCount, 2);
  assert.strictEqual(sugars.sugarSplittingDetected, true);
  assert(sugars.detectedSugars.every((s) => Boolean(s.whyCategorized)));
  assert(sugars.quantityDisclaimer.includes("NOT reveal"));
  console.log("  ✓ Test 4: Ingredient explanations, regulatory link & expanded hidden sugars");
  passed++;
}

// Test 5: Allergen detection (declared vs possible ingredient match + non-free safety note)
{
  const text = "Maida, Groundnut, Whey Powder, Egg White, Shrimp Extract. Contains milk and soy.";
  const result = detectAllergens(text);
  const declaredIds = result.declared.map((a) => a.id);
  const possibleIds = result.possibleIngredientMatches.map((a) => a.id);

  assert(declaredIds.includes("milk"), "Expected milk explicitly declared");
  assert(declaredIds.includes("soy"), "Expected soy explicitly declared");
  assert(possibleIds.includes("wheat"), "Expected wheat via maida");
  assert(possibleIds.includes("peanuts"), "Expected peanuts via groundnut");
  assert(possibleIds.includes("eggs"), "Expected eggs via egg white");
  assert(possibleIds.includes("crustaceans"), "Expected crustaceans via shrimp");
  assert(result.safetyDisclaimer.includes("does NOT guarantee"));

  const none = detectAllergens("Potatoes, Salt");
  assert.strictEqual(none.hasAnyMatch, false);
  assert(none.safetyDisclaimer.includes("does NOT guarantee"));
  console.log("  ✓ Test 5: Allergen detection (declared vs possible matches + safety disclaimer)");
  passed++;
}

// Test 6: Processing indicator reliability (single marker = PROVISIONAL, unverified OCR = PROVISIONAL)
{
  const singleMarkerText = "Potatoes, Edible Sunflower Oil, Salt, Flavouring";
  const singleProc = assessProcessingIndicator(
    detectAdditives(singleMarkerText),
    detectHiddenSugars(singleMarkerText),
    singleMarkerText,
    { source: "manual", verified: true }
  );
  assert.strictEqual(singleProc.classificationType, "automated_indication");
  assert.strictEqual(singleProc.isProvisional, true);
  assert.strictEqual(singleProc.evidenceStrength, "PROVISIONAL");

  const multiMarkerText =
    "Popped corn 88.7%, refined edible palmolein oil (tbhq), iodized salt, nature identical flavour";
  const strongProc = assessProcessingIndicator(
    detectAdditives(multiMarkerText),
    detectHiddenSugars(multiMarkerText),
    multiMarkerText,
    { source: "manual", verified: true }
  );
  assert.strictEqual(strongProc.isProvisional, false);
  assert.strictEqual(strongProc.evidenceStrength, "STRONG");

  const ocrProc = assessProcessingIndicator(
    detectAdditives(multiMarkerText),
    detectHiddenSugars(multiMarkerText),
    multiMarkerText,
    { source: "ocr", verified: false }
  );
  assert.strictEqual(ocrProc.isProvisional, true);
  assert.strictEqual(ocrProc.evidenceStrength, "PROVISIONAL");

  const fullIntel = analyzeIngredientIntelligence(multiMarkerText, { source: "manual", verified: true });
  assert(fullIntel.ingredientExplanations.length >= 2);
  assert(fullIntel.disclaimer.includes("declared label ingredients"));
  console.log("  ✓ Test 6: NOVA provisional vs strong automated indication reliability");
  passed++;
}

console.log(`\nAll ${passed} Phase 3 Food Intelligence Tests Passed Successfully!`);
