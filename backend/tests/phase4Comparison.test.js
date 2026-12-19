const assert = require("assert");
const { compareMultipleProducts, normalizeIngredientKey } = require("../services/comparisonService");

console.log("=================================================");
console.log("Running NutriVision Phase 4 Comparison Tests...");
console.log("=================================================\n");

let passed = 0;

// Test 1: Complete nutrition data, different serving sizes, deltas & % diffs
{
  const result = compareMultipleProducts([
    {
      name: "Product A",
      servingSize: "30 g",
      ingredientsText: "Potatoes, Palmolein Oil, Salt, Antioxidant (INS 319)",
      nutrition: {
        basis: "100g",
        servingSize: "30 g",
        valuesPer100g: {
          energyKcal: 500, energyKj: null, fat: 30, saturatedFat: 12, transFat: 0,
          carbohydrates: 50, sugars: 2, addedSugars: 0, fiber: null, proteins: 6, salt: null, sodium: 0.4,
        },
      },
    },
    {
      name: "Product B",
      servingSize: "40 g",
      ingredientsText: "Potatoes, Sunflower Oil, Salt",
      nutrition: {
        basis: "100g",
        servingSize: "40 g",
        valuesPer100g: {
          energyKcal: 400, energyKj: null, fat: 20, saturatedFat: 4, transFat: 0,
          carbohydrates: 55, sugars: 10, addedSugars: 5, fiber: null, proteins: 10, salt: null, sodium: 0.2,
        },
      },
    },
  ]);

  assert.strictEqual(result.productCount, 2);
  const per100 = result.nutritionComparison.per100Comparison;
  assert.strictEqual(per100.available, true);
  const sugarRow = per100.rows.find((r) => r.key === "totalSugars");
  assert.strictEqual(sugarRow.values[1].deltaFromFirst, 8);
  assert.strictEqual(sugarRow.values[1].percentDiffFromFirst, 400);

  const perServe = result.nutritionComparison.perServingComparison;
  assert.strictEqual(perServe.available, true);
  const energyServe = perServe.rows.find((r) => r.key === "energy");
  assert.strictEqual(energyServe.values[0].value, 150); // 500 * 30 / 100
  assert.strictEqual(energyServe.values[1].value, 160); // 400 * 40 / 100
  assert.strictEqual(energyServe.values[1].deltaFromFirst, 10);

  // Neutral factual summary (must NOT declare one universally healthier)
  assert(result.summary.headline.includes("less total sugar"));
  assert(result.summary.headline.includes("more protein"));
  assert(result.summary.neutralityDisclaimer.includes("does not declare any product universally healthier"));
  console.log("  ✓ Test 1: Complete nutrition, different servings (30g vs 40g), deltas & neutral summary");
  passed++;
}

// Test 2: Missing nutrition data stays null & is noted in summary
{
  const result = compareMultipleProducts([
    {
      name: "Snack A",
      ingredientsText: "Sugar, Palmolein Oil",
      nutrition: null,
    },
    {
      name: "Snack B",
      ingredientsText: "Oats, Honey",
      nutrition: {
        basis: "100g",
        servingSize: "40 g",
        valuesPer100g: {
          energyKcal: 380, energyKj: null, fat: 7, saturatedFat: 1, transFat: null,
          carbohydrates: 65, sugars: 12, addedSugars: null, fiber: null, proteins: 11, salt: null, sodium: 0.05,
        },
      },
    },
  ]);

  assert.strictEqual(result.nutritionComparison.per100Comparison.available, false);
  assert(result.summary.missingDataNotes.some((n) => n.includes("Snack A")));
  assert(result.summary.missingDataNotes.some((n) => n.includes("addedSugars")));
  console.log("  ✓ Test 2: Missing nutrition data handled honestly and reported in summary");
  passed++;
}

// Test 3: Incompatible bases / units (100g vs 100ml)
{
  const result = compareMultipleProducts([
    {
      name: "Solid Bar",
      ingredientsText: "Oats, Sugar",
      nutrition: {
        basis: "100g",
        servingSize: "30 g",
        valuesPer100g: { energyKcal: 400, fat: 10, carbohydrates: 60, sugars: 20, proteins: 8, saturatedFat: 2, transFat: 0, addedSugars: null, sodium: 0.1, energyKj: null, fiber: null, salt: null },
      },
    },
    {
      name: "Liquid Drink",
      ingredientsText: "Water, Sugar",
      nutrition: {
        basis: "100ml",
        servingSize: "250 ml",
        valuesPer100g: { energyKcal: 45, fat: 0, carbohydrates: 11, sugars: 11, proteins: 0, saturatedFat: 0, transFat: 0, addedSugars: 11, sodium: 0.02, energyKj: null, fiber: null, salt: null },
      },
    },
  ]);

  assert.strictEqual(result.nutritionComparison.per100Comparison.available, false);
  assert(result.nutritionComparison.per100Comparison.limitation.includes("Incompatible"));
  console.log("  ✓ Test 3: Incompatible nutrition bases (100g vs 100ml) clearly blocked & explained");
  passed++;
}

// Test 4: Identical ingredients (order & normalization)
{
  assert.strictEqual(normalizeIngredientKey("Sugar (34%)"), "sugar");
  const result = compareMultipleProducts([
    { name: "Pack 1", ingredientsText: "Potatoes, Sunflower Oil, Salt" },
    { name: "Pack 2", ingredientsText: "Potatoes (80%), Sunflower Oil, Salt" },
  ]);

  assert.strictEqual(result.ingredientComparison.allIdentical, true);
  assert.strictEqual(result.ingredientComparison.orderDifferences.length, 0);
  assert(result.summary.headline.includes("same ingredients"));
  console.log("  ✓ Test 4: Identical ingredients detected (ignoring declared % suffix)");
  passed++;
}

// Test 5: 3-product comparison, order differences, unique/shared ingredients & additives
{
  const result = compareMultipleProducts([
    {
      name: "Product A",
      ingredientsText: "Sugar, Potatoes, Palmolein Oil, Colours (INS 171, INS 102)",
    },
    {
      name: "Product B",
      ingredientsText: "Potatoes, Sugar, Sunflower Oil, Salt",
    },
    {
      name: "Product C",
      ingredientsText: "Potatoes, Palmolein Oil, Antioxidant (INS 319)",
    },
  ]);

  assert.strictEqual(result.productCount, 3);
  assert.strictEqual(result.ingredientComparison.allIdentical, false);
  assert(result.ingredientComparison.sharedByAll.some((s) => s.key === "potatoes"));
  assert(result.ingredientComparison.orderDifferences.some((o) => o.key === "sugar"));
  assert(result.ingredientComparison.orderDisclaimer.includes("does NOT establish exact"));
  assert(result.additiveRegulatoryComparison.allAdditives.some((a) => a.id === "e171"));
  assert(result.additiveRegulatoryComparison.allAdditives.some((a) => a.id === "ins319"));
  assert(result.summary.observations.some((o) => o.includes("EU-banned")));
  console.log("  ✓ Test 5: 3-product comparison (shared, unique, order diff & additive/regulatory matrix)");
  passed++;
}

// Test 6: Validation guards (<2 or >4 products rejected)
{
  assert.throws(() => compareMultipleProducts([{ name: "Only One", ingredientsText: "Oats" }]));
  assert.throws(() =>
    compareMultipleProducts([
      { name: "1", ingredientsText: "Oats" },
      { name: "2", ingredientsText: "Oats" },
      { name: "3", ingredientsText: "Oats" },
      { name: "4", ingredientsText: "Oats" },
      { name: "5", ingredientsText: "Oats" },
    ])
  );
  console.log("  ✓ Test 6: Product count bounds (<2 and >4) enforced cleanly");
  passed++;
}

console.log(`\nAll ${passed} Phase 4 Product Comparison Tests Passed Successfully!`);
