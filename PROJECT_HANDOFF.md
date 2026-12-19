# NutriVision — AI Handoff & Architecture Report

> **Purpose:** Give any AI assistant (Gemini, ChatGPT, Claude, etc.) complete, accurate context on the **NutriVision** codebase so it can guide further development cleanly without breaking existing functionality or violating project constraints.

---

## 1. Snapshot & Git State
- **Project:** NutriVision — Packaged Food Label Analysis & Regulatory Compliance Platform (MCA Minor Project)
- **Repository:** `https://github.com/n0t-adm1n/nutrivision`
- **Current branch:** `v3` (branched cleanly from `v2` at commit `f943f6c`)
- **Latest commits (`v2` → `v3`):**
  - `f943f6c` `refactor(scanner): streamline barcode-first entry and verification flow`
  - `22f0067` `refactor(frontend): redesign Label Scanner for clarity and progressive disclosure`
  - `d21eddc` `test,docs: add end-to-end integration tests, OCR eval harness, and project docs`
  - `ed49e1a` `refactor(scanner): add structured label extraction, verification flow, and food intelligence`
  - `8b33800` `feat: improve regulatory transparency and add PDF audit reports`
  - `11d47b0` `feat: add multi-product comparison and remove 2.0 branding`
  - `412500f` `feat: add Phase 3 Food Intelligence and Nutrition Analysis engines`
  - `220f2e4` `feat(v2): modularize label pipeline and add structured OCR verification`
- **Branding rule:** Keep the name plain **`NutriVision`** (do **not** use `2.0` branding anywhere in UI, comments, or logs).

---

## 2. Project Direction & Hard Constraints (Do Not Violate)
1. **Packaged food labels only:** Estimating calories/macronutrients from photographs of prepared/cooked food has been permanently abandoned. The app analyzes **declared packaged-food label information** only.
2. **Stateless architecture:** No database, no user authentication, no file persistence. Uploaded images are processed strictly in memory via `multer.memoryStorage()` (JPEG/PNG/WebP, max 5 MB) and discarded immediately.
3. **No external AI/LLM API keys required:** OCR runs locally with `tesseract.js` + `backend/eng.traineddata`. Barcode lookups call the free public Open Food Facts v2 API. Regulatory, nutrition, and ingredient intelligence engines are **100% deterministic rule-based JS + curated JSON datasets**.
4. **Scientific & data honesty rules:**
   - Never treat missing nutrition values as `0` (keep `null` / `"Not declared"`; explicit `0` stays `0`).
   - Never derive `addedSugars` from `totalSugars`.
   - Never infer ingredient quantities/concentrations from packaging order.
   - Never mix daily reference standards across jurisdictions — `% Daily Ref` uses **India FSSAI (Labelling and Display) Regulations, 2020 (2,000 kcal Adult RDA)** exclusively.
   - Never calculate per-serving values across incompatible units (`g` vs `ml`).
   - Never claim an ingredient list establishes complete legal compliance (concentrations and exact statutory food categories are not printed on labels).
   - Never claim a product is allergen-free when OCR/text matching finds nothing.
   - Never invent regulation numbers, limits, effective dates, or URLs. Flag unverified rules as `requires_manual_verification`.
   - Never claim OCR accuracy figures without evaluating a real 30–50 image dataset.
5. **Explicit User UI Preferences (Keep These!):**
   - **`Barcode Lookup`** is the **first and default active tab** in the Label Scanner.
   - **`Scan barcode from image`** uses the browser's built-in `BarcodeDetector` API (in-memory, zero extra packages, with honest fallback message if unsupported by browser).
   - **No confirmation checkbox** on the verification screen — just a single **`Confirm & analyze`** button (clicking it submits `verified: true`).
   - Edit toggle button on the verification screen is named **`Edit`** (not `Edit all`).
   - Verification screen is a **single unified view** showing product metadata, ingredients, and all 9 nutrition facts at once (NOT a 4-step wizard).
   - **No Open Food Facts crowd-sourced warning banner** inside verification (`warnings: []`).
   - **No PDF download button** in the UI (the user explicitly removed it; `POST /api/reports/pdf` remains active on the backend).
   - **Calm, minimal, consumer-facing UI** (flat white canvas, subtle hairline dividers, generous whitespace, progressive disclosure, restrained colors: charcoal text, muted grey secondary, green accent, amber caution, red only for serious warnings). Avoid heavy nested bordered cards and dashboard clutter.

---

## 3. Tech Stack
- **Frontend (`frontend/`):** React `^19.3.1`, Vite `^8.3.6`, Axios `^1.21.1`, vanilla CSS (`App.css`), zero external charting libraries.
- **Backend (`backend/`):** Node.js (CommonJS), Express `^5.3.0`, Multer `^2.5.0`, Tesseract.js `^7.0.0`, Axios `^1.21.1`, CORS `^2.8.6`, dotenv `^18.0.10`.
- **External API:** `https://world.openfoodfacts.org/api/v2/product/{code}.json` (no API key).
- **Environment variables:**
  - `backend/.env` (untracked; see `backend/.env.example`): `PORT` (defaults to `5000`).
  - Frontend optional env: `VITE_API_URL` (defaults to `http://localhost:5000/api`).

---

## 4. Directory & Module Map

### Backend (`backend/`)
- **`server.js`** — Express 5 app with all routes, `multer.memoryStorage()` upload limits (5 MB, JPEG/PNG/WebP), error handler, and `if (require.main === module) app.listen(...)` guard so tests can import `app` without binding a port.
- **Data Layer (`backend/data/`):**
  - `dataLoader.js` — Cached loader exporting `getRegulatoryRules()`, `getHiddenSugars()`, `getDualQualityPairs()`, `getIngredientKnowledge()`, `getAllergens()`.
  - `regulatoryRules.json` — **26 rules** covering FSSAI, EU, and US FDA. Each rule preserves original flat fields AND has a structured `jurisdictions` array (3 entries per rule) with `foodCategory`, `status`, `maxPermittedLevel`, `conditions`, `regulationName`, `officialUrl`, `effectiveDate`, `lastVerifiedDate`, and `verificationStatus`.
  - `hiddenSugars.json` — **18 caloric sugar sources**, each with `canonicalName`, `aliases`, `type`, `risk`, `whyCategorized`.
  - `ingredientKnowledge.json` — **21 common food ingredients** with `canonicalName`, `aliases`, `category`, `commonPurpose`, `labelInfo`, `regulatoryRef`.
  - `allergens.json` — **9 allergen groups** (`milk`, `peanuts`, `tree_nuts`, `soy`, `wheat`, `eggs`, `fish`, `crustaceans`, `sesame`) separating `declaredTerms` from `ingredientAliases`.
  - `dualQualityPairs.json` — **10 India vs. EU/UK product comparisons**, with `comparabilityStatus` (`comparable_regional_variant` vs `not_directly_comparable_equivalent`), `variantNote`, `collectionDate: null`, and per-market `country`, `source`, `sourceUrl: null`.
- **Model (`backend/models/productModel.js`):**
  - Canonical stateless product structure with top-level `productName`, `brand`, `barcode`, `countryOfOrigin`, `servingSize`, `source` (`ocr` | `open_food_facts` | `manual` | `sample`), `originalOcrText`, plus `identity`, `ingredients`, `nutrition`, `verification`, and `analysis`.
- **Services (`backend/services/`):**
  - `ocrService.js` — In-memory `tesseract.js` extraction returning `{ text, confidence, confidenceLevel, requiresReview: true, verificationStatus: "unverified_ocr", warnings }`.
  - `labelParserService.js` — `splitLabelSections()`, top-level ingredient splitting preserving parentheses, `%` extraction, INS/E code tokens, declared allergen statements, Annex V warnings, explicit veg/non-veg indicator (`unknown` unless printed), and country of origin.
  - `nutritionParserService.js` — 9-field Nutrition Facts parser (`energy`, `totalFat`, `saturatedFat`, `transFat`, `carbohydrates`, `totalSugars`, `addedSugars`, `protein`, `sodium`) handling `kcal`/`kJ`/`g`/`mg`, dual `kJ / kcal`, decimal commas (`12,5 g`), `Includes Xg Added Sugars`, safe numeric OCR fixes (`O`/`l` adjacent to digits/decimals), `trace`/`< 0.1 g` flagged `uncertain` (`value: null`), and multi-column detection.
  - `labelExtractionService.js` — Combines `labelParserService` + `ingredientAnalysisService` (IDs only) + `nutritionParserService` into an unverified canonical `structuredProduct`.
  - `ingredientAnalysisService.js` — `detectAdditives()`, `detectHiddenSugars()` (uses global longest-first alias masking so `"Coconut Sugar"` is NOT double-counted as `"Sugar"`), `detectVegDotBlindspots()`, `calculateNovaGroup()`.
  - `ingredientIntelligenceService.js` — `buildIngredientExplanations()`, `analyzeSugarSources()`, `detectAllergens()` (declared vs. possible ingredient matches), `buildAdditiveIntelligence()`, `assessProcessingIndicator()` (marks NOVA as `automated_indication`, flags single-marker / short text / unverified OCR as `PROVISIONAL`).
  - `nutritionAnalysisService.js` — `extractOffNutriments()`, `parseServingSize()`, `computePerServing()` (`Nutrient per 100 × Serving size / 100` with strict `g`/`ml` compatibility), `analyzeNutrition()` (single **India FSSAI 2020 — 2,000 kcal Adult RDA** standard), `compareNutrition()`.
  - `regulatoryService.js` — Cautious `RESULT_LABELS`, `buildRegulatoryFindings()`, `categorizeAdditives()`, `evaluateEuCompliance()`. Keeps legacy `verdict` (`COMPLIANT` / `RESTRICTED_WARNING_REQUIRED` / `NON_COMPLIANT` / `INSUFFICIENT_INFO`) for backwards compatibility while adding `statusLabel`, `regulatoryFindings`, `unverifiedRuleCount`, and `legalComplianceDisclaimer`. Preserves co-occurring `restrictedAdditives` even when higher-severity flags exist.
  - `analyzerService.js` — Thin backwards-compatible orchestration facade (`analyzeIngredients`, `compareTwoProducts`, plus re-exports).
  - `comparisonService.js` — Multi-product comparison engine (**2–4 products**) across Nutrition, Ingredients (shared, unique, order differences, sugars, allergens), Additives & Regulatory, and a neutral factual summary (never declares one product universally healthier).
  - `openFoodFactsService.js` — Fetches Open Food Facts v2 product metadata + full 9-field `nutrition` (sodium converted to `mg` with source note) + `normalizedProduct`. `warnings: []` (crowd-sourced disclaimer intentionally removed).
  - `pdfReportService.js` — Zero-dependency pure-Node PDF 1.4 generator producing 14-section academic audit reports with tables, vector macronutrient bar chart, and byte-accurate `xref` table.
- **Tests (`backend/tests/`):**
  - `analyzer.test.js` (10 tests) — Core additive/sugar/veg-dot/NOVA/TBHQ/2-item comparison tests.
  - `phase1Services.test.js` (5 tests) — Parser, OFF normalization, co-occurring restrictions, OCR confidence, product model.
  - `phase2LabelScanner.test.js` (6 tests) — Label layouts, explicit `0` vs `null`, dual `kJ/kcal`, decimal commas, messy OCR, section splitting.
  - `phase3Intelligence.test.js` (6 tests) — Per-serving math, FSSAI 2020 `%RDA`, unit mismatch guard, hidden sugars, allergens, provisional NOVA.
  - `phase4Comparison.test.js` (6 tests) — Complete/missing nutrition, different serving sizes, `100g` vs `100ml`, identical ingredients, 3-product diff, bounds.
  - `phase5RegulatoryAndReport.test.js` (4 tests) — 3-jurisdiction schema, 5 cautious labels, traceable findings, real `pdfinfo` + `pdftotext` PDF verification.
  - `integration.test.js` (5 tests) — Ephemeral-port HTTP end-to-end API tests + error/validation checks.
  - `ocrEvaluationHarness.js` + `ocr_eval/README.md` — Ready-to-run harness for evaluating 30–50 real label images once collected.

### Frontend (`frontend/src/`)
- **`App.jsx`** — Top-level view switcher (`home` | `scanner` | `compare` | `dualQuality`), default `scannerConfig.mode: "barcode"`, `compareInbox` + `compareLaunchId` for sending scanned products to `CompareItemsTab` without `useEffect` cascading renders.
- **`services/api.js`** — Centralized Axios client (`API_BASE = import.meta.env.VITE_API_URL || "http://localhost:5000/api"`) + `validateImageFile()`.
- **`constants/demoData.js`** — Shared `DEMO_BARCODES` list.
- **Active Components:**
  - `Header.jsx` — Clean navbar (`Overview`, `Label Scanner`, `Compare Two`).
  - `LandingPage.jsx` + `HeroIllustration.jsx` — Split editorial hero + 3-column feature strip (links to `Label Scanner`, `Compare Two`, and `India vs. EU Study`).
  - `ScannerTab.jsx` — Single-stage flow (`Input` → `Verify` → `Results`). Tabs in order: **`Barcode Lookup`** (default, supports text entry + `Enter` submit + `Scan barcode from image` via `BarcodeDetector`), **`Image OCR`** (combined OR split Ingredients/Nutrition photos), **`Manual & Samples`**.
  - `LabelVerificationPanel.jsx` — Unified single-screen review view showing product metadata, ingredients, allergens/dietary indicator, and all 9 nutrition facts, with **`Edit`** toggle for editing everything and **`Confirm & analyze`** button (no checkbox).
  - `ScanResultsView.jsx` — Calm consumer-facing results page (`max-width: 780px`, hairline dividers, progressive disclosure): Compact header → Summary → Nutrition overview (7 essentials + `Per 100 g/ml` / `Per serving` switch + expandable all 9 values) → *"What you should know"* → Ingredient analysis (5 accordions) → Regulatory info (expandable table) → Processing indicator (compact NOVA) → Additional technical info (incl. raw OCR text).
  - `CompareItemsTab.jsx` — 2–4 product comparison across Nutrition (grouped horizontal bar chart + deltas), Ingredients, Additives & Allergens, and Regulatory, accepting scanner handoffs, barcode lookup, OCR, or manual input.
  - `DualQualityTab.jsx` — 10 India vs. EU/UK comparisons with comparability badges (`Regional Same-Brand Variant` vs `Not Directly Comparable (Equivalent SKU)`), inline oil highlighting, threshold-based sugar colors, and carousel fade/arrows.
  - `SampleChips.jsx`, `Icons.jsx`, `App.css`.
- **Preserved but currently unused components** (kept to avoid unrequested deletions; safe to remove only if user asks):
  - `ComplianceVerdict.jsx`, `ConsumerSummary.jsx`, `FoodIntelligencePanel.jsx`, `AdditivesTable.jsx`, `NutritionFactsCard.jsx`.
  - Also unused starter assets: `frontend/src/assets/hero.png`, `react.svg`, `vite.svg`, and duplicate root `eng.traineddata` (5.0 MB duplicate of `backend/eng.traineddata`).

---

## 5. Backend API Reference
| Endpoint | Purpose |
|---|---|
| `GET /api/health` | Status + dataset counts (`rulesCount: 26`, `comparisonsCount: 10`) |
| `POST /api/ocr` | Single-image local OCR (`image` field) |
| `POST /api/ocr/label` | Dual-section OCR (`image` OR `ingredientsImage` + `nutritionImage`) → unverified `structuredProduct` |
| `POST /api/parse-label` | Parse pasted ingredients/nutrition text → `structuredProduct` |
| `POST /api/analyze-text` | Run regulatory + nutrition + ingredient intelligence analysis (backwards-compatible) |
| `POST /api/intelligence/analyze` | Independent Nutrition Analysis + Ingredient Intelligence + regulatory summary |
| `POST /api/intelligence/compare-nutrition` | Compare two nutrition objects (per 100g/ml & per serving) |
| `GET /api/barcode/:code` | Open Food Facts lookup + normalized `nutrition` + `normalizedProduct` |
| `POST /api/compare-products` | Compare 2–4 products across 4 dimensions |
| `POST /api/compare-custom` | Legacy 2-product regulatory comparison |
| `GET /api/comparisons` | Curated 10 India vs. EU dual-quality pairs |
| `GET /api/rules` | Full 26-rule regulatory dataset |
| `POST /api/reports/pdf` | Generate 14-section downloadable PDF 1.4 report (no UI button currently) |

---

## 6. How to Run & Verify
```bash
# Backend
cd backend && npm install
cp .env.example .env   # optional; PORT defaults to 5000
npm start

# Frontend (separate terminal)
cd frontend && npm install
npm run dev            # http://localhost:5173

# Tests & Build Checks
npm --prefix backend test          # runs all 7 suites (42 tests)
npm --prefix backend run eval:ocr  # real-image OCR harness (needs manifest.json)
npm --prefix frontend run lint
npm --prefix frontend run build
```

**Latest Verified Results (at `f943f6c`):**
- `npm --prefix backend test` → **42/42 passed** (10 + 5 + 6 + 6 + 6 + 4 + 5 HTTP integration)
- `npm --prefix frontend run lint` → **0 errors, 0 warnings**
- `npm --prefix frontend run build` → **built cleanly** (`dist/assets/index-CEHIvKsS.js` 380.65 kB, `dist/assets/index-B7UykcRy.css` 64.43 kB)
- `pdfinfo` + `pdftotext` validated generated PDF 1.4 reports (all 14 sections present)
- Secret scan: no API keys in source; `backend/.env` and `*.traineddata` are untracked

---

## 7. Known Limitations & Recommended Next Steps for `v3`
1. **Manual regulatory verification (High Priority for MCA Report/Viva):** All 26 entries in `backend/data/regulatoryRules.json` are marked `requires_manual_verification` (`lastVerifiedDate: null`). Prioritize verifying **`e127` (Erythrosine / FD&C Red No. 3)**, **`bvo`**, **`e104` (Quinoline Yellow)**, and **`ins319` (TBHQ)** against current official FSSAI, EUR-Lex/EFSA, and US FDA gazettes and replace portal root URLs with exact statute URLs.
2. **Real-image OCR benchmark:** Collect 30–50 real Indian packaged food label photos, record ground truth in `backend/tests/ocr_eval/manifest.json`, and run `npm --prefix backend run eval:ocr` to produce genuine accuracy metrics.
3. **India vs. EU dataset provenance:** Populate real `collectionDate` and `sourceUrl` values in `backend/data/dualQualityPairs.json` from physical pack photos/official sites.
4. **Tighten bare numeric alias regex in `ingredientAnalysisService.js`:** Currently plain numeric codes like `319` or `102` after commas (e.g., `"salt, 319 mg"`) can false-positive as additives; tighten with negative lookahead for units (`mg`/`g`/`kcal`/`ml`) plus regression tests.
5. **Update dead preset barcodes:** In `frontend/src/constants/demoData.js`, `8901058852391` (Cerelac) and `8901764012235` (Maggi) currently return `404` on Open Food Facts. Replace them with verified live Indian EANs.
6. **Optional cleanup:** Remove unused legacy UI files (`ComplianceVerdict.jsx`, `ConsumerSummary.jsx`, `FoodIntelligencePanel.jsx`, `AdditivesTable.jsx`, `NutritionFactsCard.jsx`), starter assets (`hero.png`, `react.svg`, `vite.svg`), and duplicate root `eng.traineddata` (keep `backend/eng.traineddata`!) once confirmed not needed.
7. **Live browser testing:** Test mobile responsiveness, `BarcodeDetector` image upload in Chrome/Edge, and OCR extraction on curved/glossy Indian snack packets.
8. **Optional enhancement:** Add a lightweight `BarcodeDetector` camera stream (or `html5-qrcode`/`zxing` fallback for Firefox/Safari) if live webcam scanning is desired for the viva demo.

---

## 8. Suggested Starter Prompt for Another AI
> *"I'm working on NutriVision (MCA minor project), currently on branch `v3`. I've attached `PROJECT_HANDOFF.md` which describes the exact architecture, datasets, APIs, UI preferences, constraints, and test suite. Follow all constraints in Section 2 (especially: stateless, no database, plain `NutriVision` branding without `2.0`, barcode-first single-screen verification without checkbox, no fabricated regulatory data or fake accuracy claims). Here is what I want to work on next: **[describe task]**."*
