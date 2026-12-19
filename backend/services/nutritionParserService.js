/**
 * Nutrition Facts Parser Service
 * Extracts declared nutrition fields from raw OCR or pasted Nutrition Facts text.
 *
 * Strict integrity rules:
 * - Never invents missing nutritional values.
 * - Never treats unreadable/missing values as zero (keeps null for missing, preserves explicit 0).
 * - Never derives added sugars from total sugars.
 * - Never converts or fabricates values silently.
 */

const NUTRITION_FIELD_DEFS = [
  { key: "energy", label: "Energy", defaultUnit: "kcal", allowedUnits: ["kcal", "kJ"] },
  { key: "totalFat", label: "Total Fat", defaultUnit: "g", allowedUnits: ["g"] },
  { key: "saturatedFat", label: "Saturated Fat", defaultUnit: "g", allowedUnits: ["g"] },
  { key: "transFat", label: "Trans Fat", defaultUnit: "g", allowedUnits: ["g"] },
  { key: "carbohydrates", label: "Carbohydrates", defaultUnit: "g", allowedUnits: ["g"] },
  { key: "totalSugars", label: "Total Sugars", defaultUnit: "g", allowedUnits: ["g"] },
  { key: "addedSugars", label: "Added Sugars", defaultUnit: "g", allowedUnits: ["g"] },
  { key: "protein", label: "Protein", defaultUnit: "g", allowedUnits: ["g"] },
  { key: "sodium", label: "Sodium", defaultUnit: "mg", allowedUnits: ["mg", "g"] },
];

// Label regex patterns resilient to common label wording and OCR character glitches
const FIELD_PATTERNS = {
  energy: /\b(?:energy(?:\s+value)?|calories?|calorific\s+value|energv|enérgy)\b/i,
  totalFat: /\b(?:total\s+f[ae]t|f[ae]t\s*,?\s*total|^f[ae]t(?:\s*\(?g\)?)?)\b/i,
  saturatedFat: /\b(?:sat(?:urated|\.?)\s*f[ae]t(?:ty\s+acids?)?|saturates|saturaled\s+f[ae]t|of\s+which\s+saturates)\b/i,
  transFat: /\b(?:trans\s*[- ]?\s*f[ae]t(?:ty\s+acids?)?|of\s+which\s+trans)\b/i,
  carbohydrates: /\b(?:total\s+carbo(?:hydrates?|hvdrates?)|carbo(?:hydrates?|hvdrates?)|carbs)\b/i,
  totalSugars: /\b(?:total\s+sugars?|of\s+which\s+sugars?|sugars?(?:\s*,?\s*total)?)\b/i,
  addedSugars: /\b(?:added\s+sugars?|addcd\s+sugars?|of\s+which\s+added\s+sugars?|includes?\s+[^%\n]{0,20}\badded\s+sugars?)\b/i,
  protein: /\b(?:prot[e3][i1l]ns?)\b/i,
  sodium: /\b(?:sod[il1]um|na\b)/i,
};

function createEmptyField(def) {
  return {
    value: null,
    unit: def.defaultUnit,
    status: "missing", // "extracted" | "uncertain" | "missing"
    rawMatch: null,
    note: null,
  };
}

function createEmptyNutritionFields() {
  const fields = {};
  for (const def of NUTRITION_FIELD_DEFS) {
    fields[def.key] = createEmptyField(def);
  }
  fields.energyKj = null;
  return fields;
}

/**
 * Applies careful, unambiguous OCR cleanup ONLY to candidate numeric snippets.
 * Never guesses absent digits or modifies alphabetic words.
 */
function sanitizeNumericSnippet(snippet) {
  let s = String(snippet || "").trim();
  // Replace OCR spaces inside decimals: "12 . 5" -> "12.5"
  s = s.replace(/(\d)\s*[.,]\s*(\d)/g, "$1.$2");
  // Replace European decimal comma inside unit-bearing number: "12,5g" -> "12.5g"
  s = s.replace(/(\d),(\d)/g, "$1.$2");
  // Replace letter O/o used as zero when immediately adjacent to decimal or digit
  s = s.replace(/\b[Oo]\s*\.\s*(\d)/g, "0.$1");
  s = s.replace(/(\d)\s*\.\s*[Oo]\b/g, "$1.0");
  s = s.replace(/(\d)[Oo](?=[\d.]|\s*(?:k?cal|kj|mg|g)\b)/gi, "$10");
  s = s.replace(/\b[Oo](?=\s*(?:k?cal|kj|mg|g)\b)/gi, "0");
  // Replace letter l/I between/adjacent to digits
  s = s.replace(/(\d)[lI](?=[\d.])/g, "$11");
  s = s.replace(/\b[lI]\.(\d)/g, "1.$1");
  return s;
}

/**
 * Detects whether the line likely contains a trace / less-than / nil marker instead of a plain number.
 */
function parseSpecialMarker(lineText) {
  const ltMatch = lineText.match(/<\s*(\d+(?:\.\d+)?)\s*(kcal|kj|mg|g)\b/i);
  if (ltMatch) {
    return {
      isUncertain: true,
      note: `Declared as "< ${ltMatch[1]} ${ltMatch[2]}" — verify exact handling before relying on value.`,
      suggestedUnit: normalizeUnit(ltMatch[2]),
    };
  }
  if (/\b(?:trace|negligible|nil|n\.?d\.?)\b/i.test(lineText)) {
    return {
      isUncertain: true,
      note: "Declared as trace/nil/negligible — review and enter an exact value if printed.",
      suggestedUnit: null,
    };
  }
  return null;
}

function normalizeUnit(rawUnit, fallback = "g") {
  if (!rawUnit) return fallback;
  const lower = String(rawUnit).toLowerCase();
  if (lower === "kcal" || lower === "cal") return "kcal";
  if (lower === "kj") return "kJ";
  if (lower === "mg") return "mg";
  if (lower === "g" || lower === "gm" || lower === "gms") return "g";
  return fallback;
}

/**
 * Parses serving size and nutrition basis from text.
 */
function extractServingInfo(text) {
  const normalized = String(text || "");

  let servingSize = null;
  const serveMatch = normalized.match(
    /(?:serving\s*size|serve\s*size|per\s*serv(?:e|ing))\s*[:\-]?\s*\(?([0-9]+(?:\.[0-9]+)?\s*(?:g|gm|gms|ml|l|oz)\b(?:\s*\([^)]{1,24}\))?|\d+\s+[a-z]+\s*\([0-9]+(?:\.[0-9]+)?\s*(?:g|ml)\))/i
  );
  if (serveMatch) {
    servingSize = serveMatch[1].trim();
  }

  let basis = "unknown";
  if (/\bper\s*100\s*ml\b|\b100\s*ml\b/i.test(normalized)) {
    basis = "100ml";
  } else if (/\bper\s*100\s*g(?:m|ms)?\b|\b100\s*g(?:m|ms)?\b/i.test(normalized)) {
    basis = "100g";
  } else if (/\bper\s*serv(?:e|ing)\b/i.test(normalized)) {
    basis = "serving";
  }

  const multiColumnDetected =
    /(?:per\s*100\s*(?:g|ml).{0,25}per\s*serv)|(?:per\s*serv.{0,25}per\s*100\s*(?:g|ml))/i.test(
      normalized
    );

  return { servingSize, basis, multiColumnDetected };
}

/**
 * Extracts energy values (supporting dual kJ / kcal formats).
 */
function parseEnergyLine(cleanedLine, rawLine) {
  // Pattern 1: Dual slash format e.g. "2311 kJ / 554 kcal" or "2311/554 kcal"
  const dualUnitFirst = cleanedLine.match(
    /(\d+(?:\.\d+)?)\s*(kj|kcal)\s*\/\s*(\d+(?:\.\d+)?)\s*(kcal|kj)/i
  );
  if (dualUnitFirst) {
    const v1 = Number(dualUnitFirst[1]);
    const u1 = normalizeUnit(dualUnitFirst[2]);
    const v2 = Number(dualUnitFirst[3]);
    const u2 = normalizeUnit(dualUnitFirst[4]);
    const kcalVal = u1 === "kcal" ? v1 : u2 === "kcal" ? v2 : null;
    const kjVal = u1 === "kJ" ? v1 : u2 === "kJ" ? v2 : null;

    if (kcalVal !== null) {
      return {
        energy: {
          value: kcalVal,
          unit: "kcal",
          status: "extracted",
          rawMatch: rawLine.trim(),
          note: kjVal !== null ? `Also declared: ${kjVal} kJ` : null,
        },
        energyKj: kjVal !== null ? { value: kjVal, unit: "kJ", status: "extracted", rawMatch: rawLine.trim() } : null,
      };
    }
    return {
      energy: {
        value: kjVal,
        unit: "kJ",
        status: "extracted",
        rawMatch: rawLine.trim(),
        note: null,
      },
      energyKj: null,
    };
  }

  // Pattern 2: "2311 / 554" with header hint kcal/kJ
  const slashNoUnit = cleanedLine.match(/(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)/);
  if (slashNoUnit) {
    const v1 = Number(slashNoUnit[1]);
    const v2 = Number(slashNoUnit[2]);
    const isFirstKj = v1 > v2 && v1 > 100;
    const energyVal = isFirstKj ? v2 : v1;
    const kjVal = isFirstKj ? v1 : v2;
    return {
      energy: {
        value: energyVal,
        unit: "kcal",
        status: "uncertain",
        rawMatch: rawLine.trim(),
        note: `Ambiguous dual value (${slashNoUnit[0]}) — confirm kcal vs kJ.`,
      },
      energyKj: {
        value: kjVal,
        unit: "kJ",
        status: "uncertain",
        rawMatch: rawLine.trim(),
      },
    };
  }

  // Pattern 3: Explicit kcal or kJ
  const kcalMatch = cleanedLine.match(/(\d+(?:\.\d+)?)\s*(kcal|cal)\b/i);
  const kjMatch = cleanedLine.match(/(\d+(?:\.\d+)?)\s*(kj)\b/i);

  if (kcalMatch) {
    return {
      energy: {
        value: Number(kcalMatch[1]),
        unit: "kcal",
        status: "extracted",
        rawMatch: rawLine.trim(),
        note: kjMatch ? `Also declared: ${Number(kjMatch[1])} kJ` : null,
      },
      energyKj: kjMatch
        ? { value: Number(kjMatch[1]), unit: "kJ", status: "extracted", rawMatch: rawLine.trim() }
        : null,
    };
  }

  if (kjMatch) {
    return {
      energy: {
        value: Number(kjMatch[1]),
        unit: "kJ",
        status: "extracted",
        rawMatch: rawLine.trim(),
        note: null,
      },
      energyKj: { value: Number(kjMatch[1]), unit: "kJ", status: "extracted", rawMatch: rawLine.trim() },
    };
  }

  // Pattern 4: Plain numeric after Energy label with missing unit -> mark uncertain
  const bareNum = cleanedLine.match(/energy(?:\s+value)?\s*[:\-]?\s*(\d+(?:\.\d+)?)\b/i);
  if (bareNum) {
    return {
      energy: {
        value: Number(bareNum[1]),
        unit: "kcal",
        status: "uncertain",
        rawMatch: rawLine.trim(),
        note: "Unit missing in OCR text — confirm whether value is kcal or kJ.",
      },
      energyKj: null,
    };
  }

  return null;
}

/**
 * Extracts a single macro/mineral numeric measurement from a line after matching its label.
 */
function parseMacroValue(labelRegex, rawLine, def) {
  const labelMatch = rawLine.match(labelRegex);
  if (!labelMatch) return null;

  // Inspect only text after the matched field label to avoid picking up previous tokens
  const afterLabelRaw = rawLine.slice(labelMatch.index + labelMatch[0].length);
  const afterLabel = sanitizeNumericSnippet(afterLabelRaw);

  // Special check for "Includes 12g Added Sugars" where number precedes the label
  let searchText = afterLabel;
  if (def.key === "addedSugars" && !/\d/.test(afterLabel)) {
    const includesMatch = sanitizeNumericSnippet(rawLine).match(
      /includes?\s*(<?\s*\d+(?:\.\d+)?)\s*(g|gm|gms|mg)?\s*added\s*sugars?/i
    );
    if (includesMatch) {
      searchText = ` ${includesMatch[1]}${includesMatch[2] ? " " + includesMatch[2] : ""}`;
    }
  }

  // Check for "< 0.1 g" / "trace" / "nil"
  const special = parseSpecialMarker(searchText);
  if (special) {
    return {
      value: null,
      unit: special.suggestedUnit || def.defaultUnit,
      status: "uncertain",
      rawMatch: rawLine.trim(),
      note: special.note,
    };
  }

  // Match number with explicit unit (g / gm / gms / mg)
  const withUnit = searchText.match(/(?:[:\-=\s(\[]|^)(\d+(?:\.\d+)?)\s*(mg|gms|gm|g)\b/i);
  if (withUnit) {
    const val = Number(withUnit[1]);
    const unit = normalizeUnit(withUnit[2], def.defaultUnit);
    // Reject obvious unit mismatch (e.g., %DV only)
    if (!Number.isFinite(val)) return null;
    const isOutlier =
      (def.key === "sodium" && unit === "g" && val > 50) ||
      (def.key !== "sodium" && def.key !== "energy" && unit === "g" && val > 100);
    return {
      value: val,
      unit,
      status: isOutlier ? "uncertain" : "extracted",
      rawMatch: rawLine.trim(),
      note: isOutlier ? "Value looks unusually high for per-100g declaration — please verify." : null,
    };
  }

  // Check for plain numeric token WITHOUT unit (ignore trailing %DV numbers)
  const plainNoPct = searchText.match(/(?:[:\-=\s]|^)(\d+(?:\.\d+)?)(?!\s*%)\b/);
  if (plainNoPct) {
    const val = Number(plainNoPct[1]);
    if (Number.isFinite(val)) {
      return {
        value: val,
        unit: def.defaultUnit,
        status: "uncertain",
        rawMatch: rawLine.trim(),
        note: `Unit (${def.defaultUnit}) was not clearly detected — please verify.`,
      };
    }
  }

  // Label found without any readable value -> mark uncertain (do NOT assume 0)
  return {
    value: null,
    unit: def.defaultUnit,
    status: "uncertain",
    rawMatch: rawLine.trim(),
    note: "Label detected but value could not be read reliably — enter manually.",
  };
}

/**
 * Classifies which nutrition field a line represents (most specific labels checked first).
 */
function matchLineToField(line) {
  const orderedKeys = [
    "energy",
    "saturatedFat",
    "transFat",
    "totalFat",
    "addedSugars",
    "totalSugars",
    "carbohydrates",
    "protein",
    "sodium",
  ];

  for (const key of orderedKeys) {
    if (FIELD_PATTERNS[key].test(line)) {
      return key;
    }
  }
  return null;
}

/**
 * Main parser for Nutrition Facts text extracted from OCR or manual paste.
 */
function parseNutritionFacts(rawText) {
  const originalText = String(rawText || "");
  const fields = createEmptyNutritionFields();

  if (!originalText.trim()) {
    const missingFields = NUTRITION_FIELD_DEFS.map((d) => d.key);
    return {
      available: false,
      basis: "unknown",
      servingSize: null,
      fields,
      multiColumnDetected: false,
      extractedCount: 0,
      missingFields,
      uncertainFields: [],
      warnings: ["No nutrition facts text provided."],
      rawText: originalText,
    };
  }

  const { servingSize, basis, multiColumnDetected } = extractServingInfo(originalText);

  // Split into lines and also handle semicolon/pipe-separated single-line tables
  const lines = originalText
    .replace(/\r\n/g, "\n")
    .split(/\n+|\s*[|;]\s*/)
    .map((l) => l.trim())
    .filter(Boolean);

  for (const rawLine of lines) {
    const fieldKey = matchLineToField(rawLine);
    if (!fieldKey) continue;

    // Avoid overwriting an already cleanly extracted value with a weaker later match
    if (fields[fieldKey]?.status === "extracted") continue;

    if (fieldKey === "energy") {
      const cleaned = sanitizeNumericSnippet(rawLine);
      const parsedEnergy = parseEnergyLine(cleaned, rawLine);
      if (parsedEnergy) {
        fields.energy = parsedEnergy.energy;
        if (parsedEnergy.energyKj) {
          fields.energyKj = parsedEnergy.energyKj;
        }
      }
      continue;
    }

    const def = NUTRITION_FIELD_DEFS.find((d) => d.key === fieldKey);
    const parsed = parseMacroValue(FIELD_PATTERNS[fieldKey], rawLine, def);
    if (parsed) {
      fields[fieldKey] = parsed;
    }
  }

  const extractedFields = [];
  const missingFields = [];
  const uncertainFields = [];

  for (const def of NUTRITION_FIELD_DEFS) {
    const f = fields[def.key];
    if (f.status === "extracted") {
      extractedFields.push(def.key);
    } else if (f.status === "uncertain") {
      uncertainFields.push(def.key);
    } else {
      missingFields.push(def.key);
    }
  }

  const warnings = [];
  if (multiColumnDetected) {
    warnings.push(
      "Multiple nutrition columns detected (e.g., per 100g & per serve). Verify each extracted value matches the selected basis."
    );
  }
  if (uncertainFields.length > 0) {
    warnings.push(
      `${uncertainFields.length} field(s) had uncertain OCR values or missing units — verify carefully before analysis.`
    );
  }
  if (extractedFields.length === 0 && uncertainFields.length === 0) {
    warnings.push("No nutrition facts values were recognized. Enter values manually if printed on the pack.");
  }

  const available = extractedFields.length > 0 || uncertainFields.some((k) => fields[k].value !== null);

  return {
    available,
    basis,
    servingSize,
    fields,
    multiColumnDetected,
    extractedCount: extractedFields.length,
    extractedFields,
    missingFields,
    uncertainFields,
    warnings,
    rawText: originalText,
  };
}

/**
 * Converts structured nutrition `fields` map into a clean flat numeric map (only extracted/numeric values).
 * Keeps missing fields as `null` (never converts missing to `0`).
 */
function fieldsToNumericMap(fields) {
  if (!fields || typeof fields !== "object") return null;

  const energy = fields.energy;
  const sodium = fields.sodium;

  const toGrams = (field) => {
    if (!field || field.value === null || field.value === undefined || field.value === "") return null;
    const num = Number(field.value);
    if (!Number.isFinite(num)) return null;
    if (field.unit === "mg") return Math.round((num / 1000) * 10000) / 10000;
    return num;
  };

  const toNumberOrNull = (field) => {
    if (!field || field.value === null || field.value === undefined || field.value === "") return null;
    const num = Number(field.value);
    return Number.isFinite(num) ? num : null;
  };

  const energyKcal =
    energy && energy.unit === "kcal" ? toNumberOrNull(energy) : null;
  const energyKj =
    energy && energy.unit === "kJ"
      ? toNumberOrNull(energy)
      : toNumberOrNull(fields.energyKj);

  const fat = toGrams(fields.totalFat);
  const saturatedFat = toGrams(fields.saturatedFat);
  const transFat = toGrams(fields.transFat);
  const carbohydrates = toGrams(fields.carbohydrates);
  const sugars = toGrams(fields.totalSugars);
  const addedSugars = toGrams(fields.addedSugars);
  const proteins = toGrams(fields.protein);
  const sodiumG = toGrams(sodium);
  const salt = sodiumG !== null ? null : null; // Never invent salt from sodium silently in parser

  const values = {
    energyKcal,
    energyKj,
    fat,
    saturatedFat,
    transFat,
    carbohydrates,
    sugars,
    addedSugars,
    fiber: null,
    proteins,
    salt,
    sodium: sodiumG,
  };

  const hasAny = Object.values(values).some((v) => v !== null);
  return hasAny ? values : null;
}

module.exports = {
  NUTRITION_FIELD_DEFS,
  createEmptyNutritionFields,
  sanitizeNumericSnippet,
  extractServingInfo,
  parseNutritionFacts,
  fieldsToNumericMap,
};
