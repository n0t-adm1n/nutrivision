# NutriVision — Packaged Food Label Analysis & Regulatory Compliance Platform

NutriVision is a stateless, explainable web application for analyzing **declared packaged-food labels**. It extracts ingredient declarations and Nutrition Facts via local OCR, Open Food Facts barcode lookup, or manual entry, guides users through a **Human-in-the-Loop Verification Screen**, and runs independent nutrition, ingredient intelligence, multi-product comparison, and cross-jurisdiction regulatory checks (**India – FSSAI**, **European Union**, and **United States – FDA**).

> **Project Direction:** NutriVision strictly analyzes *declared packaged-food label information*. Estimating calories or macronutrients from photographs of prepared/cooked meals has been abandoned because reliable nutritional composition cannot be inferred from food photos.

---

## Problem Statement
Packaged food labels often use INS/E-number additive codes, overlapping sugar aliases, animal/insect-derived glazing agents exempt from India's brown non-veg dot, and regional formulation differences across markets. Ordinary consumers struggle to interpret these declarations or compare products consistently without clear, transparent, and honest tooling.

## Objectives
- Extract structured **Ingredient Declarations** and **Nutrition Facts** separately from packaged food labels.
- Never silently treat uncertain OCR text or missing values as verified facts or zeros.
- Provide explainable nutrition breakdown (per 100g/ml & per serving) using a single cited daily reference standard (**India FSSAI Labelling & Display Regulations 2020 — 2,000 kcal Adult RDA**).
- Flag hidden sugars, allergens (declared vs. possible ingredient matches), additives, veg-dot blindspots, and provisional NOVA processing indications.
- Support objective multi-product comparison (2–4 products) and curated India vs. EU dual-quality case studies.
- Operate **statelessly** with no database and strictly in-memory image processing (`multer.memoryStorage()`).

## Technology Stack
- **Frontend:** React 19, Vite 8, Axios, vanilla CSS design system (zero chart library dependencies)
- **Backend:** Node.js (CommonJS), Express 5, Multer (memory storage), Tesseract.js (`eng.traineddata` locally)
- **External Data Source:** Public [Open Food Facts API v2](https://world.openfoodfacts.org/) (no API key required)
- **Datasets:** Local curated JSON files (`backend/data/`) — no database

---

## Core Features
1. **Smart Label Scanner (`ScannerTab.jsx`)**
   - **Manual & Samples:** Paste ingredients and optional Nutrition Facts text, or load one-click demo Indian snacks.
   - **Image OCR:** Upload either a combined label photo or separate **Ingredients** and **Nutrition Facts** photos (JPEG/PNG/WebP ≤ 5 MB), processed strictly in memory via Tesseract.js.
   - **Barcode Lookup:** Numeric EAN/UPC lookup via Open Food Facts retrieving metadata, ingredients, Nutri-Score, serving size, and declared `nutriments`.
2. **Human-in-the-Loop Verification Screen (`LabelVerificationPanel.jsx`)**
   - Displays extraction completeness (`Extracted` / `Uncertain` / `Missing`), collapsible raw OCR text, editable product metadata, Section A ingredient declaration (with packaging order preview & allergens), and Section B 9-field Nutrition Facts editor.
   - Blank fields remain `Missing` (`null`); explicit `0` stays `0`.
   - Requires explicit user review/confirmation checkbox before clearing the `unverified_ocr` warning.
3. **Food Intelligence & Nutrition Analysis (`FoodIntelligencePanel.jsx`)**
   - Dedicated tabs: **Nutrition**, **Ingredients**, **Additives**, **Allergens**, **Sugar Sources**, and **Processing**.
   - Per 100g/ml vs. Per Serving toggle with strict `g`/`ml` compatibility checks.
   - Visual macronutrient bar chart and `% Daily Ref` progress tracks against FSSAI 2020.
   - Separates explicitly declared allergens (`Contains / May contain`) from possible ingredient-based matches, with safety caveats.
   - Flags automated NOVA indications as `PROVISIONAL` when based on a single marker, short text, or unverified OCR.
4. **Product Comparison (`CompareItemsTab.jsx`)**
   - Compares **2 to 4 products** populated via scanner results (`Send to Compare`), barcode lookup, OCR, or manual entry.
   - Four dimensions: **Nutrition** (grouped bar chart + per-100g/ml & per-serving deltas), **Ingredients** (shared, unique, order differences, sugars), **Additives & Allergens**, and **Regulatory**.
   - Generates a neutral, factual summary mentioning missing data without declaring any product universally healthier.
5. **India vs. EU Dual-Quality Study (`DualQualityTab.jsx`)**
   - 10 curated case studies distinguishing same-brand regional variants from non-directly-comparable category equivalents, with transparent provenance fields (`country`, `source`, `sourceUrl`, `collectionDate`).
6. **Regulatory Analyzer & API PDF Report Generator**
   - Cautious status labels (*"No listed regulatory trigger detected"*, *"Potential regulatory violation detected"*, *"Warning or category-dependent restriction"*, *"Insufficient information to determine status"*, *"No matching issue identified in available label data"*).
   - Every finding traces rule ID, jurisdiction, rationale, missing concentration/category details, statute citation, portal URL, and `requires_manual_verification` flag.
   - Pure-Node PDF 1.4 report endpoint (`POST /api/reports/pdf`) generating 14-section audit reports from real product/analysis data. *(The UI download button is intentionally omitted; the API endpoint remains available.)*

---

## Architecture
```text
nutrivision/
├── backend/
│   ├── data/
│   │   ├── dataLoader.js                 # Cached JSON loader
│   │   ├── regulatoryRules.json          # 26 additive rules (FSSAI / EU / US FDA)
│   │   ├── hiddenSugars.json             # 18 caloric sugar sources with explanations
│   │   ├── ingredientKnowledge.json      # 21 common food ingredients
│   │   ├── allergens.json                # 9 major allergen groups (declared vs aliases)
│   │   └── dualQualityPairs.json         # 10 India vs. EU/UK comparisons
│   ├── models/
│   │   └── productModel.js               # Canonical stateless product schema
│   ├── services/
│   │   ├── ocrService.js                 # In-memory Tesseract.js OCR + confidence levels
│   │   ├── labelParserService.js         # Section splitter, ingredients, allergens, origin
│   │   ├── nutritionParserService.js     # 9-field Nutrition Facts parser (units, OCR cleanup)
│   │   ├── labelExtractionService.js     # Combines Section A & B into unverified product
│   │   ├── ingredientAnalysisService.js  # Additives, hidden sugars, veg-dot, NOVA logic
│   │   ├── ingredientIntelligenceService.js # Explanations, allergens, provisional NOVA
│   │   ├── nutritionAnalysisService.js   # Per-serving math, FSSAI 2020 %RDA, comparison
│   │   ├── regulatoryService.js          # Cautious labels & multi-jurisdiction findings
│   │   ├── analyzerService.js            # Backwards-compatible orchestration facade
│   │   ├── comparisonService.js          # 2–4 product comparison engine
│   │   ├── openFoodFactsService.js       # Open Food Facts v2 client & normalizer
│   │   └── pdfReportService.js           # Zero-dependency PDF 1.4 report generator
│   ├── tests/                            # Unit, integration & OCR evaluation harness
│   ├── .env.example
│   └── server.js                         # Express API server (guard-wrapped listen)
└── frontend/
    └── src/
        ├── constants/demoData.js         # Shared barcode presets
        ├── services/api.js               # Centralized Axios API client
        └── components/                   # LandingPage, ScannerTab, LabelVerificationPanel,
                                          # FoodIntelligencePanel, CompareItemsTab,
                                          # DualQualityTab, ComplianceVerdict,
                                          # ConsumerSummary, AdditivesTable, Header, Icons
```

---

## Installation & Running

### Prerequisites
- Node.js 18+ (tested on Node.js 25) and npm.

### Backend
```bash
cd backend
npm install
cp .env.example .env   # optional; PORT defaults to 5000
npm start
```

### Frontend
```bash
cd frontend
npm install
npm run dev            # Vite dev server (default http://localhost:5173)
```

### Environment Variables
- `backend/.env`: `PORT` (defaults to `5000`). **No external API keys are required.**
- `frontend`: optional `VITE_API_URL` (defaults to `http://localhost:5000/api`).

---

## API Overview
| Method & Route | Purpose |
|---|---|
| `GET /api/health` | Service status and loaded dataset counts |
| `POST /api/ocr` | Single-image in-memory OCR (`image` multipart field) |
| `POST /api/ocr/label` | Structured dual-section OCR (`image` OR `ingredientsImage` + `nutritionImage`) |
| `POST /api/parse-label` | Parse raw/pasted ingredients & nutrition text into a structured product |
| `POST /api/analyze-text` | Run regulatory, nutrition & ingredient intelligence analysis |
| `POST /api/intelligence/analyze` | Independent Nutrition Analysis + Ingredient Intelligence endpoint |
| `POST /api/intelligence/compare-nutrition` | Compare two nutrition objects (per 100g/ml & per serving) |
| `GET /api/barcode/:code` | Fetch & normalize product + `nutriments` from Open Food Facts |
| `POST /api/compare-products` | Compare 2–4 products across 4 dimensions |
| `POST /api/compare-custom` | Legacy 2-product regulatory comparison |
| `GET /api/comparisons` | Curated India vs. EU dual-quality dataset |
| `GET /api/rules` | Full regulatory ruleset for transparency |
| `POST /api/reports/pdf` | Generate downloadable 14-section PDF audit report |

---

## Testing
Run all 7 backend test suites (unit + HTTP integration):
```bash
npm --prefix backend test
```

Run frontend linting and production build:
```bash
npm --prefix frontend run lint
npm --prefix frontend run build
```

Run the real-image OCR evaluation harness (once 30–50 real label photos and `manifest.json` are placed in `backend/tests/ocr_eval/`):
```bash
npm --prefix backend run eval:ocr
```

---

## Known Limitations
- **Declared data only:** NutriVision does not estimate nutrients from photos of prepared meals, determine actual chemical composition, verify additive concentrations (`mg/kg`), or detect undeclared ingredients/cross-contact allergens.
- **No complete legal compliance guarantee:** An ingredient list alone cannot confirm statutory compliance with food-category maximum limits or laboratory thresholds.
- **No medical or dietary advice:** Outputs are strictly informational and academic.
- **Manual regulatory verification pending:** All 26 entries in `backend/data/regulatoryRules.json` are marked `requires_manual_verification` (`lastVerifiedDate: null`) until re-checked against the latest official FSSAI, EUR-Lex/EFSA, and US FDA gazettes (notably Erythrosine `e127`, BVO, Quinoline Yellow `e104`, and TBHQ `ins319`).
- **Crowd-sourced barcode coverage:** Open Food Facts entries vary in completeness; two preset Indian barcodes (`8901058852391`, `8901764012235`) currently return `404` on Open Food Facts.
- **Real-image OCR benchmark pending:** No real 30–50 photo dataset is committed in this repository, so no real-image OCR accuracy percentage is claimed yet.
- **India vs. EU provenance:** `collectionDate` and `sourceUrl` in `dualQualityPairs.json` are intentionally `null` pending physical-pack verification.
