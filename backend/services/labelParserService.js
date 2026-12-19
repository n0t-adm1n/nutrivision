/**
 * Label Parsing Service
 * Splits raw food label text into Ingredient Declaration and Nutrition Facts sections,
 * extracts structured ingredient order, declared percentages, syntactic additive codes,
 * allergen declarations, country of origin, and explicit veg/non-veg indicators.
 *
 * Does NOT make regulatory judgments or infer ingredient quantities from order.
 */

const ANNEX_V_WARNING_REGEX = /adverse\s+effect\s+on\s+activity\s+and\s+attention\s+in\s+children/i;
const ALLERGEN_DECLARATION_REGEX = /\b(?:allergen\s*(?:advice|info(?:rmation)?)\s*[:\-]?\s*|(?:contains|may\s+contain)\s+)[^.;\n]+/gi;
const PERCENTAGE_REGEX = /\(?\s*(\d+(?:\.\d+)?)\s*%\s*\)?/;
const ADDITIVE_CODE_TOKEN_REGEX = /\b(?:INS|E)[-\s]?\d{3,4}[a-z]?\b/gi;
const NUTRITION_SECTION_HEADER_REGEX =
  /(?:^|\n)\s*(?:nutrition(?:al)?\s*(?:facts?|info(?:rmation)?|value|values|profile)|typical\s+values)\b/i;
const INGREDIENTS_SECTION_HEADER_REGEX = /(?:^|\n)\s*ingredients?\s*[:\-]?/i;

/**
 * Normalizes line endings while preserving original punctuation for display/audit.
 */
function normalizeLabelText(text) {
  if (!text) return "";
  return String(text).replace(/\r\n/g, "\n");
}

/**
 * Splits a combined label OCR text block into separate ingredient and nutrition sections
 * when recognizable headers exist.
 */
function splitLabelSections(rawText) {
  const normalized = normalizeLabelText(rawText);
  if (!normalized.trim()) {
    return {
      ingredientsText: "",
      nutritionText: "",
      splitDetected: false,
    };
  }

  const ingMatch = normalized.match(INGREDIENTS_SECTION_HEADER_REGEX);
  const nutMatch = normalized.match(NUTRITION_SECTION_HEADER_REGEX);

  if (ingMatch && nutMatch) {
    const ingStart = ingMatch.index;
    const nutStart = nutMatch.index;

    if (ingStart < nutStart) {
      return {
        ingredientsText: normalized.slice(ingStart, nutStart).trim(),
        nutritionText: normalized.slice(nutStart).trim(),
        splitDetected: true,
      };
    }

    return {
      nutritionText: normalized.slice(nutStart, ingStart).trim(),
      ingredientsText: normalized.slice(ingStart).trim(),
      splitDetected: true,
    };
  }

  if (nutMatch) {
    const before = normalized.slice(0, nutMatch.index).trim();
    const after = normalized.slice(nutMatch.index).trim();
    return {
      ingredientsText: before,
      nutritionText: after,
      splitDetected: Boolean(before),
    };
  }

  return {
    ingredientsText: normalized.trim(),
    nutritionText: "",
    splitDetected: false,
  };
}

/**
 * Splits a raw ingredients block by top-level commas/semicolons while keeping
 * parenthetical/bracketed sub-lists intact (e.g. "Colours (INS 102, E171)").
 */
function splitTopLevelIngredients(text) {
  if (!text) return [];

  // Strip leading "Ingredients:" header if present
  const cleaned = text
    .replace(/^\s*ingredients?\s*[:\-]\s*/i, "")
    .replace(/\n+/g, " ")
    .trim();

  if (!cleaned) return [];

  const tokens = [];
  let current = "";
  let depth = 0;

  for (let i = 0; i < cleaned.length; i += 1) {
    const ch = cleaned[i];
    if (ch === "(" || ch === "[") {
      depth += 1;
      current += ch;
    } else if ((ch === ")" || ch === "]") && depth > 0) {
      depth -= 1;
      current += ch;
    } else if ((ch === "," || ch === ";") && depth === 0) {
      const trimmed = current.trim().replace(/^\.+|\.+$/g, "").trim();
      if (trimmed) tokens.push(trimmed);
      current = "";
    } else {
      current += ch;
    }
  }

  const tail = current.trim().replace(/^\.+|\.+$/g, "").trim();
  if (tail) tokens.push(tail);

  return tokens;
}

/**
 * Parses top-level ingredient tokens into structured entries preserving packaging order.
 * Never infers quantity from position.
 */
function parseIngredientsList(rawText) {
  const normalized = normalizeLabelText(rawText);
  const rawTokens = splitTopLevelIngredients(normalized);

  return rawTokens.map((token, index) => {
    const pctMatch = token.match(PERCENTAGE_REGEX);
    const declaredPercentage = pctMatch ? parseFloat(pctMatch[1]) : null;
    const subMatch = token.match(/\(([^)]+)\)|\[([^\]]+)\]/);
    const subDeclaration = subMatch ? (subMatch[1] || subMatch[2] || "").trim() : null;
    const cleanName = token
      .replace(/\s*\([^)]*\)\s*/g, " ")
      .replace(/\s*\[[^\]]*\]\s*/g, " ")
      .replace(/\s+/g, " ")
      .trim();

    return {
      order: index + 1,
      name: cleanName || token,
      raw: token,
      declaredPercentage: Number.isFinite(declaredPercentage) ? declaredPercentage : null,
      subDeclaration,
    };
  });
}

/**
 * Extracts explicit INS/E-number identifier tokens found in the ingredient text.
 */
function extractDeclaredAdditiveCodes(rawText) {
  const normalized = normalizeLabelText(rawText);
  const matches = normalized.match(ADDITIVE_CODE_TOKEN_REGEX) || [];
  const seen = new Set();
  const codes = [];

  for (const m of matches) {
    const clean = m.toUpperCase().replace(/\s+/g, " ").trim();
    if (!seen.has(clean)) {
      seen.add(clean);
      codes.push(clean);
    }
  }

  return codes;
}

/**
 * Detects statutory warnings and allergen statements declared on the label.
 */
function extractDeclaredWarnings(rawText) {
  const normalized = normalizeLabelText(rawText);
  const warnings = [];

  if (ANNEX_V_WARNING_REGEX.test(normalized)) {
    warnings.push({
      type: "ANNEX_V_CHILD_ATTENTION",
      text: "may have an adverse effect on activity and attention in children",
    });
  }

  const allergenMatches = normalized.match(ALLERGEN_DECLARATION_REGEX);
  if (allergenMatches) {
    for (const match of allergenMatches) {
      warnings.push({
        type: "ALLERGEN_DECLARATION",
        text: match.trim(),
      });
    }
  }

  return warnings;
}

/**
 * Extracts allergen statements as a deduplicated flat list.
 */
function extractDeclaredAllergens(rawText) {
  const warnings = extractDeclaredWarnings(rawText);
  const seen = new Set();
  const allergens = [];

  for (const w of warnings) {
    if (w.type === "ALLERGEN_DECLARATION") {
      const clean = w.text.trim();
      const key = clean.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        allergens.push(clean);
      }
    }
  }

  return allergens;
}

/**
 * Detects explicit vegetarian / non-vegetarian / vegan declarations when printed.
 * Returns "unknown" when no explicit indicator is stated (never guesses from dots not seen).
 */
function extractDietaryIndicator(rawText) {
  const normalized = normalizeLabelText(rawText);

  const nonVegMatch = normalized.match(
    /\b(?:non[\s-]?veg(?:etarian)?|contains?\s+(?:egg|eggs|chicken|beef|pork|fish|meat|gelatin))\b/i
  );
  if (nonVegMatch) {
    return {
      status: "non_vegetarian",
      rawMatch: nonVegMatch[0].trim(),
    };
  }

  const veganMatch = normalized.match(/\b(?:100%\s*vegan|suitable\s+for\s+vegans|vegan\s+product)\b/i);
  if (veganMatch) {
    return {
      status: "vegan",
      rawMatch: veganMatch[0].trim(),
    };
  }

  const vegMatch = normalized.match(
    /\b(?:100%\s*veg(?:etarian)?|suitable\s+for\s+vegetarians|vegetarian\s+product|pure\s+veg)\b/i
  );
  if (vegMatch) {
    return {
      status: "vegetarian",
      rawMatch: vegMatch[0].trim(),
    };
  }

  return {
    status: "unknown",
    rawMatch: null,
  };
}

/**
 * Extracts explicit country of origin if stated on the label.
 */
function extractCountryOfOrigin(rawText) {
  const normalized = normalizeLabelText(rawText);
  const match = normalized.match(
    /\b(?:country\s+of\s+origin|made\s+in|product\s+of)\s*[:\-]?\s*([A-Za-z][A-Za-z\s]{1,35})/i
  );
  if (!match) return null;
  return match[1].split(/[.,;\n]/)[0].trim() || null;
}

/**
 * Full structured parse of raw Ingredient Declaration text.
 */
function parseLabel(rawText) {
  const normalizedText = normalizeLabelText(rawText);
  const ingredients = parseIngredientsList(normalizedText);
  const declaredWarnings = extractDeclaredWarnings(normalizedText);
  const declaredAllergens = extractDeclaredAllergens(normalizedText);
  const declaredAdditiveCodes = extractDeclaredAdditiveCodes(normalizedText);
  const dietaryIndicator = extractDietaryIndicator(normalizedText);
  const countryOfOrigin = extractCountryOfOrigin(normalizedText);
  const hasPercentages = ingredients.some((item) => item.declaredPercentage !== null);

  return {
    rawText: normalizedText,
    normalizedText: normalizedText.trim(),
    ingredients,
    ingredientCount: ingredients.length,
    declaredAdditiveCodes,
    declaredAllergens,
    declaredWarnings,
    dietaryIndicator,
    countryOfOrigin,
    hasAnnexVWarning: declaredWarnings.some((w) => w.type === "ANNEX_V_CHILD_ATTENTION"),
    hasPercentages,
    orderDisclaimer:
      "Ingredient order reflects packaging sequence only. Actual quantities or percentages are not inferred unless explicitly printed.",
  };
}

module.exports = {
  ANNEX_V_WARNING_REGEX,
  normalizeLabelText,
  splitLabelSections,
  splitTopLevelIngredients,
  parseIngredientsList,
  extractDeclaredAdditiveCodes,
  extractDeclaredWarnings,
  extractDeclaredAllergens,
  extractDietaryIndicator,
  extractCountryOfOrigin,
  parseLabel,
};
