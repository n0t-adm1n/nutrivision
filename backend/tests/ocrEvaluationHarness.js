/**
 * OCR Evaluation Harness (Ready for 30–50 Real Packaged Food Label Images)
 *
 * Usage:
 *   1. Place real packaged food label images inside `backend/tests/ocr_eval/images/`.
 *   2. Record manual ground truth in `backend/tests/ocr_eval/manifest.json`.
 *   3. Run: node backend/tests/ocrEvaluationHarness.js
 *
 * Never fabricates accuracy figures — exits clearly when no real dataset is present.
 */

const fs = require("fs");
const path = require("path");
const { extractTextFromImage } = require("../services/ocrService");
const { extractStructuredProduct } = require("../services/labelExtractionService");

const EVAL_DIR = path.join(__dirname, "ocr_eval");
const MANIFEST_PATH = path.join(EVAL_DIR, "manifest.json");
const IMAGES_DIR = path.join(EVAL_DIR, "images");

const NUTRITION_KEYS = [
  "energy",
  "totalFat",
  "saturatedFat",
  "transFat",
  "carbohydrates",
  "totalSugars",
  "addedSugars",
  "protein",
  "sodium",
];

function tokenOverlapScore(expectedText, actualText) {
  const norm = (s) =>
    String(s || "")
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((t) => t.length > 1);
  const exp = new Set(norm(expectedText));
  const act = new Set(norm(actualText));
  if (exp.size === 0) return null;
  let hits = 0;
  for (const t of exp) {
    if (act.has(t)) hits += 1;
  }
  return hits / exp.size;
}

async function runEvaluation() {
  if (!fs.existsSync(MANIFEST_PATH)) {
    console.log("OCR evaluation dataset not found at:", MANIFEST_PATH);
    console.log("Add 30-50 real packaged food label images and manifest.json (see backend/tests/ocr_eval/README.md).");
    console.log("No accuracy metrics reported because no real image dataset has been evaluated yet.");
    return;
  }

  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, "utf-8"));
  if (!Array.isArray(manifest) || manifest.length === 0) {
    console.log("manifest.json is empty. Add entries before running evaluation.");
    return;
  }

  let evaluatedCount = 0;
  let ingredientScoreSum = 0;
  let ingredientEvaluated = 0;
  let nutritionTotal = 0;
  let nutritionExact = 0;
  let unitExact = 0;
  let servingTotal = 0;
  let servingExact = 0;
  const errors = [];

  for (const entry of manifest) {
    const imgPath = path.join(IMAGES_DIR, entry.imageFile);
    if (!fs.existsSync(imgPath)) {
      console.warn(`Skipping missing image: ${entry.imageFile}`);
      continue;
    }

    const buffer = fs.readFileSync(imgPath);
    const ocr = await extractTextFromImage(buffer);
    const product = extractStructuredProduct({
      fullText: ocr.text,
      source: "ocr",
      ocrConfidence: ocr.confidence,
      confidenceLevel: ocr.confidenceLevel,
    });
    evaluatedCount += 1;

    if (entry.groundTruth?.ingredientsText) {
      const score = tokenOverlapScore(entry.groundTruth.ingredientsText, product.ingredients.rawText);
      if (score !== null) {
        ingredientScoreSum += score;
        ingredientEvaluated += 1;
        if (score < 0.8) {
          errors.push({ image: entry.imageFile, field: "ingredients", score: Number(score.toFixed(2)) });
        }
      }
    }

    if (entry.groundTruth?.servingSize) {
      servingTotal += 1;
      const actualServe = String(product.servingSize || "").toLowerCase().replace(/\s+/g, "");
      const expServe = String(entry.groundTruth.servingSize).toLowerCase().replace(/\s+/g, "");
      if (actualServe === expServe) servingExact += 1;
      else errors.push({ image: entry.imageFile, field: "servingSize", expected: expServe, actual: actualServe });
    }

    for (const key of NUTRITION_KEYS) {
      const expected = entry.groundTruth?.nutrition?.[key];
      if (!expected || expected.value === undefined) continue;
      nutritionTotal += 1;
      const actual = product.nutrition.fields?.[key];
      if (actual && actual.value === expected.value) {
        nutritionExact += 1;
      } else {
        errors.push({
          image: entry.imageFile,
          field: `nutrition.${key}`,
          expected: expected.value,
          actual: actual ? actual.value : null,
        });
      }
      if (actual && expected.unit && actual.unit === expected.unit) {
        unitExact += 1;
      }
    }
  }

  console.log("=== Real-Image OCR Evaluation Report ===");
  console.log(`Images evaluated: ${evaluatedCount}`);
  if (ingredientEvaluated > 0) {
    console.log(`Ingredient token recall: ${((ingredientScoreSum / ingredientEvaluated) * 100).toFixed(1)}%`);
  }
  if (nutritionTotal > 0) {
    console.log(`Numeric nutrition accuracy: ${((nutritionExact / nutritionTotal) * 100).toFixed(1)}% (${nutritionExact}/${nutritionTotal})`);
    console.log(`Unit match accuracy: ${((unitExact / nutritionTotal) * 100).toFixed(1)}% (${unitExact}/${nutritionTotal})`);
  }
  if (servingTotal > 0) {
    console.log(`Serving size accuracy: ${((servingExact / servingTotal) * 100).toFixed(1)}% (${servingExact}/${servingTotal})`);
  }
  console.log(`Logged discrepancies: ${errors.length}`);
  if (errors.length > 0) {
    console.log(JSON.stringify(errors.slice(0, 20), null, 2));
  }
}

runEvaluation().catch((err) => {
  console.error("OCR evaluation error:", err);
  process.exit(1);
});
