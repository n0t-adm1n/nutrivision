/**
 * Phase 4: Multi-Product Comparison Engine (2 to 4 packaged food products)
 * Reuses existing Phase 1–3 services without duplicating parsing or regulatory logic.
 *
 * Guarantees:
 * - Compares nutrition across per-100g/ml and per-serving bases with strict unit checks.
 * - Never treats missing values as zero.
 * - Never claims ingredient order establishes exact ingredient quantities.
 * - Produces an objective, factual summary grounded strictly in available data
 *   without declaring any product universally healthier or better.
 */

const { NUTRITION_FIELD_DEFS } = require("./nutritionParserService");
const { analyzeNutrition } = require("./nutritionAnalysisService");
const { analyzeIngredientIntelligence } = require("./ingredientIntelligenceService");
const { analyzeIngredients } = require("./analyzerService");
const { normalizeLabelText } = require("./labelParserService");

const MAX_PRODUCTS = 4;

function roundVal(num, decimals = 2) {
  const factor = 10 ** decimals;
  return Math.round(num * factor) / factor;
}

/**
 * Normalizes an ingredient string into a comparison key (lowercased, stripped of
 * trailing percentages and extra whitespace) while keeping display text intact.
 */
function normalizeIngredientKey(rawToken) {
  return String(rawToken || "")
    .toLowerCase()
    .replace(/\(\s*\d+(?:\.\d+)?\s*%\s*\)/g, "")
    .replace(/\b\d+(?:\.\d+)?\s*%/g, "")
    .replace(/\s+/g, " ")
    .replace(/^[.,;\s]+|[.,;\s]+$/g, "")
    .trim();
}

function getDisplayValue(nutritionAnalysis, mode, key, preferredUnit) {
  const row = nutritionAnalysis?.breakdown?.find((r) => r.key === key);
  if (!row) return { value: null, unit: preferredUnit };
  if (mode === "serving") {
    return {
      value: row.perServing ?? null,
      unit: row.perServingUnit || row.unit || preferredUnit,
    };
  }
  return {
    value: row.value ?? null,
    unit: row.unit || preferredUnit,
  };
}

/**
 * Builds multi-product Nutrition Comparison for either "base" (per 100g/100ml) or "serving".
 */
function buildNutritionMatrix(items, mode) {
  if (mode === "base") {
    const withNutrition = items.filter((p) => p.nutritionAnalysis.available);
    if (withNutrition.length < 2) {
      return {
        available: false,
        basis: null,
        rows: [],
        limitation:
          "At least two products need declared nutrition values for a per-100g/ml comparison.",
      };
    }

    const bases = new Set(withNutrition.map((p) => p.nutritionAnalysis.basis));
    const uniqueBases = Array.from(bases);
    const hasNonPer100 = uniqueBases.some((b) => b !== "100g" && b !== "100ml");

    if (uniqueBases.length > 1 || hasNonPer100) {
      const detail = items
        .map((p) => `${p.name}: ${p.nutritionAnalysis.available ? p.nutritionAnalysis.basis : "no data"}`)
        .join(" · ");
      return {
        available: false,
        basis: null,
        rows: [],
        limitation: `Incompatible or non-comparable nutrition bases (${detail}). Per-100 comparison requires matching 100g or 100ml declarations.`,
      };
    }

    const sharedBasis = uniqueBases[0];
    const rows = NUTRITION_FIELD_DEFS.map((def) => {
      const entries = items.map((p) => {
        const d = getDisplayValue(p.nutritionAnalysis, "base", def.key, def.defaultUnit);
        return {
          productId: p.id,
          productName: p.name,
          value: d.value,
          unit: d.unit,
        };
      });

      const baseEntry = entries[0];
      const unitSet = new Set(entries.filter((e) => e.value !== null).map((e) => e.unit));
      const unitsCompatible = unitSet.size <= 1;

      const withDiffs = entries.map((e, idx) => {
        if (idx === 0 || !unitsCompatible || baseEntry.value === null || e.value === null) {
          return { ...e, deltaFromFirst: null, percentDiffFromFirst: null };
        }
        const delta = roundVal(Number(e.value) - Number(baseEntry.value), 2);
        const pct =
          Number(baseEntry.value) !== 0
            ? roundVal((delta / Number(baseEntry.value)) * 100, 1)
            : null;
        return { ...e, deltaFromFirst: delta, percentDiffFromFirst: pct };
      });

      const numericVals = entries
        .filter((e) => e.value !== null && unitsCompatible)
        .map((e) => Number(e.value));

      return {
        key: def.key,
        label: def.label,
        unit: unitsCompatible ? (entries.find((e) => e.value !== null)?.unit || def.defaultUnit) : null,
        unitsCompatible,
        values: withDiffs,
        min: numericVals.length >= 2 ? Math.min(...numericVals) : null,
        max: numericVals.length >= 2 ? Math.max(...numericVals) : null,
      };
    });

    return {
      available: true,
      basis: sharedBasis,
      rows,
      limitation: null,
    };
  }

  // Serving mode
  const compatibleCount = items.filter((p) => p.nutritionAnalysis.perServing?.available).length;
  if (compatibleCount < 2) {
    const reasons = items
      .filter((p) => !p.nutritionAnalysis.perServing?.available)
      .map((p) => `${p.name}: ${p.nutritionAnalysis.perServing?.limitation || "missing serving size"}`);
    return {
      available: false,
      servingSizes: items.map((p) => ({
        productId: p.id,
        productName: p.name,
        servingSize: p.servingSize || p.nutritionAnalysis.servingSize || null,
      })),
      rows: [],
      limitation:
        reasons.length > 0
          ? `Per-serving comparison unavailable for some products — ${reasons.join(" · ")}`
          : "Compatible serving sizes are required for at least two products.",
    };
  }

  const rows = NUTRITION_FIELD_DEFS.map((def) => {
    const entries = items.map((p) => {
      const d = getDisplayValue(p.nutritionAnalysis, "serving", def.key, def.defaultUnit);
      return {
        productId: p.id,
        productName: p.name,
        value: p.nutritionAnalysis.perServing?.available ? d.value : null,
        unit: d.unit,
      };
    });

    const baseEntry = entries[0];
    const unitSet = new Set(entries.filter((e) => e.value !== null).map((e) => e.unit));
    const unitsCompatible = unitSet.size <= 1;

    const withDiffs = entries.map((e, idx) => {
      if (idx === 0 || !unitsCompatible || baseEntry.value === null || e.value === null) {
        return { ...e, deltaFromFirst: null, percentDiffFromFirst: null };
      }
      const delta = roundVal(Number(e.value) - Number(baseEntry.value), 2);
      const pct =
        Number(baseEntry.value) !== 0
          ? roundVal((delta / Number(baseEntry.value)) * 100, 1)
          : null;
      return { ...e, deltaFromFirst: delta, percentDiffFromFirst: pct };
    });

    return {
      key: def.key,
      label: def.label,
      unit: unitsCompatible ? (entries.find((e) => e.value !== null)?.unit || def.defaultUnit) : null,
      unitsCompatible,
      values: withDiffs,
    };
  });

  return {
    available: true,
    servingSizes: items.map((p) => ({
      productId: p.id,
      productName: p.name,
      servingSize: p.nutritionAnalysis.perServing?.servingSize || p.servingSize || null,
    })),
    rows,
    limitation: null,
  };
}

/**
 * Builds Section 2: Ingredient Comparison (shared, unique, order differences, sugars, allergens).
 */
function buildIngredientComparison(items) {
  const productSets = items.map((p) => {
    const parsedItems = p.ingredientIntelligence.parsedLabel?.ingredients || [];
    const byKey = new Map();
    for (const ing of parsedItems) {
      const key = normalizeIngredientKey(ing.raw);
      if (!key) continue;
      if (!byKey.has(key)) {
        byKey.set(key, {
          key,
          display: ing.raw,
          order: ing.order,
        });
      }
    }
    return { id: p.id, name: p.name, byKey, orderedKeys: Array.from(byKey.keys()) };
  });

  const allKeys = new Set();
  for (const ps of productSets) {
    for (const key of ps.byKey.keys()) {
      allKeys.add(key);
    }
  }

  const sharedByAll = [];
  const orderDifferences = [];

  for (const key of allKeys) {
    const occurrences = [];
    for (const ps of productSets) {
      if (ps.byKey.has(key)) {
        occurrences.push({
          productId: ps.id,
          productName: ps.name,
          display: ps.byKey.get(key).display,
          order: ps.byKey.get(key).order,
        });
      }
    }

    if (occurrences.length === items.length) {
      sharedByAll.push({
        key,
        name: occurrences[0].display,
        positions: occurrences.map((o) => ({ productId: o.productId, productName: o.productName, order: o.order })),
      });
    }

    if (occurrences.length >= 2) {
      const orders = new Set(occurrences.map((o) => o.order));
      if (orders.size > 1) {
        orderDifferences.push({
          key,
          name: occurrences[0].display,
          positions: occurrences.map((o) => ({ productId: o.productId, productName: o.productName, order: o.order })),
        });
      }
    }
  }

  const uniqueByProduct = productSets.map((ps) => {
    const unique = [];
    for (const [key, val] of ps.byKey.entries()) {
      const foundElsewhere = productSets.some((other) => other.id !== ps.id && other.byKey.has(key));
      if (!foundElsewhere) {
        unique.push({ key, name: val.display, order: val.order });
      }
    }
    return {
      productId: ps.id,
      productName: ps.name,
      uniqueIngredients: unique,
    };
  });

  const firstSeq = productSets[0].orderedKeys.join("|");
  const allIdentical =
    allKeys.size > 0 && productSets.every((ps) => ps.orderedKeys.join("|") === firstSeq);

  const sugarSourcesByProduct = items.map((p) => ({
    productId: p.id,
    productName: p.name,
    detectedCount: p.ingredientIntelligence.sugarSources.detectedCount,
    sugarSplittingDetected: p.ingredientIntelligence.sugarSources.sugarSplittingDetected,
    sources: p.ingredientIntelligence.sugarSources.detectedSugars.map((s) => ({
      canonicalName: s.canonicalName,
      matchedAlias: s.matchedAlias,
    })),
  }));

  const allergensByProduct = items.map((p) => ({
    productId: p.id,
    productName: p.name,
    declared: p.ingredientIntelligence.allergens.declared,
    possibleIngredientMatches: p.ingredientIntelligence.allergens.possibleIngredientMatches,
    safetyDisclaimer: p.ingredientIntelligence.allergens.safetyDisclaimer,
  }));

  return {
    allIdentical,
    sharedByAll,
    uniqueByProduct,
    orderDifferences,
    sugarSourcesByProduct,
    allergensByProduct,
    orderDisclaimer:
      "Ingredient order reflects declared packaging sequence only. It does NOT establish exact ingredient quantities or concentrations.",
  };
}

/**
 * Builds Section 3: Unified Additive & Regulatory Comparison across all products.
 */
function buildAdditiveRegulatoryComparison(items) {
  const additiveMap = new Map();

  for (const p of items) {
    for (const add of p.ingredientIntelligence.additives || []) {
      if (!additiveMap.has(add.id)) {
        additiveMap.set(add.id, {
          id: add.id,
          code: add.code,
          name: add.name,
          commonPurpose: add.commonPurpose,
          riskLevel: add.riskLevel,
          classification: add.classification,
          regulatoryLinks: add.regulatoryLinks,
          presentIn: [],
        });
      }
      additiveMap.get(add.id).presentIn.push(p.id);
    }
  }

  const allAdditives = Array.from(additiveMap.values()).map((a) => ({
    ...a,
    isSharedByAll: a.presentIn.length === items.length,
  }));

  const sharedAdditives = allAdditives.filter((a) => a.isSharedByAll);
  const uniqueAdditivesByProduct = items.map((p) => ({
    productId: p.id,
    productName: p.name,
    uniqueAdditives: allAdditives.filter(
      (a) => a.presentIn.length === 1 && a.presentIn[0] === p.id
    ),
  }));

  const complianceByProduct = items.map((p) => ({
    productId: p.id,
    productName: p.name,
    euCompliance: p.regulatoryAnalysis.euCompliance,
    processingIndicator: p.ingredientIntelligence.processingIndicator,
    totalFlaggedAdditives: p.regulatoryAnalysis.summaryMetrics.totalFlaggedAdditives,
    vegBlindspots: p.regulatoryAnalysis.vegBlindspots,
  }));

  return {
    allAdditives,
    sharedAdditives,
    uniqueAdditivesByProduct,
    complianceByProduct,
  };
}

/**
 * Builds Section 4: Objective, factual Comparison Summary grounded strictly in available data.
 * Never declares any product universally healthier or better.
 */
function buildIntelligentSummary(items, nutritionComp, ingredientComp, additiveComp) {
  const observations = [];
  const missingDataNotes = [];

  // 1. Nutrition observations (strictly from comparable declared values)
  if (nutritionComp.per100Comparison.available) {
    const basis = nutritionComp.per100Comparison.basis;
    const findRow = (key) => nutritionComp.per100Comparison.rows.find((r) => r.key === key);

    const sugarRow = findRow("totalSugars");
    if (sugarRow && sugarRow.min !== null && sugarRow.max !== null && sugarRow.min !== sugarRow.max) {
      const lowest = sugarRow.values.find((v) => v.value === sugarRow.min);
      const highest = sugarRow.values.find((v) => v.value === sugarRow.max);
      if (lowest && highest) {
        observations.push(
          `${lowest.productName} declares less total sugar per ${basis} (${lowest.value} ${lowest.unit} vs ${highest.value} ${highest.unit} in ${highest.productName}).`
        );
      }
    }

    const proteinRow = findRow("protein");
    if (proteinRow && proteinRow.min !== null && proteinRow.max !== null && proteinRow.min !== proteinRow.max) {
      const highest = proteinRow.values.find((v) => v.value === proteinRow.max);
      const lowest = proteinRow.values.find((v) => v.value === proteinRow.min);
      if (highest && lowest) {
        observations.push(
          `${highest.productName} declares more protein per ${basis} (${highest.value} ${highest.unit} vs ${lowest.value} ${lowest.unit} in ${lowest.productName}).`
        );
      }
    }

    const energyRow = findRow("energy");
    if (energyRow && energyRow.min !== null && energyRow.max !== null && energyRow.min !== energyRow.max) {
      const lowest = energyRow.values.find((v) => v.value === energyRow.min);
      const highest = energyRow.values.find((v) => v.value === energyRow.max);
      if (lowest && highest) {
        observations.push(
          `${lowest.productName} declares lower energy per ${basis} (${lowest.value} ${lowest.unit} vs ${highest.value} ${highest.unit} in ${highest.productName}).`
        );
      }
    }
  } else if (nutritionComp.per100Comparison.limitation) {
    missingDataNotes.push(nutritionComp.per100Comparison.limitation);
  }

  // 2. Missing nutrition fields per product
  for (const p of items) {
    if (!p.nutritionAnalysis.available) {
      missingDataNotes.push(`${p.name} has no declared nutrition facts.`);
    } else if (p.nutritionAnalysis.missingFields?.length > 0) {
      missingDataNotes.push(
        `${p.name} is missing declared values for: ${p.nutritionAnalysis.missingFields.join(", ")}.`
      );
    }
  }

  // 3. Ingredient observations
  if (ingredientComp.allIdentical) {
    observations.push("All compared products declare the same ingredients in the same sequence.");
  } else {
    const uniqueCounts = ingredientComp.uniqueByProduct
      .filter((u) => u.uniqueIngredients.length > 0)
      .map((u) => `${u.productName} (${u.uniqueIngredients.length} unique)`);
    if (uniqueCounts.length > 0) {
      observations.push(
        `Ingredient lists differ: ${ingredientComp.sharedByAll.length} shared across all products; unique items in ${uniqueCounts.join(", ")}.`
      );
    }
  }

  // 4. Additive & regulatory observations
  const totalAdd = additiveComp.allAdditives.length;
  if (totalAdd === 0) {
    observations.push("None of the compared products triggered flagged additives in the curated regulatory ruleset.");
  } else {
    const summaryAdd = additiveComp.complianceByProduct
      .map((c) => `${c.productName}: ${c.totalFlaggedAdditives} flagged`)
      .join(" · ");
    observations.push(
      `Flagged additive counts differ (${summaryAdd}; ${additiveComp.sharedAdditives.length} shared across all products).`
    );

    const nonCompliant = additiveComp.complianceByProduct.filter(
      (c) => c.euCompliance.verdict === "NON_COMPLIANT"
    );
    const warningReq = additiveComp.complianceByProduct.filter(
      (c) => c.euCompliance.verdict === "RESTRICTED_WARNING_REQUIRED"
    );
    if (nonCompliant.length > 0) {
      observations.push(
        `EU-banned additive(s) detected in: ${nonCompliant.map((c) => c.productName).join(", ")}.`
      );
    }
    if (warningReq.length > 0) {
      observations.push(
        `Mandatory EU Annex V child-warning dye(s) detected in: ${warningReq.map((c) => c.productName).join(", ")}.`
      );
    }
  }

  const headline =
    observations.length > 0
      ? observations.slice(0, 3).join(" ")
      : "Comparison generated from the available declared label information.";

  return {
    headline,
    observations,
    missingDataNotes,
    neutralityDisclaimer:
      "This summary reports factual differences strictly from declared label information. It makes no medical claims and does not declare any product universally healthier or better.",
  };
}

/**
 * Main entry point: compares 2 to 4 packaged food products across all 4 dimensions.
 */
function compareMultipleProducts(rawProducts = []) {
  if (!Array.isArray(rawProducts) || rawProducts.length < 2) {
    throw new Error("Please provide at least 2 products to compare.");
  }
  if (rawProducts.length > MAX_PRODUCTS) {
    throw new Error(`A maximum of ${MAX_PRODUCTS} products can be compared at once.`);
  }

  const items = rawProducts.map((raw, idx) => {
    const label = String.fromCharCode(65 + idx);
    const name = (raw?.name && String(raw.name).trim()) || `Product ${label}`;
    const ingredientsText = normalizeLabelText(raw?.ingredientsText || "");
    const source = raw?.source || "manual";
    const verified = Boolean(raw?.verified);
    const nutritionInput = raw?.nutrition || null;
    const declaredAllergens = raw?.declaredAllergens || [];

    const regulatoryAnalysis = analyzeIngredients(ingredientsText, {
      source,
      verified,
      ocrConfidence: raw?.ocrConfidence ?? null,
      nutrition: nutritionInput,
      declaredAllergens,
    });

    const ingredientIntelligence = analyzeIngredientIntelligence(ingredientsText, {
      source,
      verified,
      declaredAllergens,
    });

    const nutritionAnalysis = analyzeNutrition(
      nutritionInput
        ? {
            ...nutritionInput,
            servingSize: raw?.servingSize || nutritionInput.servingSize || null,
          }
        : null
    );

    return {
      id: raw?.id || `product-${label}`,
      slotLabel: label,
      name,
      brand: raw?.brand || null,
      barcode: raw?.barcode || null,
      source,
      servingSize: raw?.servingSize || nutritionInput?.servingSize || null,
      imageUrl: raw?.imageUrl || null,
      verified,
      ocrConfidence: typeof raw?.ocrConfidence === "number" ? raw.ocrConfidence : null,
      ingredientsText,
      regulatoryAnalysis,
      ingredientIntelligence,
      nutritionAnalysis,
    };
  });

  const nutritionComparison = {
    per100Comparison: buildNutritionMatrix(items, "base"),
    perServingComparison: buildNutritionMatrix(items, "serving"),
  };

  const ingredientComparison = buildIngredientComparison(items);
  const additiveRegulatoryComparison = buildAdditiveRegulatoryComparison(items);
  const summary = buildIntelligentSummary(
    items,
    nutritionComparison,
    ingredientComparison,
    additiveRegulatoryComparison
  );

  return {
    comparedAt: new Date().toISOString(),
    productCount: items.length,
    products: items.map((p) => ({
      id: p.id,
      slotLabel: p.slotLabel,
      name: p.name,
      brand: p.brand,
      barcode: p.barcode,
      source: p.source,
      servingSize: p.servingSize,
      imageUrl: p.imageUrl,
      verified: p.verified,
      ocrConfidence: p.ocrConfidence,
      ingredientsText: p.ingredientsText,
      euCompliance: p.regulatoryAnalysis.euCompliance,
      processingIndicator: p.ingredientIntelligence.processingIndicator,
      nutritionAvailable: p.nutritionAnalysis.available,
      nutritionBasis: p.nutritionAnalysis.basis,
      nutriScore: p.nutritionAnalysis.nutriScore,
      flaggedAdditivesCount: p.regulatoryAnalysis.summaryMetrics.totalFlaggedAdditives,
      sugarCount: p.ingredientIntelligence.sugarSources.detectedCount,
    })),
    nutritionComparison,
    ingredientComparison,
    additiveRegulatoryComparison,
    summary,
  };
}

module.exports = {
  MAX_PRODUCTS,
  normalizeIngredientKey,
  compareMultipleProducts,
};
