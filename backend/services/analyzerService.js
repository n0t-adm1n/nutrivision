/**
 * Analysis Orchestrator Facade
 * Composes independent Phase 1 services:
 *  - labelParserService
 *  - ingredientAnalysisService
 *  - nutritionAnalysisService
 *  - regulatoryService
 *  - productModel
 *
 * Preserves all original exports and response fields for full backwards compatibility.
 */

const { parseLabel, normalizeLabelText } = require("./labelParserService");
const {
  detectAdditives,
  detectHiddenSugars,
  detectVegDotBlindspots,
  calculateNovaGroup,
} = require("./ingredientAnalysisService");
const { analyzeNutrition } = require("./nutritionAnalysisService");
const { analyzeIngredientIntelligence } = require("./ingredientIntelligenceService");
const {
  categorizeAdditives,
  evaluateEuCompliance,
  getStatutoryVerdictSeverity,
} = require("./regulatoryService");
const { createVerificationState } = require("../models/productModel");

/**
 * Main analysis orchestrator.
 * @param {string} rawText - Declared ingredients string
 * @param {object} [options] - Optional verification/nutrition context
 */
function analyzeIngredients(rawText, options = {}) {
  const parsedLabel = parseLabel(rawText);
  const text = parsedLabel.rawText;

  const flaggedAdditives = detectAdditives(text);
  const hiddenSugarsResult = detectHiddenSugars(text);
  const vegBlindspots = detectVegDotBlindspots(flaggedAdditives);
  const euCompliance = evaluateEuCompliance(
    flaggedAdditives,
    text,
    parsedLabel.declaredWarnings
  );
  const novaGroup = calculateNovaGroup(flaggedAdditives, hiddenSugarsResult, text);
  const nutritionAnalysis = analyzeNutrition(options.nutrition || null);
  const ingredientIntelligence = analyzeIngredientIntelligence(text, {
    source: options.source || "manual",
    verified: Boolean(options.verified),
    declaredAllergens: options.declaredAllergens || parsedLabel.declaredAllergens,
  });
  const categorized = categorizeAdditives(flaggedAdditives);

  const verification = createVerificationState({
    source: options.source || "manual",
    verified: Boolean(options.verified),
    ocrConfidence: options.ocrConfidence,
    confidenceLevel: options.confidenceLevel,
    warnings: options.warnings,
  });

  // Exact triggers for every audit category
  const novaTriggers = novaGroup.novaTriggers || [];
  const bannedAdditives = categorized.euBanned;
  const restrictedAdditives = categorized.euRestricted;
  const sugarTriggers = hiddenSugarsResult.sugarTriggers || [];
  const vegBlindspotTriggers = vegBlindspots.vegBlindspotTriggers || [];

  return {
    analyzedAt: new Date().toISOString(),
    characterCount: text.length,
    rawText: text,
    parsedLabel,
    verification,
    nutritionAnalysis,
    ingredientIntelligence,
    euCompliance,
    novaGroup,
    flaggedAdditives,
    categorized,
    hiddenSugars: hiddenSugarsResult,
    vegBlindspots,
    // Exact audit category triggers
    novaTriggers,
    bannedAdditives,
    restrictedAdditives,
    sugarTriggers,
    vegBlindspotTriggers,
    summaryMetrics: {
      totalFlaggedAdditives: flaggedAdditives.length,
      euBannedCount: categorized.euBanned.length,
      annexVDyeCount: categorized.annexVDyes.length,
      euRestrictedCount: categorized.euRestricted.length,
      hiddenSugarsCount: hiddenSugarsResult.detectedCount,
      vegBlindspotCount: vegBlindspots.blindspots.length,
      novaGroupNumber: novaGroup.group,
    },
  };
}

/**
 * Compares two product ingredient lists side-by-side and computes deterministic diffs.
 */
function compareTwoProducts(itemA = {}, itemB = {}) {
  const nameA = (itemA.name && String(itemA.name).trim()) || "Item A";
  const nameB = (itemB.name && String(itemB.name).trim()) || "Item B";
  const textA = normalizeLabelText(itemA.ingredientsText);
  const textB = normalizeLabelText(itemB.ingredientsText);

  const analysisA = analyzeIngredients(textA, {
    source: itemA.source || "manual",
    verified: Boolean(itemA.verified),
    ocrConfidence: itemA.ocrConfidence,
    nutrition: itemA.nutrition || null,
  });
  const analysisB = analyzeIngredients(textB, {
    source: itemB.source || "manual",
    verified: Boolean(itemB.verified),
    ocrConfidence: itemB.ocrConfidence,
    nutrition: itemB.nutrition || null,
  });

  const mapA = new Map(analysisA.flaggedAdditives.map((a) => [a.id, a]));
  const mapB = new Map(analysisB.flaggedAdditives.map((b) => [b.id, b]));

  const sharedAdditives = [];
  const uniqueToA = [];
  const uniqueToB = [];

  for (const [id, additive] of mapA.entries()) {
    if (mapB.has(id)) {
      sharedAdditives.push(additive);
    } else {
      uniqueToA.push(additive);
    }
  }

  for (const [id, additive] of mapB.entries()) {
    if (!mapA.has(id)) {
      uniqueToB.push(additive);
    }
  }

  const severityA = getStatutoryVerdictSeverity(analysisA.euCompliance);
  const severityB = getStatutoryVerdictSeverity(analysisB.euCompliance);
  const restrictedA = analysisA.summaryMetrics.euRestrictedCount;
  const restrictedB = analysisB.summaryMetrics.euRestrictedCount;
  const addCountA = analysisA.summaryMetrics.totalFlaggedAdditives;
  const addCountB = analysisB.summaryMetrics.totalFlaggedAdditives;
  const vegA = analysisA.vegBlindspots.hasBlindspots;
  const vegB = analysisB.vegBlindspots.hasBlindspots;
  const novaA = analysisA.novaGroup.group;
  const novaB = analysisB.novaGroup.group;
  const sugarA = analysisA.hiddenSugars.detectedCount;
  const sugarB = analysisB.hiddenSugars.detectedCount;

  const prosA = [];
  const prosB = [];

  if (severityA !== severityB) {
    (severityA < severityB ? prosA : prosB).push(
      "avoids EU-banned additives / mandatory Annex V child warnings"
    );
  }
  if (restrictedA !== restrictedB) {
    (restrictedA < restrictedB ? prosA : prosB).push(
      "no EU category-restricted additives"
    );
  }
  if (addCountA !== addCountB) {
    const diffAdd = Math.abs(addCountA - addCountB);
    (addCountA < addCountB ? prosA : prosB).push(
      `${diffAdd} fewer flagged additive${diffAdd > 1 ? "s" : ""}`
    );
  }
  if (vegA !== vegB) {
    (!vegA ? prosA : prosB).push("veg-dot safe");
  }
  if (novaA !== novaB) {
    (novaA < novaB ? prosA : prosB).push(
      `lower NOVA tier (Group ${Math.min(novaA, novaB)} vs ${Math.max(novaA, novaB)})`
    );
  }
  if (sugarA !== sugarB) {
    const diffSugar = Math.abs(sugarA - sugarB);
    (sugarA < sugarB ? prosA : prosB).push(
      `${diffSugar} fewer sugar stream${diffSugar > 1 ? "s" : ""}`
    );
  }

  let cleanerOption = "TIE";
  let summaryHeadline = "";

  if (prosA.length > 0 && prosB.length === 0) {
    cleanerOption = "A";
    summaryHeadline = `${nameA} has fewer regulatory flags overall: ${prosA.join(", ")}.`;
  } else if (prosB.length > 0 && prosA.length === 0) {
    cleanerOption = "B";
    summaryHeadline = `${nameB} has fewer regulatory flags overall: ${prosB.join(", ")}.`;
  } else if (prosA.length > 0 && prosB.length > 0) {
    if (severityA !== severityB) {
      cleanerOption = severityA < severityB ? "A" : "B";
      const winnerName = cleanerOption === "A" ? nameA : nameB;
      const winnerPros = cleanerOption === "A" ? prosA : prosB;
      const loserName = cleanerOption === "A" ? nameB : nameA;
      const loserPros = cleanerOption === "A" ? prosB : prosA;
      summaryHeadline = `${winnerName} meets EU shelf rules (${winnerPros.join(", ")}), though ${loserName} has trade-off advantages (${loserPros.join(", ")}).`;
    } else {
      cleanerOption = "TRADE_OFF";
      summaryHeadline = `Mixed trade-offs — ${nameA}: ${prosA.join(", ")} · ${nameB}: ${prosB.join(", ")}.`;
    }
  } else {
    summaryHeadline = `${nameA} and ${nameB} show an equivalent overall regulatory & additive footprint (${addCountA} flagged additives each).`;
  }

  return {
    comparedAt: new Date().toISOString(),
    itemA: { name: nameA, analysis: analysisA },
    itemB: { name: nameB, analysis: analysisB },
    comparison: {
      cleanerOption,
      summaryHeadline,
      prosA,
      prosB,
      sharedAdditives,
      uniqueToA,
      uniqueToB,
      metricsDiff: {
        additiveCountA: addCountA,
        additiveCountB: addCountB,
        sugarCountA: sugarA,
        sugarCountB: sugarB,
        novaGroupA: novaA,
        novaGroupB: novaB,
      },
    },
  };
}

module.exports = {
  analyzeIngredients,
  compareTwoProducts,
  detectAdditives,
  detectHiddenSugars,
  detectVegDotBlindspots,
  evaluateEuCompliance,
  calculateNovaGroup,
};
