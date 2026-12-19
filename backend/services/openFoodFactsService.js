const axios = require("axios");
const { analyzeIngredients } = require("./analyzerService");
const { extractOffNutriments, analyzeNutrition } = require("./nutritionAnalysisService");
const { parseLabel } = require("./labelParserService");
const { createNormalizedProduct, createVerificationState } = require("../models/productModel");

const OPEN_FOOD_FACTS_URL = "https://world.openfoodfacts.org/api/v2/product";

/**
 * Fetches product metadata and declared nutrition from Open Food Facts by barcode
 * and runs regulatory analysis while returning a canonical normalizedProduct object.
 * @param {string} barcode - EAN/UPC barcode string
 * @returns {Promise<object>}
 */
async function fetchAndAnalyzeBarcode(barcode) {
  const cleanBarcode = String(barcode || "").trim();
  if (!cleanBarcode || !/^\d+$/.test(cleanBarcode)) {
    throw new Error("Invalid barcode. Must be a numeric string.");
  }

  try {
    const url = `${OPEN_FOOD_FACTS_URL}/${cleanBarcode}.json`;
    const response = await axios.get(url, {
      headers: {
        "User-Agent": "NutriVision-Food-Label-Analyzer/2.0 (academic-regulatory-research)",
      },
      timeout: 10000,
    });

    const data = response.data;
    if (!data || data.status !== 1 || !data.product) {
      return {
        found: false,
        barcode: cleanBarcode,
        message: `Product with barcode ${cleanBarcode} was not found in the Open Food Facts global database.`,
      };
    }

    const p = data.product;
    const productName = p.product_name || p.product_name_en || "Unknown Product";
    const brand = p.brands || p.brands_tags?.[0] || "Unknown Brand";
    const ingredientsText =
      p.ingredients_text ||
      p.ingredients_text_en ||
      p.ingredients_text_with_allergens ||
      "";
    const nutrition = extractOffNutriments(p);
    const nutritionAnalysis = analyzeNutrition(nutrition);
    const parsedLabel = ingredientsText ? parseLabel(ingredientsText) : null;
    const imageUrl = p.image_url || p.image_front_url || null;
    const quantity = p.quantity || null;
    const countries = p.countries || null;
    const countryOfOrigin = p.origins || p.countries || null;

    let analysis = null;
    if (ingredientsText) {
      analysis = analyzeIngredients(ingredientsText, {
        source: "open_food_facts",
        verified: false,
        nutrition,
      });
    }

    const additivesFound = analysis
      ? analysis.flaggedAdditives.map((a) => ({
          id: a.id,
          code: a.code,
          name: a.name,
          category: a.category,
          matchedSnippet: a.matchedSnippet,
        }))
      : [];

    const sugarSourcesFound = analysis
      ? analysis.hiddenSugars.detectedSugars.map((s) => ({
          canonicalName: s.canonicalName,
          matchedAlias: s.matchedAlias,
          type: s.type,
        }))
      : [];

    const normalizedProduct = createNormalizedProduct({
      name: productName,
      brand,
      barcode: cleanBarcode,
      quantity,
      countries,
      countryOfOrigin,
      imageUrl,
      source: "open_food_facts",
      rawIngredientsText: ingredientsText,
      parsedLabel,
      additivesFound,
      sugarSourcesFound,
      nutrition,
      servingSize: nutrition.servingSize,
      verification: createVerificationState({
        source: "open_food_facts",
        verified: false,
        extractedFields: [
          ...(ingredientsText ? ["ingredients"] : []),
          ...(nutrition.extractedFields || []).map((k) => `nutrition.${k}`),
        ],
        missingFields: [
          ...(!ingredientsText ? ["ingredients"] : []),
          ...(nutrition.missingFields || []).map((k) => `nutrition.${k}`),
        ],
        warnings: [
          "Open Food Facts is crowd-sourced; verify declared ingredients and nutrition against the physical pack.",
        ],
      }),
      analysis,
    });

    return {
      found: true,
      barcode: cleanBarcode,
      product: {
        productName,
        brand,
        ingredientsText,
        nutriScore: nutrition.nutriScore,
        offNovaGroup: nutrition.offNovaGroup,
        imageUrl,
        quantity,
        countries,
        servingSize: nutrition.servingSize,
        nutrition,
      },
      nutritionAnalysis,
      normalizedProduct,
      hasIngredients: Boolean(ingredientsText),
      analysis,
    };
  } catch (error) {
    console.error("Open Food Facts fetch error:", error.message);
    if (error.code === "ECONNABORTED" || error.code === "ENOTFOUND") {
      throw new Error("Failed to reach Open Food Facts network service. Please check your internet connection.");
    }
    throw new Error(`Open Food Facts query failed: ${error.message}`);
  }
}

module.exports = {
  fetchAndAnalyzeBarcode,
};
