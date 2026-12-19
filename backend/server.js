const express = require("express");
const cors = require("cors");
const cookieParser = require("cookie-parser");
const multer = require("multer");
require("dotenv").config();

const { getRegulatoryRules, getDualQualityPairs } = require("./data/dataLoader");
const { extractTextFromImage } = require("./services/ocrService");
const { extractStructuredProduct } = require("./services/labelExtractionService");
const { analyzeNutrition, compareNutrition } = require("./services/nutritionAnalysisService");
const { analyzeIngredientIntelligence } = require("./services/ingredientIntelligenceService");
const { analyzeIngredients, compareTwoProducts } = require("./services/analyzerService");
const { compareMultipleProducts } = require("./services/comparisonService");
const { generateAuditReportPdf } = require("./services/pdfReportService");
const { fetchAndAnalyzeBarcode } = require("./services/openFoodFactsService");
const authRoutes = require("./routes/authRoutes");
const intakeLogRoutes = require("./routes/intakeLogRoutes");

const app = express();
const PORT = process.env.PORT || 5000;

// --------------------------------------------------
// Middleware
// --------------------------------------------------
const allowedOrigins = (process.env.CORS_ORIGIN || "http://localhost:5173")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use(
  cors({
    origin(origin, callback) {
      if (!origin || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      const err = new Error("Not allowed by CORS");
      err.status = 403;
      return callback(err);
    },
    credentials: true,
  })
);
app.use(cookieParser());
app.use(express.json({ limit: "2mb" }));

// --------------------------------------------------
// In-Memory Curated Data Sources (via centralized loader)
// --------------------------------------------------
const dualQualityPairs = getDualQualityPairs();
const regulatoryRules = getRegulatoryRules();

// --------------------------------------------------
// Multer Configuration (Strictly In-Memory)
// --------------------------------------------------
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024, // 5MB limit
  },
  fileFilter: (req, file, cb) => {
    const allowedMimes = ["image/jpeg", "image/png", "image/webp"];
    if (allowedMimes.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(
        new Error(
          "Invalid file type. Only JPEG, PNG, and WebP images are allowed."
        )
      );
    }
  },
});

// --------------------------------------------------
// Routes
// --------------------------------------------------

// 1. Health check
app.get("/api/health", (req, res) => {
  res.json({
    status: "OK",
    service: "NutriVision Food Label Regulatory & Dual-Quality Analyzer (India vs. EU)",
    rulesCount: regulatoryRules.length,
    comparisonsCount: dualQualityPairs.length,
  });
});

// 2. OCR Text Extraction (Stateless In-Memory)
app.post("/api/ocr", upload.single("image"), async (req, res, next) => {
  try {
    if (!req.file || !req.file.buffer) {
      return res.status(400).json({
        error: "No image file uploaded. Please upload a clear photo of the food ingredients label.",
      });
    }

    // Process image buffer in memory
    const ocrResult = await extractTextFromImage(req.file.buffer);

    // Buffer is automatically freed when req is garbage collected
    return res.json({
      success: true,
      text: ocrResult.text || "",
      confidence: ocrResult.confidence,
      confidenceLevel: ocrResult.confidenceLevel,
      requiresReview: ocrResult.requiresReview,
      verificationStatus: ocrResult.verificationStatus,
      warnings: ocrResult.warnings,
      characterCount: ocrResult.text ? ocrResult.text.length : 0,
      note: "Image processed strictly in memory and discarded.",
    });
  } catch (error) {
    console.error("OCR Route Error:", error);
    return res.status(500).json({
      error: error.message || "Failed to extract text from the uploaded image.",
    });
  }
});

// 2b. Phase 2 Smart Label OCR (Combined image OR separate Ingredients + Nutrition images)
const labelUpload = upload.fields([
  { name: "image", maxCount: 1 },
  { name: "ingredientsImage", maxCount: 1 },
  { name: "nutritionImage", maxCount: 1 },
]);

app.post("/api/ocr/label", labelUpload, async (req, res) => {
  try {
    const files = req.files || {};
    const combinedFile = files.image?.[0] || null;
    const ingredientsFile = files.ingredientsImage?.[0] || null;
    const nutritionFile = files.nutritionImage?.[0] || null;

    if (!combinedFile && !ingredientsFile && !nutritionFile) {
      return res.status(400).json({
        error:
          "Please upload a combined label photo ('image') or separate 'ingredientsImage' / 'nutritionImage' files.",
      });
    }

    let fullText = "";
    let ingredientsText = "";
    let nutritionText = "";
    const confidences = [];
    const ocrWarnings = [];

    if (combinedFile?.buffer) {
      const result = await extractTextFromImage(combinedFile.buffer);
      fullText = result.text || "";
      confidences.push(result.confidence);
      ocrWarnings.push(...(result.warnings || []));
    }

    if (ingredientsFile?.buffer) {
      const result = await extractTextFromImage(ingredientsFile.buffer);
      ingredientsText = result.text || "";
      confidences.push(result.confidence);
      ocrWarnings.push(...(result.warnings || []).map((w) => `[Ingredients] ${w}`));
    }

    if (nutritionFile?.buffer) {
      const result = await extractTextFromImage(nutritionFile.buffer);
      nutritionText = result.text || "";
      confidences.push(result.confidence);
      ocrWarnings.push(...(result.warnings || []).map((w) => `[Nutrition] ${w}`));
    }

    const avgConfidence =
      confidences.length > 0
        ? Math.round(confidences.reduce((sum, c) => sum + c, 0) / confidences.length)
        : 0;
    const confidenceLevel =
      !fullText.trim() && !ingredientsText.trim() && !nutritionText.trim()
        ? "UNREADABLE"
        : avgConfidence >= 80
        ? "HIGH"
        : avgConfidence >= 50
        ? "MEDIUM"
        : "LOW";

    const structuredProduct = extractStructuredProduct({
      fullText,
      ingredientsText,
      nutritionText,
      source: "ocr",
      verified: false,
      ocrConfidence: avgConfidence,
      confidenceLevel,
      ocrWarnings,
      originalOcrText: {
        full: fullText || null,
        ingredients: ingredientsText || null,
        nutrition: nutritionText || null,
      },
      productName: req.body?.productName || "",
      brand: req.body?.brand || null,
      barcode: req.body?.barcode || null,
      countryOfOrigin: req.body?.countryOfOrigin || null,
    });

    return res.json({
      success: true,
      structuredProduct,
      note: "Images processed strictly in memory and discarded. Review and verify extracted fields before analysis.",
    });
  } catch (error) {
    console.error("Structured Label OCR Error:", error);
    return res.status(500).json({
      error: error.message || "Failed to extract structured label information from image(s).",
    });
  }
});

// 2c. Phase 2 Structured Text Parsing (Manual / Pasted label sections without OCR image)
app.post("/api/parse-label", (req, res) => {
  try {
    const body = req.body || {};
    const structuredProduct = extractStructuredProduct({
      fullText: body.fullText || "",
      ingredientsText: body.ingredientsText || "",
      nutritionText: body.nutritionText || "",
      source: body.source || "manual",
      verified: Boolean(body.verified),
      ocrConfidence: typeof body.ocrConfidence === "number" ? body.ocrConfidence : null,
      confidenceLevel: body.confidenceLevel || null,
      originalOcrText: body.originalOcrText || null,
      productName: body.productName || "",
      brand: body.brand || null,
      barcode: body.barcode || null,
      countryOfOrigin: body.countryOfOrigin || null,
      servingSize: body.servingSize || null,
    });

    return res.json({
      success: true,
      structuredProduct,
    });
  } catch (error) {
    console.error("Parse Label Error:", error);
    return res.status(500).json({
      error: error.message || "Failed to parse label text.",
    });
  }
});

// 3. Deterministic Regulatory Analysis
app.post("/api/analyze-text", (req, res) => {
  try {
    const {
      ingredientsText,
      source,
      verified,
      ocrConfidence,
      confidenceLevel,
      warnings,
      nutrition,
      declaredAllergens,
    } = req.body || {};

    if (!ingredientsText || typeof ingredientsText !== "string" || !ingredientsText.trim()) {
      return res.status(400).json({
        error: "Please provide a non-empty 'ingredientsText' string in the request body.",
      });
    }

    const analysis = analyzeIngredients(ingredientsText, {
      source,
      verified,
      ocrConfidence,
      confidenceLevel,
      warnings,
      nutrition,
      declaredAllergens,
    });
    return res.json(analysis);
  } catch (error) {
    console.error("Analysis Error:", error);
    return res.status(500).json({
      error: error.message || "An unexpected error occurred during regulatory analysis.",
    });
  }
});

// 4. Open Food Facts Barcode Lookup & Regulatory Analysis
app.get("/api/barcode/:code", async (req, res) => {
  try {
    const { code } = req.params;
    const result = await fetchAndAnalyzeBarcode(code);

    if (!result.found) {
      return res.status(404).json(result);
    }

    return res.json(result);
  } catch (error) {
    console.error("Barcode Route Error:", error);
    return res.status(500).json({
      error: error.message || "Failed to retrieve or process barcode data.",
    });
  }
});

// 5. Curated India vs. EU Dual-Quality Dataset
app.get("/api/comparisons", (req, res) => {
  res.json({
    count: dualQualityPairs.length,
    products: dualQualityPairs,
  });
});

// 6. Regulatory Rules Database (Transparency)
app.get("/api/rules", (req, res) => {
  res.json({
    count: regulatoryRules.length,
    rules: regulatoryRules,
  });
});

// 7. Side-by-Side Custom Two-Item Regulatory Comparison
app.post("/api/compare-custom", (req, res) => {
  try {
    const { itemA, itemB } = req.body || {};

    if (
      !itemA ||
      typeof itemA.ingredientsText !== "string" ||
      !itemA.ingredientsText.trim()
    ) {
      return res.status(400).json({
        error: "Please provide non-empty ingredientsText for Item A.",
      });
    }

    if (
      !itemB ||
      typeof itemB.ingredientsText !== "string" ||
      !itemB.ingredientsText.trim()
    ) {
      return res.status(400).json({
        error: "Please provide non-empty ingredientsText for Item B.",
      });
    }

    const result = compareTwoProducts(itemA, itemB);
    return res.json(result);
  } catch (error) {
    console.error("Custom Compare Error:", error);
    return res.status(500).json({
      error: error.message || "Failed to compare the two ingredient lists.",
    });
  }
});

// 8. Phase 3: Food Intelligence (Independent Nutrition Analysis + Ingredient Intelligence)
app.post("/api/intelligence/analyze", (req, res) => {
  try {
    const body = req.body || {};
    const product = body.structuredProduct || null;
    const ingredientsText = product?.ingredients?.rawText ?? body.ingredientsText ?? "";
    const nutrition = product?.nutrition ?? body.nutrition ?? null;
    const source = product?.source ?? body.source ?? "manual";
    const verified = Boolean(product?.verification?.verified ?? body.verified);
    const declaredAllergens =
      product?.ingredients?.declaredAllergens ?? body.declaredAllergens ?? [];

    const nutritionAnalysis = analyzeNutrition(nutrition);
    const ingredientIntelligence = analyzeIngredientIntelligence(ingredientsText, {
      source,
      verified,
      declaredAllergens,
    });
    const regulatoryAnalysis = ingredientsText.trim()
      ? analyzeIngredients(ingredientsText, {
          source,
          verified,
          ocrConfidence: product?.verification?.confidence ?? body.ocrConfidence ?? null,
          confidenceLevel: product?.verification?.confidenceLevel ?? body.confidenceLevel ?? null,
          warnings: product?.verification?.warnings ?? body.warnings ?? [],
          nutrition,
          declaredAllergens,
        })
      : null;

    return res.json({
      success: true,
      analyzedAt: new Date().toISOString(),
      nutritionAnalysis,
      ingredientIntelligence,
      regulatoryAnalysis,
      disclaimer:
        "Analyzes declared packaged-food label information only. Does not determine actual chemical composition, predict medical effects, or provide personalized medical advice.",
    });
  } catch (error) {
    console.error("Food Intelligence Error:", error);
    return res.status(500).json({
      error: error.message || "Failed to run Food Intelligence analysis.",
    });
  }
});

// 9. Phase 3: Nutritional Comparison (Per 100g/ml & Per Serving)
app.post("/api/intelligence/compare-nutrition", (req, res) => {
  try {
    const { nutritionA, nutritionB } = req.body || {};
    const result = compareNutrition(nutritionA || null, nutritionB || null);
    return res.json({
      success: true,
      ...result,
    });
  } catch (error) {
    console.error("Nutrition Compare Error:", error);
    return res.status(500).json({
      error: error.message || "Failed to compare nutrition profiles.",
    });
  }
});

// 10. Phase 4: Multi-Product Comparison (2 to 4 products across 4 dimensions)
app.post("/api/compare-products", (req, res) => {
  try {
    const { products } = req.body || {};
    if (!Array.isArray(products) || products.length < 2) {
      return res.status(400).json({
        error: "Please provide at least 2 products in 'products' to compare.",
      });
    }

    const result = compareMultipleProducts(products);
    return res.json({
      success: true,
      ...result,
    });
  } catch (error) {
    console.error("Multi-Product Compare Error:", error);
    return res.status(400).json({
      error: error.message || "Failed to compare the selected products.",
    });
  }
});

// 11. Phase 5: Downloadable PDF Audit Report
app.post("/api/reports/pdf", (req, res) => {
  try {
    const { product = {}, analysis = null } = req.body || {};
    const ingredientsText = product?.ingredients?.rawText || analysis?.rawText || "";

    if (!analysis && !String(ingredientsText).trim()) {
      return res.status(400).json({
        error: "Please provide a product or analysis result before generating a PDF report.",
      });
    }

    const resolvedAnalysis =
      analysis ||
      analyzeIngredients(ingredientsText, {
        source: product?.source || "manual",
        verified: Boolean(product?.verification?.verified),
        ocrConfidence: product?.verification?.confidence ?? null,
        confidenceLevel: product?.verification?.confidenceLevel ?? null,
        warnings: product?.verification?.warnings ?? [],
        nutrition: product?.nutrition || null,
        declaredAllergens: product?.ingredients?.declaredAllergens ?? [],
      });

    const pdfBuffer = generateAuditReportPdf({
      product,
      analysis: resolvedAnalysis,
    });

    const safeName =
      String(product?.productName || "nutrivision-product")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 40) || "product";

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="nutrivision-${safeName}-report.pdf"`
    );
    return res.send(pdfBuffer);
  } catch (error) {
    console.error("PDF Report Generation Error:", error);
    return res.status(500).json({
      error: error.message || "Failed to generate PDF audit report.",
    });
  }
});

// 12. User Authentication (Cookie-based JWT; optional for guest scanning)
app.use("/api/auth", authRoutes);

// 13. Daily Packaged-Food Intake Logs (Requires authenticated session)
app.use("/api/logs", intakeLogRoutes);

// --------------------------------------------------
// Error Handling Middleware
// --------------------------------------------------
app.use((err, req, res, next) => {
  if (res.headersSent) {
    return next(err);
  }

  if (err instanceof multer.MulterError) {
    if (err.code === "LIMIT_FILE_SIZE") {
      return res.status(400).json({
        error: "Image exceeds the maximum allowed size of 5MB.",
      });
    }
    return res.status(400).json({ error: err.message });
  }

  if (err) {
    const isInvalidFileType =
      typeof err.message === "string" &&
      err.message.startsWith("Invalid file type.");
    const status = err.status || err.statusCode || (isInvalidFileType ? 400 : 500);
    return res.status(status).json({
      error: err.message || "An unexpected server error occurred.",
    });
  }

  next();
});

// --------------------------------------------------
// Start Server
// --------------------------------------------------
if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`NutriVision Regulatory Analyzer running on port ${PORT}`);
    console.log(`Loaded ${regulatoryRules.length} regulatory rules and ${dualQualityPairs.length} dual-quality pairs.`);
  });
}

module.exports = app;