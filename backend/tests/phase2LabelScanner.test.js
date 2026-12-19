const assert = require("assert");
const { parseNutritionFacts, fieldsToNumericMap } = require("../services/nutritionParserService");
const { splitLabelSections, parseLabel } = require("../services/labelParserService");
const { extractStructuredProduct } = require("../services/labelExtractionService");
const { analyzeNutrition } = require("../services/nutritionAnalysisService");
const { VERIFICATION_STATUS } = require("../models/productModel");

console.log("=================================================");
console.log("Running NutriVision 2.0 Phase 2 Scanner Tests...");
console.log("=================================================\n");

let passed = 0;

// Test 1: Standard Indian FSSAI label per 100g with explicit zero Trans Fat and missing Added Sugars
{
  const text = `
    Nutrition Information (Per 100g)
    Serving Size: 30 g
    Energy: 554 kcal
    Total Fat: 35.5 g
    Saturated Fat: 14.0 g
    Trans Fat: 0 g
    Carbohydrates: 51.7 g
    Total Sugars: 2.6 g
    Protein: 7 g
    Sodium: 204 mg
  `;
  const parsed = parseNutritionFacts(text);

  assert.strictEqual(parsed.basis, "100g");
  assert.strictEqual(parsed.servingSize, "30 g");
  assert.strictEqual(parsed.fields.energy.value, 554);
  assert.strictEqual(parsed.fields.energy.unit, "kcal");
  assert.strictEqual(parsed.fields.totalFat.value, 35.5);
  assert.strictEqual(parsed.fields.saturatedFat.value, 14);
  // Explicit 0 must stay 0 and status=extracted
  assert.strictEqual(parsed.fields.transFat.value, 0);
  assert.strictEqual(parsed.fields.transFat.status, "extracted");
  // Missing Added Sugars must stay null and NEVER be guessed from Total Sugars
  assert.strictEqual(parsed.fields.addedSugars.value, null);
  assert.strictEqual(parsed.fields.addedSugars.status, "missing");
  assert.strictEqual(parsed.fields.sodium.value, 204);
  assert.strictEqual(parsed.fields.sodium.unit, "mg");
  assert(parsed.missingFields.includes("addedSugars"));
  console.log("  ✓ Test 1: Standard Indian FSSAI layout (explicit 0 preserved, missing addedSugars stays null)");
  passed++;
}

// Test 2: Dual kJ / kcal EU layout with decimal comma
{
  const text = `
    Typical Values per 100g
    Energy 2311 kJ / 554 kcal
    Fat 35,5 g
    of which saturates 14,2 g
    Carbohydrate 51,7g
    of which sugars 2,6g
    Protein 7,0 g
    Sodium 0.204 g
  `;
  const parsed = parseNutritionFacts(text);

  assert.strictEqual(parsed.fields.energy.value, 554);
  assert.strictEqual(parsed.fields.energy.unit, "kcal");
  assert.strictEqual(parsed.fields.energyKj.value, 2311);
  assert.strictEqual(parsed.fields.totalFat.value, 35.5);
  assert.strictEqual(parsed.fields.saturatedFat.value, 14.2);
  assert.strictEqual(parsed.fields.carbohydrates.value, 51.7);
  assert.strictEqual(parsed.fields.totalSugars.value, 2.6);
  assert.strictEqual(parsed.fields.protein.value, 7);
  assert.strictEqual(parsed.fields.sodium.value, 0.204);
  assert.strictEqual(parsed.fields.sodium.unit, "g");
  console.log("  ✓ Test 2: EU dual kJ/kcal + decimal comma layout + sodium in grams");
  passed++;
}

// Test 3: kJ-only energy + US "Includes 12g Added Sugars" + pipe-separated single line
{
  const text =
    "Per serving (40 g) | Energy 680 kJ | Total Fat 4 g | Includes 12g Added Sugars | Total Sugars 15 g | Protein 3 g";
  const parsed = parseNutritionFacts(text);

  assert.strictEqual(parsed.basis, "serving");
  assert.strictEqual(parsed.fields.energy.value, 680);
  assert.strictEqual(parsed.fields.energy.unit, "kJ");
  assert.strictEqual(parsed.fields.addedSugars.value, 12);
  assert.strictEqual(parsed.fields.addedSugars.unit, "g");
  assert.strictEqual(parsed.fields.totalSugars.value, 15);
  assert.strictEqual(parsed.fields.saturatedFat.value, null);
  assert.strictEqual(parsed.fields.saturatedFat.status, "missing");
  // Per-serving basis must NOT apply per-100g reference bands
  const analysis = analyzeNutrition({
    basis: parsed.basis,
    servingSize: parsed.servingSize,
    fields: parsed.fields,
  });
  assert.strictEqual(analysis.available, true);
  assert.strictEqual(analysis.bandsPer100g, null);
  console.log("  ✓ Test 3: kJ-only energy, US Added Sugars syntax & per-serving band safeguard");
  passed++;
}

// Test 4: Messy OCR mistakes, missing units, trace/<0.1g, and multi-column warning
{
  const text = `
    Nutrition Facts Per 100g | Per Serve
    Energv: 4l0 kcal
    Total Fat: 1O.5 g
    Saturated Fat: O.5g
    Trans Fat: trace
    Carbohvdrates: 62
    Total Sugars: < 0.1 g
    Proteln: 1l.2g
    Sodlum: 320 mg
  `;
  const parsed = parseNutritionFacts(text);

  assert.strictEqual(parsed.multiColumnDetected, true, "Expected multi-column detection");
  assert.strictEqual(parsed.fields.energy.value, 410);
  assert.strictEqual(parsed.fields.totalFat.value, 10.5);
  assert.strictEqual(parsed.fields.saturatedFat.value, 0.5);
  // trace and < 0.1 g must be marked uncertain with null value (never silently zeroed!)
  assert.strictEqual(parsed.fields.transFat.status, "uncertain");
  assert.strictEqual(parsed.fields.transFat.value, null);
  assert.strictEqual(parsed.fields.totalSugars.status, "uncertain");
  assert.strictEqual(parsed.fields.totalSugars.value, null);
  // missing unit on carbohydrates -> uncertain
  assert.strictEqual(parsed.fields.carbohydrates.status, "uncertain");
  assert.strictEqual(parsed.fields.carbohydrates.value, 62);
  assert.strictEqual(parsed.fields.protein.value, 11.2);
  assert.strictEqual(parsed.fields.sodium.value, 320);
  assert(parsed.warnings.length >= 2);
  console.log("  ✓ Test 4: Messy OCR error recovery, trace/<0.1g uncertainty & multi-column warning");
  passed++;
}

// Test 5: Combined label splitting + explicit allergens + dietary indicator + origin + unverified OCR state
{
  const combinedOcr = `
    Ingredients: Refined Wheat Flour, Sugar, Palmolein Oil, Colours (INS 102, E171), Maltodextrin.
    Contains wheat and milk. Suitable for vegetarians. Country of Origin: India.
    Nutrition Facts (Per 100g)
    Energy: 480 kcal
    Total Fat: 20 g
    Total Sugars: 25 g
    Protein: 6 g
    Sodium: 350 mg
  `;

  const sections = splitLabelSections(combinedOcr);
  assert.strictEqual(sections.splitDetected, true);
  assert(sections.ingredientsText.includes("INS 102"));
  assert(sections.nutritionText.includes("480 kcal"));

  const product = extractStructuredProduct({
    fullText: combinedOcr,
    source: "ocr",
    ocrConfidence: 62,
    confidenceLevel: "MEDIUM",
    originalOcrText: { full: combinedOcr },
  });

  assert.strictEqual(product.source, "ocr");
  assert.strictEqual(product.verification.status, VERIFICATION_STATUS.UNVERIFIED_OCR);
  assert.strictEqual(product.verification.requiresReview, true);
  assert.strictEqual(product.originalOcrText.full, combinedOcr);
  assert.strictEqual(product.countryOfOrigin, "India");
  assert.strictEqual(product.ingredients.dietaryIndicator.status, "vegetarian");
  assert(product.ingredients.declaredAllergens.length >= 1);
  assert(product.ingredients.additivesFound.some((a) => a.id === "e171"));
  assert(product.ingredients.sugarSourcesFound.length >= 2);
  assert.strictEqual(product.nutrition.fields.energy.value, 480);
  assert.strictEqual(product.nutrition.fields.addedSugars.value, null);
  console.log("  ✓ Test 5: Combined OCR splitting, allergens, veg indicator, origin & unverified safeguard");
  passed++;
}

// Test 6: Empty / unreadable input produces zero invented values
{
  const parsed = parseNutritionFacts("blurry illegible smudge");
  assert.strictEqual(parsed.available, false);
  assert.strictEqual(parsed.extractedCount, 0);
  assert.strictEqual(fieldsToNumericMap(parsed.fields), null);
  assert.strictEqual(parsed.missingFields.length, 9);

  const label = parseLabel("Potatoes, Salt");
  assert.strictEqual(label.dietaryIndicator.status, "unknown");
  assert.strictEqual(label.countryOfOrigin, null);
  console.log("  ✓ Test 6: Unreadable/empty input invents zero values & leaves veg indicator unknown");
  passed++;
}

console.log(`\nAll ${passed} Phase 2 Smart Label Scanner Tests Passed Successfully!`);
