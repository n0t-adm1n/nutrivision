const fs = require("fs");
const path = require("path");

const DATA_DIR = path.join(__dirname);

let cachedRules = null;
let cachedHiddenSugars = null;
let cachedDualQualityPairs = null;
let cachedIngredientKnowledge = null;
let cachedAllergens = null;

function loadJsonFile(filename, fallback) {
  const filePath = path.join(DATA_DIR, filename);
  try {
    const raw = fs.readFileSync(filePath, "utf-8");
    return JSON.parse(raw);
  } catch (err) {
    console.error(`Failed to load dataset ${filename}:`, err.message);
    return fallback;
  }
}

function getRegulatoryRules() {
  if (!cachedRules) {
    cachedRules = loadJsonFile("regulatoryRules.json", []);
  }
  return cachedRules;
}

function getHiddenSugars() {
  if (!cachedHiddenSugars) {
    cachedHiddenSugars = loadJsonFile("hiddenSugars.json", []);
  }
  return cachedHiddenSugars;
}

function getDualQualityPairs() {
  if (!cachedDualQualityPairs) {
    cachedDualQualityPairs = loadJsonFile("dualQualityPairs.json", []);
  }
  return cachedDualQualityPairs;
}

function getIngredientKnowledge() {
  if (!cachedIngredientKnowledge) {
    cachedIngredientKnowledge = loadJsonFile("ingredientKnowledge.json", []);
  }
  return cachedIngredientKnowledge;
}

function getAllergens() {
  if (!cachedAllergens) {
    cachedAllergens = loadJsonFile("allergens.json", []);
  }
  return cachedAllergens;
}

module.exports = {
  getRegulatoryRules,
  getHiddenSugars,
  getDualQualityPairs,
  getIngredientKnowledge,
  getAllergens,
};
