/**
 * Module 2: Ingredient Intelligence Engine (Phase 3)
 * Completely independent from nutrition calculation.
 *
 * Provides:
 * - Ingredient identification & plain-language explanations (via ingredientKnowledge.json)
 * - Expanded hidden sugar detection with why-categorized explanations
 * - Allergen detection distinguishing explicitly declared vs possible ingredient matches
 * - Additive intelligence linked to the existing regulatoryRules.json database
 * - Improved provisional/automated NOVA processing indicator reliability
 */

const {
  getIngredientKnowledge,
  getAllergens,
  getHiddenSugars,
  getRegulatoryRules,
} = require("../data/dataLoader");
const { parseLabel, normalizeLabelText } = require("./labelParserService");
const {
  detectAdditives,
  detectHiddenSugars,
  detectVegDotBlindspots,
  calculateNovaGroup,
} = require("./ingredientAnalysisService");

function escapeRegex(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Matches ingredients against ingredientKnowledge.json and links regulatory references when available.
 */
function buildIngredientExplanations(rawText) {
  const text = normalizeLabelText(rawText);
  if (!text.trim()) return [];

  const knowledgeBase = getIngredientKnowledge();
  const rulesById = new Map(getRegulatoryRules().map((r) => [r.id, r]));
  const explanations = [];

  for (const entry of knowledgeBase) {
    const sortedAliases = [...(entry.aliases || [])].sort((a, b) => b.length - a.length);
    let matchedTerm = null;

    for (const alias of sortedAliases) {
      const escaped = escapeRegex(alias).replace(/\\\s\+/g, "\\s+");
      const pattern = new RegExp(`\\b${escaped}\\b`, "i");
      const match = text.match(pattern);
      if (match) {
        matchedTerm = match[0].trim();
        break;
      }
    }

    if (matchedTerm) {
      const rule = entry.regulatoryRef ? rulesById.get(entry.regulatoryRef) || null : null;
      explanations.push({
        id: entry.id,
        name: entry.canonicalName,
        category: entry.category,
        matchedTerm,
        commonPurpose: entry.commonPurpose,
        labelInfo: entry.labelInfo,
        regulatoryRef: rule
          ? {
              id: rule.id,
              code: rule.code,
              fssaiStatus: rule.fssaiStatus,
              euStatus: rule.euStatus,
              fdaStatus: rule.fdaStatus,
              citation: rule.euCitation || rule.fssaiCitation || null,
            }
          : null,
      });
    }
  }

  return explanations;
}

/**
 * Enriches detected sugar sources with `whyCategorized` explanations from expanded hiddenSugars.json.
 */
function analyzeSugarSources(rawText) {
  const baseResult = detectHiddenSugars(rawText);
  const catalog = getHiddenSugars();
  const byName = new Map(catalog.map((s) => [s.canonicalName, s]));

  const sources = baseResult.detectedSugars.map((s) => {
    const entry = byName.get(s.canonicalName);
    return {
      ...s,
      whyCategorized:
        entry?.whyCategorized ||
        "Categorized as an added sugar source or sweetener contributing to caloric sugar load.",
    };
  });

  return {
    ...baseResult,
    detectedSugars: sources,
    quantityDisclaimer:
      "Presence of a sugar source or sweetener does NOT reveal its exact quantity. Check Total Sugars and Added Sugars in Nutrition Facts.",
  };
}

/**
 * Detects allergens while strictly separating:
 *   1. Explicitly declared allergen statements ("Contains milk", "May contain peanuts")
 *   2. Possible ingredient-based matches ("whey powder", "maida", "soy lecithin")
 *
 * Never claims a product is allergen-free when nothing is matched.
 */
function detectAllergens(rawText, explicitDeclaredList = []) {
  const text = normalizeLabelText(rawText);
  const allergenDb = getAllergens();
  const safetyDisclaimer =
    "Absence of a detected allergen does NOT guarantee this product is allergen-free. OCR errors or omitted cross-contact advisories may prevent detection — always verify the physical pack.";

  if (!text.trim() && (!explicitDeclaredList || explicitDeclaredList.length === 0)) {
    return {
      declared: [],
      possibleIngredientMatches: [],
      totalDetected: 0,
      hasAnyMatch: false,
      safetyDisclaimer,
    };
  }

  // Gather explicit declaration statements (e.g. "Contains milk, soy", "May contain peanuts")
  const declarationMatches = text.match(
    /\b(?:allergen\s*(?:advice|info(?:rmation)?)\s*[:\-]?\s*|(?:contains|may\s+contain)\s+)[^.;\n]+/gi
  ) || [];
  const combinedDeclaredText = [
    ...declarationMatches,
    ...(Array.isArray(explicitDeclaredList) ? explicitDeclaredList : []),
  ].join(" ; ");

  const declared = [];
  const possibleIngredientMatches = [];

  for (const allergen of allergenDb) {
    // 1. Check explicitly declared allergen block first
    let declaredMatch = null;
    for (const term of allergen.declaredTerms || []) {
      const pattern = new RegExp(`\\b${escapeRegex(term)}\\b`, "i");
      const m = combinedDeclaredText.match(pattern);
      if (m) {
        declaredMatch = m[0];
        break;
      }
    }

    if (declaredMatch) {
      declared.push({
        id: allergen.id,
        name: allergen.name,
        matchType: "declared",
        matchedTerm: declaredMatch,
        note: allergen.note,
      });
      continue;
    }

    // 2. Otherwise check ingredient-level aliases for possible match
    const sortedAliases = [...(allergen.ingredientAliases || [])].sort(
      (a, b) => b.length - a.length
    );
    let ingredientMatch = null;
    for (const alias of sortedAliases) {
      const pattern = new RegExp(`\\b${escapeRegex(alias)}\\b`, "i");
      const m = text.match(pattern);
      if (m) {
        ingredientMatch = m[0];
        break;
      }
    }

    if (ingredientMatch) {
      possibleIngredientMatches.push({
        id: allergen.id,
        name: allergen.name,
        matchType: "possible_ingredient_match",
        matchedTerm: ingredientMatch,
        note: `Matched ingredient term "${ingredientMatch}" — confirm on the physical label's allergen statement.`,
      });
    }
  }

  const totalDetected = declared.length + possibleIngredientMatches.length;

  return {
    declared,
    possibleIngredientMatches,
    totalDetected,
    hasAnyMatch: totalDetected > 0,
    safetyDisclaimer,
  };
}

/**
 * Enriches detected additives with purpose, identifiers, and linked regulatory citations.
 */
function buildAdditiveIntelligence(flaggedAdditives) {
  return (flaggedAdditives || []).map((item) => ({
    id: item.id,
    code: item.code,
    name: item.name,
    category: item.category,
    commonPurpose: item.category,
    matchedSnippet: item.matchedSnippet,
    classification: item.classification,
    riskLevel: item.riskLevel,
    explanation: item.explanation,
    regulatoryLinks: {
      fssai: { status: item.fssaiStatus, citation: item.fssaiCitation },
      eu: { status: item.euStatus, citation: item.euCitation },
      fda: { status: item.fdaStatus, citation: item.fdaCitation },
    },
  }));
}

/**
 * Wraps the existing NOVA processing calculation with reliability & provisional safeguards.
 * Never treats an automated indicator as a confirmed laboratory/expert classification.
 * Flags single-marker or unverified-OCR cases as PROVISIONAL.
 */
function assessProcessingIndicator(flaggedAdditives, sugarResult, rawText, options = {}) {
  const baseNova = calculateNovaGroup(flaggedAdditives, sugarResult, rawText);
  const evidenceCount = (baseNova.novaTriggers || []).length;
  const isUnverifiedOcr = options.source === "ocr" && !options.verified;
  const isVeryShortText = String(rawText || "").trim().length < 25;

  let evidenceStrength = "MODERATE";
  let isProvisional = false;
  const reliabilityNotes = [];

  if (isUnverifiedOcr) {
    isProvisional = true;
    evidenceStrength = "PROVISIONAL";
    reliabilityNotes.push("Based on unverified OCR text — confirm ingredients before relying on this indication.");
  }

  if (isVeryShortText) {
    isProvisional = true;
    evidenceStrength = "PROVISIONAL";
    reliabilityNotes.push("Short or potentially incomplete ingredient list reduces processing confidence.");
  }

  if (baseNova.group === 4) {
    if (evidenceCount <= 1) {
      isProvisional = true;
      evidenceStrength = "PROVISIONAL";
      reliabilityNotes.push(
        "Only 1 processing marker was detected. NutriVision does not treat a single ingredient as a confirmed NOVA-4 classification."
      );
    } else if (evidenceCount === 2 && !isProvisional) {
      evidenceStrength = "MODERATE";
    } else if (evidenceCount >= 3 && !isProvisional) {
      evidenceStrength = "STRONG";
    }
  } else if (!isProvisional) {
    evidenceStrength = evidenceCount === 0 && !isVeryShortText ? "MODERATE" : "PROVISIONAL";
  }

  return {
    ...baseNova,
    classificationType: "automated_indication",
    isProvisional,
    evidenceCount,
    evidenceStrength,
    reliabilityNotes,
    disclaimer:
      "Automated NOVA indication derived from declared ingredient text only — not a confirmed expert or laboratory classification.",
  };
}

/**
 * Main entry point for Module 2: Ingredient Intelligence Engine.
 */
function analyzeIngredientIntelligence(rawText, options = {}) {
  const parsedLabel = parseLabel(rawText);
  const text = parsedLabel.rawText;
  const flaggedAdditives = detectAdditives(text);
  const sugarSources = analyzeSugarSources(text);
  const vegBlindspots = detectVegDotBlindspots(flaggedAdditives);
  const allergens = detectAllergens(text, options.declaredAllergens || parsedLabel.declaredAllergens);
  const additiveIntelligence = buildAdditiveIntelligence(flaggedAdditives);
  const ingredientExplanations = buildIngredientExplanations(text);
  const processingIndicator = assessProcessingIndicator(
    flaggedAdditives,
    sugarSources,
    text,
    options
  );

  return {
    analyzedAt: new Date().toISOString(),
    parsedLabel,
    ingredientExplanations,
    additives: additiveIntelligence,
    sugarSources,
    allergens,
    vegBlindspots,
    processingIndicator,
    disclaimer:
      "Based strictly on declared label ingredients. Does not verify actual chemical composition, undeclared processing aids, or provide medical advice.",
  };
}

module.exports = {
  buildIngredientExplanations,
  analyzeSugarSources,
  detectAllergens,
  buildAdditiveIntelligence,
  assessProcessingIndicator,
  analyzeIngredientIntelligence,
};
