const assert = require("assert");
const { analyzeIngredients, compareTwoProducts } = require("../services/analyzerService");

console.log("=================================================");
console.log("Running NutriVision Regulatory Analyzer Tests...");
console.log("=================================================\n");

let passedTests = 0;

// Test 1: Core prompt benchmark requirement
// "Sugar, Palmolein Oil, Colours (INS 102, E171), Maltodextrin, Glazing Agent (904)"
{
  const input = "Sugar, Palmolein Oil, Colours (INS 102, E171), Maltodextrin, Glazing Agent (904)";
  const result = analyzeIngredients(input);

  console.log("Test 1: Messy real-world string with mixed INS, E-numbers, parentheticals:");
  console.log("  Input:", input);

  // 1. EU Compliance must be NON_COMPLIANT due to E171 (Titanium Dioxide)
  assert.strictEqual(
    result.euCompliance.verdict,
    "NON_COMPLIANT",
    `Expected verdict NON_COMPLIANT, got ${result.euCompliance.verdict}`
  );
  console.log("  ✓ EU Compliance: NON_COMPLIANT (banned Titanium Dioxide E171 caught)");

  // 2. Additives detected: E171, E102, INS 904, Palmolein
  const additiveCodes = result.flaggedAdditives.map((a) => a.id);
  assert(additiveCodes.includes("e171"), "Expected e171 (Titanium Dioxide) to be detected");
  assert(additiveCodes.includes("e102"), "Expected e102 (Tartrazine) to be detected");
  assert(additiveCodes.includes("ins904"), "Expected ins904 (Shellac) to be detected");
  assert(additiveCodes.includes("palmoil"), "Expected palmoil (Palmolein) to be detected");
  console.log("  ✓ Detected Additives:", result.flaggedAdditives.map((a) => a.name).join(", "));

  // 3. Hidden sugars: Sugar + Maltodextrin -> Sugar Splitting
  assert.strictEqual(result.hiddenSugars.detectedCount, 2, "Expected 2 hidden sugars (Sugar & Maltodextrin)");
  assert.strictEqual(result.hiddenSugars.sugarSplittingDetected, true, "Expected sugar splitting to be true");
  console.log("  ✓ Hidden Sugars:", result.hiddenSugars.detectedSugars.map((s) => s.canonicalName).join(" + "));
  console.log("  ✓ Sugar Splitting Flagged: true");

  // 4. Veg-Dot Blindspot: Shellac (INS 904)
  assert.strictEqual(result.vegBlindspots.hasBlindspots, true, "Expected veg-dot blindspot to be flagged");
  assert.strictEqual(result.vegBlindspots.blindspots[0].id, "ins904");
  console.log("  ✓ Veg-Dot Blindspot Flagged:", result.vegBlindspots.blindspots[0].name);

  // 5. NOVA 4 Group
  assert.strictEqual(result.novaGroup.group, 4, "Expected NOVA Group 4");
  console.log("  ✓ NOVA Classification: Group 4 (Ultra-Processed)");

  passedTests++;
  console.log("--> Test 1 Passed!\n");
}

// Test 2: Southampton dye requiring warning
{
  console.log("Test 2: Annex V dye (Sunset Yellow INS 110) without statutory warning");
  const input = "Carbonated water, sugar, orange flavor, citric acid, Sunset Yellow FCF (INS 110), preservative (211)";
  const result = analyzeIngredients(input);

  assert.strictEqual(
    result.euCompliance.verdict,
    "RESTRICTED_WARNING_REQUIRED",
    `Expected RESTRICTED_WARNING_REQUIRED, got ${result.euCompliance.verdict}`
  );
  assert(result.flaggedAdditives.some((a) => a.id === "e110"));
  console.log("  ✓ EU Verdict: RESTRICTED_WARNING_REQUIRED");
  console.log("  ✓ Detected Southampton Dye: Sunset Yellow FCF");

  passedTests++;
  console.log("--> Test 2 Passed!\n");
}

// Test 3: Southampton dye WITH statutory EU warning present
{
  console.log("Test 3: Annex V dye WITH statutory warning included on label");
  const input = "Water, sugar, citric acid, tartrazine (E102). Warning: may have an adverse effect on activity and attention in children.";
  const result = analyzeIngredients(input);

  assert.strictEqual(
    result.euCompliance.verdict,
    "COMPLIANT",
    `Expected COMPLIANT because warning is present, got ${result.euCompliance.verdict}`
  );
  assert.strictEqual(result.euCompliance.title, "No EU-Banned Additives Detected");
  assert.strictEqual(result.euCompliance.pill, "NO BANNED ADDITIVES");
  console.log("  ✓ EU Verdict: COMPLIANT (Warning acknowledged, No EU-Banned Additives Detected)");

  passedTests++;
  console.log("--> Test 3 Passed!\n");
}

// Test 4: Multiple FSSAI Veg-Dot Blindspots
{
  console.log("Test 4: Multiple animal/insect blindspots (Shellac 904, Beeswax 901, L-Cysteine 920)");
  const input = "Enriched flour, dough conditioner (INS 920), vegetable oil, glazing agent (904), yellow beeswax (INS 901)";
  const result = analyzeIngredients(input);

  assert.strictEqual(result.vegBlindspots.hasBlindspots, true);
  const blindspotIds = result.vegBlindspots.blindspots.map((b) => b.id);
  assert(blindspotIds.includes("ins920"), "Expected INS 920 (L-Cysteine)");
  assert(blindspotIds.includes("ins904"), "Expected INS 904 (Shellac)");
  assert(blindspotIds.includes("ins901"), "Expected INS 901 (Beeswax)");
  console.log("  ✓ Flagged Blindspots:", result.vegBlindspots.blindspots.map((b) => b.name).join(", "));

  passedTests++;
  console.log("--> Test 4 Passed!\n");
}

// Test 5: India-Banned additive (Potassium Bromate INS 924)
{
  console.log("Test 5: FSSAI-Banned additive detection (Potassium Bromate INS 924)");
  const input = "Refined wheat flour, baker's yeast, potassium bromate (INS 924), salt, water";
  const result = analyzeIngredients(input);

  assert(result.flaggedAdditives.some((a) => a.id === "ins924"));
  const bromate = result.flaggedAdditives.find((a) => a.id === "ins924");
  assert.strictEqual(bromate.fssaiStatus, "BANNED_2016");
  console.log("  ✓ Caught India-banned additive:", bromate.name, `(${bromate.fssaiCitation})`);

  passedTests++;
  console.log("--> Test 5 Passed!\n");
}

// Test 6: Clean natural food list (NOVA 1)
{
  console.log("Test 6: Clean natural food list (NOVA 1)");
  const input = "100% whole grain rolled oats, chia seeds, dried blueberries";
  const result = analyzeIngredients(input);

  assert.strictEqual(result.euCompliance.verdict, "COMPLIANT");
  assert.strictEqual(result.euCompliance.title, "No EU-Banned Additives Detected");
  assert.strictEqual(result.euCompliance.pill, "NO BANNED ADDITIVES");
  assert.strictEqual(result.euCompliance.hasRestrictedAdditives, false);
  assert.strictEqual(result.flaggedAdditives.length, 0);
  assert.strictEqual(result.hiddenSugars.detectedCount, 0);
  assert.strictEqual(result.novaGroup.group, 1);
  console.log("  ✓ Clean Food Verified: Compliant (No Banned Additives), 0 Additives, NOVA 1");

  passedTests++;
  console.log("--> Test 6 Passed!\n");
}

// Test 7: TBHQ detection, EU restriction note, and exact NOVA triggers attribution
{
  console.log("Test 7: TBHQ Detection, EU Restriction & Exact Trigger Attribution (Verification Step 1)");
  const input =
    "Popped corn 88.7%, refined edible palmolein oil (tbhq) iodized salt nature identical flavour, butter table butter 0.07% and beta carotene, contains milk and it's products.";
  const result = analyzeIngredients(input);

  // 1. TBHQ must be detected
  const tbhq = result.flaggedAdditives.find((a) => a.id === "ins319");
  assert(tbhq, "Expected TBHQ (ins319) to be detected");
  assert.strictEqual(tbhq.euStatus, "RESTRICTED", "Expected TBHQ euStatus to be RESTRICTED");
  console.log("  ✓ TBHQ detected with EU status:", tbhq.euStatus);

  // 2. Surfaced with EU restriction note
  assert.strictEqual(result.euCompliance.hasRestrictedAdditives, true, "Expected hasRestrictedAdditives to be true");
  assert(
    result.euCompliance.cautionNote && result.euCompliance.cautionNote.includes("TBHQ"),
    "Expected cautionNote mentioning TBHQ"
  );
  console.log("  ✓ EU Compliance caution note surfaced:", result.euCompliance.cautionNote);

  // 3. Scientifically defensible title & pill
  assert.strictEqual(result.euCompliance.title, "No EU-Banned Additives Detected");
  assert.strictEqual(result.euCompliance.pill, "NO BANNED ADDITIVES");
  console.log("  ✓ Title & Pill:", result.euCompliance.title, "/", result.euCompliance.pill);

  // 4. novaTriggers explicitly includes palmolein oil, tbhq, and nature identical flavour
  assert(
    result.novaTriggers.includes("palmolein oil"),
    `Expected novaTriggers to include 'palmolein oil', got: ${JSON.stringify(result.novaTriggers)}`
  );
  assert(
    result.novaTriggers.includes("tbhq"),
    `Expected novaTriggers to include 'tbhq', got: ${JSON.stringify(result.novaTriggers)}`
  );
  assert(
    result.novaTriggers.includes("nature identical flavour"),
    `Expected novaTriggers to include 'nature identical flavour', got: ${JSON.stringify(result.novaTriggers)}`
  );
  console.log("  ✓ novaTriggers verified:", result.novaTriggers);

  passedTests++;
  console.log("--> Test 7 Passed!\n");
}

// Test 8: Custom Two-Item Comparison (EU-Banned Ultra-Processed vs. Clean Whole Food)
{
  console.log("Test 8: Side-by-Side Custom Comparison (Banned Drink Mix vs. Clean Whole Food)");
  const comp = compareTwoProducts(
    {
      name: "Instant Drink Mix",
      ingredientsText: "Sugar, Colours (INS 171, INS 102), Maltodextrin, Artificial Sweetener (INS 955)",
    },
    {
      name: "Organic Whole Oats",
      ingredientsText: "Wholegrain rolled oats, Almonds, Raisins",
    }
  );

  assert.strictEqual(comp.comparison.cleanerOption, "B", "Expected clean Item B to rank cleaner");
  assert.strictEqual(comp.itemA.analysis.euCompliance.verdict, "NON_COMPLIANT");
  assert.strictEqual(comp.itemB.analysis.euCompliance.verdict, "COMPLIANT");
  assert.strictEqual(comp.comparison.sharedAdditives.length, 0, "Expected 0 shared additives");
  assert(comp.comparison.uniqueToA.some((a) => a.id === "e171"), "Expected E171 in uniqueToA");
  assert.strictEqual(comp.comparison.uniqueToB.length, 0, "Expected 0 additives uniqueToB");
  console.log("  ✓ Verdict:", comp.comparison.summaryHeadline);

  passedTests++;
  console.log("--> Test 8 Passed!\n");
}

// Test 9: Custom Two-Item Comparison (Shared & Unique Additives Set Diff)
{
  console.log("Test 9: Side-by-Side Shared vs. Unique Additive Diff");
  const comp = compareTwoProducts(
    {
      name: "Snack A (Palmolein + TBHQ)",
      ingredientsText: "Potatoes, Edible Vegetable Oil (Palmolein), Iodized Salt, Antioxidant (INS 319)",
    },
    {
      name: "Snack B (Palmolein + Tartrazine)",
      ingredientsText: "Corn, Refined Palmolein Oil, Salt, Colour (INS 102)",
    }
  );

  assert(comp.comparison.sharedAdditives.some((a) => a.id === "palmoil"), "Expected shared palmolein oil");
  assert(comp.comparison.uniqueToA.some((a) => a.id === "ins319"), "Expected TBHQ unique to Snack A");
  assert(comp.comparison.uniqueToB.some((a) => a.id === "e102"), "Expected Tartrazine unique to Snack B");
  assert.strictEqual(comp.comparison.cleanerOption, "A", "Expected Snack A (passes Annex V check) vs Snack B (Annex V warning required)");
  console.log("  ✓ Shared:", comp.comparison.sharedAdditives.map((a) => a.name));
  console.log("  ✓ Unique A:", comp.comparison.uniqueToA.map((a) => a.name));
  console.log("  ✓ Unique B:", comp.comparison.uniqueToB.map((a) => a.name));

  passedTests++;
  console.log("--> Test 9 Passed!\n");
}

// Test 10: Mixed trade-offs comparison (Cookies with Shellac + Sugar Splitting vs Popcorn with TBHQ)
{
  console.log("Test 10: Trade-Off Comparison Summary Accuracy (Cookies vs. Popcorn)");
  const comp = compareTwoProducts(
    {
      name: "Chocolate Cream Cookies",
      ingredientsText:
        "Refined Wheat Flour, Sugar, Refined Palmolein Oil, Invert Sugar Syrup, Liquid Glucose, Emulsifiers (INS 322, INS 471), Glazing Agent (INS 904)",
    },
    {
      name: "Packaged Butter Popcorn",
      ingredientsText:
        "Popped corn 88.7%, refined edible palmolein oil (tbhq), iodized salt, nature identical flavour",
    }
  );

  assert.strictEqual(comp.comparison.cleanerOption, "TRADE_OFF", "Expected TRADE_OFF for mixed pros/cons");
  assert(comp.comparison.summaryHeadline.includes("Mixed trade-offs"), "Expected explicit trade-offs summary");
  console.log("  ✓ Summary:", comp.comparison.summaryHeadline);

  passedTests++;
  console.log("--> Test 10 Passed!\n");
}

console.log("=================================================");
console.log(`All ${passedTests} Unit Tests Passed Successfully!`);
console.log("=================================================");
