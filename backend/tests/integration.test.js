const assert = require("assert");
const app = require("../server");

/**
 * Full HTTP Integration Test Suite for NutriVision
 * Spins up the Express server on an ephemeral port (0), exercises the complete
 * end-to-end workflow + error/malformed-input paths, and shuts down cleanly.
 */
async function run() {
  console.log("=================================================");
  console.log("Running NutriVision HTTP Integration Tests...");
  console.log("=================================================\n");

  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });

  const { port } = server.address();
  const base = `http://127.0.0.1:${port}/api`;
  let passed = 0;

  try {
    // 1. Health, Rules, and Comparisons endpoints
    {
      const health = await fetch(`${base}/health`).then((r) => r.json());
      assert.strictEqual(health.status, "OK");
      assert.strictEqual(health.rulesCount, 26);
      assert.strictEqual(health.comparisonsCount, 10);

      const rules = await fetch(`${base}/rules`).then((r) => r.json());
      assert.strictEqual(rules.count, 26);
      assert(Array.isArray(rules.rules[0].jurisdictions));

      const comp = await fetch(`${base}/comparisons`).then((r) => r.json());
      assert.strictEqual(comp.count, 10);
      assert(comp.products.some((p) => p.comparabilityStatus === "not_directly_comparable_equivalent"));

      console.log("  ✓ Test 1: GET /health, /rules, and /comparisons return expected payloads");
      passed++;
    }

    // 2. Full workflow: parse-label -> user review/verify -> analyze-text -> intelligence/analyze
    let verifiedProduct = null;
    let analyzedData = null;
    {
      const rawIng =
        "Potatoes, Edible Vegetable Oil (Palmolein Oil), Sugar, Maltodextrin, Antioxidant (INS 319). Contains milk.";
      const rawNut = `
        Nutrition Facts (Per 100g)
        Serving Size: 30 g
        Energy: 554 kcal
        Total Fat: 35.5 g
        Saturated Fat: 14 g
        Trans Fat: 0 g
        Carbohydrates: 51.7 g
        Total Sugars: 2.6 g
        Protein: 7 g
        Sodium: 204 mg
      `;

      const parseRes = await fetch(`${base}/parse-label`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productName: "Integration Test Chips",
          brand: "TestBrand",
          barcode: "8901491101837",
          ingredientsText: rawIng,
          nutritionText: rawNut,
          source: "ocr",
          ocrConfidence: 78,
          confidenceLevel: "MEDIUM",
        }),
      });
      assert.strictEqual(parseRes.status, 200);
      const parseBody = await parseRes.json();
      assert.strictEqual(parseBody.success, true);

      // Must NEVER auto-verify OCR
      assert.strictEqual(parseBody.structuredProduct.verification.status, "unverified_ocr");
      assert.strictEqual(parseBody.structuredProduct.verification.requiresReview, true);

      // Simulate user verification
      verifiedProduct = {
        ...parseBody.structuredProduct,
        verification: { ...parseBody.structuredProduct.verification, verified: true },
      };

      const analyzeRes = await fetch(`${base}/analyze-text`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ingredientsText: verifiedProduct.ingredients.rawText,
          source: "ocr",
          verified: true,
          ocrConfidence: 78,
          confidenceLevel: "MEDIUM",
          nutrition: verifiedProduct.nutrition,
          declaredAllergens: verifiedProduct.ingredients.declaredAllergens,
        }),
      });
      assert.strictEqual(analyzeRes.status, 200);
      analyzedData = await analyzeRes.json();
      assert.strictEqual(analyzedData.verification.status, "verified");
      assert.strictEqual(analyzedData.verification.requiresReview, false);
      assert(analyzedData.flaggedAdditives.some((a) => a.id === "ins319"));
      assert.strictEqual(analyzedData.hiddenSugars.sugarSplittingDetected, true);
      assert.strictEqual(analyzedData.nutritionAnalysis.perServing.available, true);
      assert(analyzedData.ingredientIntelligence.allergens.declared.some((a) => a.id === "milk"));
      assert(analyzedData.euCompliance.regulatoryFindings.length >= 3);

      // Also verify /api/intelligence/analyze stays consistent
      const intelRes = await fetch(`${base}/intelligence/analyze`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ structuredProduct: verifiedProduct }),
      });
      assert.strictEqual(intelRes.status, 200);
      const intelBody = await intelRes.json();
      assert.strictEqual(intelBody.nutritionAnalysis.available, true);
      assert.strictEqual(
        intelBody.nutritionAnalysis.perServing.values.energyKcal,
        analyzedData.nutritionAnalysis.perServing.values.energyKcal
      );
      console.log("  ✓ Test 2: End-to-end parse -> verify -> analyze -> intelligence workflow consistent");
      passed++;
    }

    // 3. Compare products & nutrition comparison endpoints
    {
      const cmpRes = await fetch(`${base}/compare-products`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          products: [
            {
              name: verifiedProduct.productName,
              servingSize: verifiedProduct.servingSize,
              ingredientsText: verifiedProduct.ingredients.rawText,
              nutrition: verifiedProduct.nutrition,
            },
            {
              name: "Plain Roasted Oats",
              servingSize: "40 g",
              ingredientsText: "Wholegrain Rolled Oats, Almonds",
              nutrition: {
                basis: "100g",
                servingSize: "40 g",
                valuesPer100g: {
                  energyKcal: 390, fat: 8, saturatedFat: 1.2, transFat: 0,
                  carbohydrates: 62, sugars: 2, addedSugars: 0, proteins: 12, sodium: 0.01,
                  energyKj: null, fiber: null, salt: null,
                },
              },
            },
          ],
        }),
      });
      assert.strictEqual(cmpRes.status, 200);
      const cmpBody = await cmpRes.json();
      assert.strictEqual(cmpBody.productCount, 2);
      assert.strictEqual(cmpBody.nutritionComparison.per100Comparison.available, true);
      assert(cmpBody.summary.neutralityDisclaimer.includes("universally healthier"));

      // Legacy /api/compare-custom still works
      const legacyRes = await fetch(`${base}/compare-custom`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          itemA: { name: "A", ingredientsText: "Sugar, E171" },
          itemB: { name: "B", ingredientsText: "Oats" },
        }),
      });
      assert.strictEqual(legacyRes.status, 200);
      const legacyBody = await legacyRes.json();
      assert.strictEqual(legacyBody.comparison.cleanerOption, "B");

      // /api/intelligence/compare-nutrition
      const nutCmpRes = await fetch(`${base}/intelligence/compare-nutrition`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nutritionA: verifiedProduct.nutrition,
          nutritionB: null,
        }),
      });
      assert.strictEqual(nutCmpRes.status, 200);
      const nutCmpBody = await nutCmpRes.json();
      assert.strictEqual(nutCmpBody.per100Comparison.available, false);
      console.log("  ✓ Test 3: /compare-products, /compare-custom, and /intelligence/compare-nutrition verified");
      passed++;
    }

    // 4. PDF report endpoint returns valid PDF bytes
    {
      const pdfRes = await fetch(`${base}/reports/pdf`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ product: verifiedProduct, analysis: analyzedData }),
      });
      assert.strictEqual(pdfRes.status, 200);
      assert(pdfRes.headers.get("content-type")?.includes("application/pdf"));
      const buf = Buffer.from(await pdfRes.arrayBuffer());
      assert(buf.slice(0, 8).toString("latin1").startsWith("%PDF-1.4"));
      console.log(`  ✓ Test 4: POST /reports/pdf returns valid PDF (${buf.length} bytes)`);
      passed++;
    }

    // 5. Validation & malformed-input error handling (400s / 500s)
    {
      const emptyAnalyze = await fetch(`${base}/analyze-text`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ingredientsText: "   " }),
      });
      assert.strictEqual(emptyAnalyze.status, 400);

      const noFileOcr = await fetch(`${base}/ocr`, { method: "POST" });
      assert.strictEqual(noFileOcr.status, 400);

      const noFileLabelOcr = await fetch(`${base}/ocr/label`, { method: "POST" });
      assert.strictEqual(noFileLabelOcr.status, 400);

      const badCompare = await fetch(`${base}/compare-products`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ products: [{ name: "Only one", ingredientsText: "Salt" }] }),
      });
      assert.strictEqual(badCompare.status, 400);

      const badPdf = await fetch(`${base}/reports/pdf`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ product: {} }),
      });
      assert.strictEqual(badPdf.status, 400);

      const badBarcode = await fetch(`${base}/barcode/notanumber`);
      assert.strictEqual(badBarcode.status, 500);

      console.log("  ✓ Test 5: Invalid & malformed requests properly rejected with error statuses");
      passed++;
    }

    console.log(`\nAll ${passed} HTTP Integration Tests Passed Successfully!`);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

run().catch((err) => {
  console.error("Integration Test Failed:", err);
  process.exit(1);
});
