/**
 * Ingredient Analysis Service
 * Detects additives (INS/E numbers & chemical aliases), hidden sugars/sugar splitting,
 * FSSAI vegetarian-dot blindspots, and estimated NOVA processing tier.
 */

const { getRegulatoryRules, getHiddenSugars } = require("../data/dataLoader");
const { normalizeLabelText } = require("./labelParserService");

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Deterministic detection of additives using code patterns, parenthetical numbers, and aliases.
 */
function detectAdditives(text) {
  if (!text || typeof text !== "string") return [];

  const regulatoryRules = getRegulatoryRules();
  const matchedRules = new Map();

  for (const rule of regulatoryRules) {
    let matched = false;
    let matchSnippet = "";

    // Check longer phrases first for exact attribution
    const sortedAliases = [...rule.aliases].sort((a, b) => b.length - a.length);
    for (const alias of sortedAliases) {
      let pattern;
      const cleanAlias = alias.trim();

      if (/^(?:INS|E)\s*\d+[a-z]?$/i.test(cleanAlias)) {
        const numPart = cleanAlias.replace(/^(?:INS|E)\s*/i, "");
        pattern = new RegExp(`\\b(?:INS|E)[-\\s]?${numPart}\\b`, "i");
      } else if (/^\d+[a-z]?$/.test(cleanAlias)) {
        // Plain numeric code e.g. "171", "319", or "904" inside additive contexts
        pattern = new RegExp(
          `(?:\\[|\\(|,\\s*|&\\s*|and\\s*|\\b(?:ins|e)\\s*)${cleanAlias}(?:\\]|\\)|,\\s*|&\\s*|\\b)`,
          "i"
        );
      } else {
        // General text alias e.g. "Titanium Dioxide", "TBHQ", "Palmolein Oil"
        const escaped = escapeRegex(cleanAlias).replace(/\\\s\+/g, "\\s+");
        pattern = new RegExp(`\\b${escaped}\\b`, "i");
      }

      const match = text.match(pattern);
      if (match) {
        matched = true;
        matchSnippet = match[0];
        break;
      }
    }

    if (matched) {
      matchedRules.set(rule.id, {
        rule,
        matchedSnippet: matchSnippet.trim(),
      });
    }
  }

  return Array.from(matchedRules.values()).map(({ rule, matchedSnippet }) => ({
    id: rule.id,
    code: rule.code,
    name: rule.name,
    category: rule.category,
    matchedSnippet,
    classification: rule.classification,
    riskLevel: rule.riskLevel,
    euStatus: rule.euStatus,
    euDetails: rule.euDetails,
    euCitation: rule.euCitation,
    euWarningRequired: Boolean(rule.euWarningRequired),
    fssaiStatus: rule.fssaiStatus,
    fssaiDetails: rule.fssaiDetails,
    fssaiCitation: rule.fssaiCitation,
    fdaStatus: rule.fdaStatus,
    fdaDetails: rule.fdaDetails,
    fdaCitation: rule.fdaCitation,
    explanation: rule.explanation,
    isNova4: Boolean(rule.isNova4),
    verificationStatus: rule.verificationStatus || "requires_manual_verification",
    lastVerifiedDate: rule.lastVerifiedDate || null,
    jurisdictions: Array.isArray(rule.jurisdictions) ? rule.jurisdictions : [],
  }));
}

/**
 * Detects hidden sugars and sugar-splitting tactics.
 */
function detectHiddenSugars(text) {
  if (!text || typeof text !== "string") {
    return {
      detectedCount: 0,
      detectedSugars: [],
      sugarSplittingDetected: false,
      sugarTriggers: [],
      explanation: "No ingredients provided.",
    };
  }

  const hiddenSugars = getHiddenSugars();

  // Match longest aliases globally first and mask matched spans so phrases like
  // "Coconut Sugar" or "Invert Sugar Syrup" are not double-counted as plain "Sugar".
  const aliasCandidates = [];
  for (const sugar of hiddenSugars) {
    for (const alias of sugar.aliases) {
      aliasCandidates.push({ sugar, alias });
    }
  }
  aliasCandidates.sort((a, b) => b.alias.length - a.alias.length);

  let workingText = text;
  const detectedByCanonical = new Map();

  for (const { sugar, alias } of aliasCandidates) {
    const escaped = escapeRegex(alias).replace(/\\\s\+/g, "\\s+");
    const pattern = new RegExp(`\\b${escaped}\\b`, "gi");
    const matches = [...workingText.matchAll(pattern)];

    if (matches.length > 0) {
      if (!detectedByCanonical.has(sugar.canonicalName)) {
        detectedByCanonical.set(sugar.canonicalName, {
          canonicalName: sugar.canonicalName,
          type: sugar.type,
          matchedAlias: matches[0][0],
          risk: sugar.risk,
        });
      }

      // Mask matched spans with spaces to prevent shorter nested aliases from double-matching
      workingText = workingText.replace(pattern, (m) => " ".repeat(m.length));
    }
  }

  const detected = Array.from(detectedByCanonical.values());
  const sugarTriggers = detected.map((d) => d.matchedAlias.toLowerCase());

  const detectedCount = detected.length;
  const sugarSplittingDetected = detectedCount >= 2;

  let explanation = "";
  if (sugarSplittingDetected) {
    explanation = `Sugar splitting detected (${detectedCount} distinct sugar varieties identified). Food manufacturers split sugars into multiple forms (e.g. Table Sugar, Maltodextrin, Liquid Glucose) so no single sugar appears as the primary #1 ingredient on the label.`;
  } else if (detectedCount === 1) {
    explanation = `1 sugar/sweetener identified (${detected[0].canonicalName}).`;
  } else {
    explanation =
      "No added refined sugars or chemical caloric sweeteners detected in the ingredient text.";
  }

  return {
    detectedCount,
    detectedSugars: detected,
    sugarSplittingDetected,
    sugarTriggers,
    explanation,
  };
}

/**
 * Checks for FSSAI vegetarian logo blindspots (animal/insect additives exempt from brown dot).
 */
function detectVegDotBlindspots(flaggedAdditives) {
  const blindspots = flaggedAdditives.filter(
    (item) => item.classification === "VEG_DOT_BLINDSPOT"
  );

  const hasBlindspots = blindspots.length > 0;
  const vegBlindspotTriggers = blindspots.map((b) =>
    (b.matchedSnippet || b.name).toLowerCase()
  );
  let explanation = "";

  if (hasBlindspots) {
    const names = blindspots.map((b) => `${b.name} (${b.code})`).join(", ");
    explanation = `Alert for vegetarians: Under FSSAI Packaging & Labelling regulations, food additives, glazing agents, and processing aids derived from insects/animals (such as ${names}) are legally exempt from triggering India's mandatory Brown Non-Veg Dot. Products carrying the Green Veg Dot may still contain these animal-derived substances.`;
  } else {
    explanation = "No known animal/insect-derived additive blindspots detected.";
  }

  return {
    hasBlindspots,
    blindspots,
    vegBlindspotTriggers,
    explanation,
  };
}

/**
 * Calculates estimated NOVA processing group (1 to 4) and captures exact trigger tokens.
 */
function calculateNovaGroup(flaggedAdditives, hiddenSugarResult, rawText) {
  const reasons = [];
  const markersFound = [];
  const novaTriggers = [];

  for (const item of flaggedAdditives) {
    if (item.isNova4) {
      markersFound.push(`${item.name} (${item.code})`);
      reasons.push(
        `Contains industrial additive / cosmetic marker: ${item.name} (${item.category})`
      );
      novaTriggers.push(
        item.matchedSnippet ? item.matchedSnippet.toLowerCase() : item.name.toLowerCase()
      );
    }
  }

  for (const sugar of hiddenSugarResult.detectedSugars) {
    if (
      /maltodextrin|glucose syrup|liquid glucose|invert|hfcs|corn syrup/i.test(
        sugar.canonicalName
      )
    ) {
      markersFound.push(sugar.canonicalName);
      reasons.push(
        `Contains industrial hydrolyzed carbohydrate: ${sugar.canonicalName}`
      );
      if (sugar.matchedAlias) {
        novaTriggers.push(sugar.matchedAlias.toLowerCase());
      }
    }
  }

  const industrialPatterns = [
    /\b(?:nature\s+identical\s+flavou?r(?:ing)?(?:\s+substances)?)\b/gi,
    /\b(?:artificial\s+flavou?r(?:ing)?(?:\s+substances)?)\b/gi,
    /\b(?:flavou?ring(?:\s+substances)?)\b/gi,
    /\b(?:flavou?r\s+enhancers?)\b/gi,
    /\b(?:hydrogenated\s+[a-z\s]+|interesterified|fractionated|modified\s+starch)\b/gi,
    /\b(?:emulsifiers?|stabilizers?|thickeners?|acidity\s+regulators?|raising\s+agents?)\b/gi,
  ];

  for (const pattern of industrialPatterns) {
    const matches = rawText.match(pattern);
    if (matches) {
      for (const m of matches) {
        const cleanToken = m.trim().toLowerCase();
        if (!novaTriggers.includes(cleanToken)) {
          novaTriggers.push(cleanToken);
          markersFound.push(cleanToken);
          reasons.push(`Contains chemically modified / cosmetic ingredient: ${cleanToken}`);
        }
      }
    }
  }

  const uniqueTriggers = Array.from(new Set(novaTriggers));

  if (uniqueTriggers.length >= 1) {
    return {
      group: 4,
      title: "NOVA 4: Ultra-Processed Food (UPF)",
      badgeColor: "red",
      confidence: "HIGH",
      summary:
        "Industrial formulation typically containing 5+ ingredients with substances not used in domestic culinary preparations (e.g. cosmetic colorings, intense emulsifiers, high-intensity flavor enhancers, or fractionated industrial fats).",
      markersFound,
      novaTriggers: uniqueTriggers,
      reasons,
    };
  }

  if (
    hiddenSugarResult.detectedCount > 0 ||
    /\b(?:salt|oil|vinegar)\b/i.test(rawText)
  ) {
    return {
      group: 3,
      title: "NOVA 3: Processed Food",
      badgeColor: "amber",
      confidence: "MEDIUM",
      summary:
        "Relatively simple foods manufactured by adding culinary ingredients like salt, sugar, or oil to Group 1 foods (e.g. canned vegetables, cheese, cured meats).",
      markersFound: [],
      novaTriggers: [],
      reasons: ["Contains added culinary ingredients without cosmetic chemical markers."],
    };
  }

  return {
    group: 1,
    title: "NOVA 1: Unprocessed or Minimally Processed",
    badgeColor: "green",
    confidence: "MEDIUM",
    summary:
      "Natural agricultural or animal foods altered by processes such as drying, boiling, freezing, or pasteurization without added fats, sugars, or industrial additives.",
    markersFound: [],
    novaTriggers: [],
    reasons: ["No industrial additives, fractionated oils, or artificial sweeteners detected."],
  };
}

/**
 * Convenience wrapper running all ingredient-level checks without regulatory verdicting.
 */
function analyzeIngredientsOnly(rawText) {
  const text = normalizeLabelText(rawText);
  const flaggedAdditives = detectAdditives(text);
  const hiddenSugars = detectHiddenSugars(text);
  const vegBlindspots = detectVegDotBlindspots(flaggedAdditives);
  const novaGroup = calculateNovaGroup(flaggedAdditives, hiddenSugars, text);

  return {
    text,
    flaggedAdditives,
    hiddenSugars,
    vegBlindspots,
    novaGroup,
  };
}

module.exports = {
  detectAdditives,
  detectHiddenSugars,
  detectVegDotBlindspots,
  calculateNovaGroup,
  analyzeIngredientsOnly,
};
