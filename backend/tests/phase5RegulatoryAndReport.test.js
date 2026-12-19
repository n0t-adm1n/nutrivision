const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync } = require("child_process");

const { getRegulatoryRules } = require("../data/dataLoader");
const { RESULT_LABELS, evaluateEuCompliance } = require("../services/regulatoryService");
const { detectAdditives } = require("../services/ingredientAnalysisService");
const { analyzeIngredients } = require("../services/analyzerService");
const { generateAuditReportPdf } = require("../services/pdfReportService");

console.log("=================================================");
console.log("Running NutriVision Phase 5 Reg & Report Tests...");
console.log("=================================================\n");

let passed = 0;

// Test 1: Regulatory schema completeness across all 26 entries
{
  const rules = getRegulatoryRules();
  assert(rules.length === 26, `Expected 26 rules, got ${rules.length}`);
  for (const r of rules) {
    assert(Array.isArray(r.jurisdictions) && r.jurisdictions.length === 3, `Rule ${r.id} missing 3 jurisdictions`);
    const names = r.jurisdictions.map((j) => j.jurisdiction);
    assert(names.includes("India - FSSAI"));
    assert(names.includes("European Union"));
    assert(names.includes("United States - FDA"));
    for (const j of r.jurisdictions) {
      assert("foodCategory" in j && "status" in j && "maxPermittedLevel" in j);
      assert("regulationName" in j && "officialUrl" in j && "effectiveDate" in j);
      assert("lastVerifiedDate" in j && "verificationStatus" in j);
    }
  }
  console.log("  ✓ Test 1: All 26 regulatory rules expose full 3-jurisdiction schema");
  passed++;
}

// Test 2: Cautious labels for empty, clean, warning, banned, and category-restricted cases
{
  const empty = evaluateEuCompliance([], "");
  assert.strictEqual(empty.verdict, "INSUFFICIENT_INFO");
  assert.strictEqual(empty.statusLabel, RESULT_LABELS.INSUFFICIENT_INFO);

  const clean = evaluateEuCompliance([], "Whole rolled oats, almonds");
  assert.strictEqual(clean.statusLabel, RESULT_LABELS.NO_TRIGGER);

  const bannedText = "Sugar, Titanium Dioxide (E171)";
  const banned = evaluateEuCompliance(detectAdditives(bannedText), bannedText);
  assert.strictEqual(banned.statusLabel, RESULT_LABELS.POTENTIAL_VIOLATION);

  const warnText = "Water, Sugar, Sunset Yellow (INS 110)";
  const warn = evaluateEuCompliance(detectAdditives(warnText), warnText);
  assert.strictEqual(warn.statusLabel, RESULT_LABELS.WARNING_OR_RESTRICTION);

  const tbhqText = "Potatoes, Palmolein Oil, Antioxidant (INS 319)";
  const tbhq = evaluateEuCompliance(detectAdditives(tbhqText), tbhqText);
  assert.strictEqual(tbhq.statusLabel, RESULT_LABELS.WARNING_OR_RESTRICTION);

  // Neutral additive with no EU ban/restriction -> NO_MATCHING_ISSUE
  const msgText = "Water, Monosodium Glutamate (INS 621)";
  const msg = evaluateEuCompliance(detectAdditives(msgText), msgText);
  assert.strictEqual(msg.statusLabel, RESULT_LABELS.NO_MATCHING_ISSUE);

  console.log("  ✓ Test 2: All 5 cautious Phase 5 regulatory status labels verified");
  passed++;
}

// Test 3: Traceable findings explain rule, jurisdiction, why, missing concentration & verification flag
{
  const text = "Potatoes, Palmolein Oil, Antioxidant (INS 319), Erythrosine (INS 127)";
  const analysis = analyzeIngredients(text);
  const findings = analysis.euCompliance.regulatoryFindings;
  assert(findings.length >= 6, `Expected >= 6 jurisdiction findings, got ${findings.length}`);

  const tbhqEu = findings.find((f) => f.ruleId === "ins319" && f.jurisdiction === "European Union");
  assert(tbhqEu, "Expected EU finding for TBHQ");
  assert.strictEqual(tbhqEu.statusLabel, RESULT_LABELS.WARNING_OR_RESTRICTION);
  assert(tbhqEu.missingInformation.some((m) => m.includes("concentration")));
  assert.strictEqual(tbhqEu.requiresManualVerification, true);
  assert(tbhqEu.regulationReference.includes("1333/2008"));

  const e127Us = findings.find((f) => f.ruleId === "e127" && f.jurisdiction === "United States - FDA");
  assert(e127Us && e127Us.requiresManualVerification === true);
  console.log("  ✓ Test 3: Traceable jurisdiction findings & category-specific limits verified");
  passed++;
}

// Test 4: PDF report generation + real pdfinfo & pdftotext validation
{
  const product = {
    productName: "Audit Test Snack",
    brand: "Test Brand",
    barcode: "8901491101837",
    countryOfOrigin: "India",
    servingSize: "30 g",
    source: "ocr",
    ingredients: {
      rawText: "Potatoes, Palmolein Oil, Antioxidant (INS 319), Sugar, Maltodextrin. Contains milk.",
      declaredAllergens: ["Contains milk"],
    },
    nutrition: {
      available: true,
      basis: "100g",
      servingSize: "30 g",
      valuesPer100g: {
        energyKcal: 554, energyKj: 2311, fat: 35.5, saturatedFat: 14, transFat: 0,
        carbohydrates: 51.7, sugars: 2.6, addedSugars: null, fiber: null, proteins: 7, salt: null, sodium: 0.204,
      },
    },
    verification: {
      status: "unverified_ocr",
      verified: false,
      confidence: 72,
      confidenceLevel: "MEDIUM",
    },
  };

  const analysis = analyzeIngredients(product.ingredients.rawText, {
    source: "ocr",
    verified: false,
    ocrConfidence: 72,
    confidenceLevel: "MEDIUM",
    nutrition: product.nutrition,
    declaredAllergens: product.ingredients.declaredAllergens,
  });

  const pdfBuffer = generateAuditReportPdf({ product, analysis });
  assert(Buffer.isBuffer(pdfBuffer) && pdfBuffer.length > 2000, "Expected valid non-trivial PDF buffer");
  assert(pdfBuffer.slice(0, 8).toString("latin1").startsWith("%PDF-1.4"), "Expected %PDF-1.4 header");

  const tmpPdf = path.join(os.tmpdir(), `nutrivision-phase5-test-${Date.now()}.pdf`);
  fs.writeFileSync(tmpPdf, pdfBuffer);
  try {
    const infoOut = execFileSync("pdfinfo", [tmpPdf], { encoding: "utf-8" });
    assert(/Pages:\s+[1-9]/.test(infoOut), `Invalid PDF page count:\n${infoOut}`);

    const textOut = execFileSync("pdftotext", [tmpPdf, "-"], { encoding: "utf-8" });
    for (const heading of [
      "1. PRODUCT INFORMATION",
      "2. BARCODE & BRAND",
      "3. INFORMATION SOURCE",
      "4. OCR & VERIFICATION STATUS",
      "5. EXTRACTED INGREDIENT DECLARATION",
      "6. DECLARED NUTRITIONAL INFORMATION",
      "7. NUTRITION ANALYSIS",
      "8. DETECTED ADDITIVES",
      "9. DECLARED ALLERGENS",
      "10. HIDDEN SUGAR FINDINGS",
      "11. PROCESSING INDICATORS",
      "12. REGULATORY FINDINGS",
      "13. RELEVANT REFERENCES & SOURCE URLS",
      "14. LIMITATIONS & DISCLAIMERS",
    ]) {
      assert(textOut.includes(heading), `Missing section in generated PDF: ${heading}`);
    }
    assert(textOut.includes("Not declared"), "Missing fields must print 'Not declared' rather than 0");
    assert(textOut.includes("Audit Test Snack"));
    assert(textOut.includes("8901491101837"));
    assert(textOut.includes("unverified_ocr"));
    console.log("  ✓ Test 4: PDF 1.4 valid via pdfinfo + all 14 sections verified via pdftotext");
    passed++;
  } finally {
    if (fs.existsSync(tmpPdf)) fs.unlinkSync(tmpPdf);
  }
}

console.log(`\nAll ${passed} Phase 5 Regulatory & Report Tests Passed Successfully!`);
