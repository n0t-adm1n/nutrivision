import { useState, useEffect } from "react";
import ComplianceVerdict from "./ComplianceVerdict";
import ConsumerSummary from "./ConsumerSummary";
import FoodIntelligencePanel from "./FoodIntelligencePanel";
import AdditivesTable from "./AdditivesTable";
import LabelVerificationPanel from "./LabelVerificationPanel";
import SampleChips from "./SampleChips";
import { CameraIcon, BarcodeIcon, SparklesIcon, ScanIcon } from "./Icons";
import {
  validateImageFile,
  extractStructuredLabelOcr,
  parseStructuredLabel,
  lookupBarcodeProduct,
  analyzeIngredientsText,
  downloadAuditReportPdf,
} from "../services/api";
import { DEMO_BARCODES } from "../constants/demoData";

const DEFAULT_SAMPLE_INGREDIENTS =
  "Sugar, Acidity Regulators (INS 330), Fruit Powder (1%), Colours (INS 171, INS 110, INS 102), Maltodextrin, Stabilizer (INS 466), Artificial Sweetener (INS 955)";

function createEmptyManualProduct(ingredientsText = "") {
  return {
    productName: "",
    brand: "",
    barcode: "",
    countryOfOrigin: "",
    servingSize: "",
    source: "manual",
    originalOcrText: null,
    ingredients: {
      rawText: ingredientsText,
      items: [],
      count: 0,
      declaredAllergens: [],
      declaredWarnings: [],
      additivesFound: [],
      sugarSourcesFound: [],
      dietaryIndicator: { status: "unknown", rawMatch: null },
    },
    nutrition: {
      available: false,
      basis: "100g",
      servingSize: "",
      nutriScore: null,
      fields: {
        energy: { value: null, unit: "kcal", status: "missing", note: null },
        energyKj: null,
        totalFat: { value: null, unit: "g", status: "missing", note: null },
        saturatedFat: { value: null, unit: "g", status: "missing", note: null },
        transFat: { value: null, unit: "g", status: "missing", note: null },
        carbohydrates: { value: null, unit: "g", status: "missing", note: null },
        totalSugars: { value: null, unit: "g", status: "missing", note: null },
        addedSugars: { value: null, unit: "g", status: "missing", note: null },
        protein: { value: null, unit: "g", status: "missing", note: null },
        sodium: { value: null, unit: "mg", status: "missing", note: null },
      },
      valuesPer100g: null,
      warnings: [],
    },
    verification: {
      status: "manual_input",
      requiresReview: false,
      verified: false,
      confidence: null,
      confidenceLevel: null,
      warnings: [],
    },
  };
}

export default function ScannerTab({
  initialText = "",
  initialMode = "samples",
  onSendToCompare,
}) {
  const [inputMode, setInputMode] = useState(initialMode); // "samples" | "upload" | "barcode"

  // Image upload mode state (Combined photo OR separate Ingredients & Nutrition photos)
  const [ocrLayout, setOcrLayout] = useState("combined"); // "combined" | "split"
  const [combinedFile, setCombinedFile] = useState(null);
  const [combinedPreview, setCombinedPreview] = useState(null);
  const [ingredientsFile, setIngredientsFile] = useState(null);
  const [ingredientsPreview, setIngredientsPreview] = useState(null);
  const [nutritionFile, setNutritionFile] = useState(null);
  const [nutritionPreview, setNutritionPreview] = useState(null);

  // Barcode mode state
  const [barcodeInput, setBarcodeInput] = useState("");
  const [barcodeProduct, setBarcodeProduct] = useState(null);

  // Manual entry mode state
  const [ingredientsText, setIngredientsText] = useState(
    initialText || DEFAULT_SAMPLE_INGREDIENTS
  );
  const [manualNutritionText, setManualNutritionText] = useState("");
  const [manualName, setManualName] = useState("");
  const [manualBrand, setManualBrand] = useState("");

  // Shared Phase 2 verification & analysis state
  const [structuredProduct, setStructuredProduct] = useState(null);
  const [isConfirmed, setIsConfirmed] = useState(false);
  const [analysisResult, setAnalysisResult] = useState(null);

  const [ocrLoading, setOcrLoading] = useState(false);
  const [parsingLoading, setParsingLoading] = useState(false);
  const [reparsing, setReparsing] = useState(false);
  const [analysisLoading, setAnalysisLoading] = useState(false);
  const [pdfLoading, setPdfLoading] = useState(false);
  const [barcodeLoading, setBarcodeLoading] = useState(false);
  const [error, setError] = useState("");

  // Revoke preview object URLs safely on change/unmount
  useEffect(() => {
    return () => {
      if (combinedPreview) URL.revokeObjectURL(combinedPreview);
    };
  }, [combinedPreview]);

  useEffect(() => {
    return () => {
      if (ingredientsPreview) URL.revokeObjectURL(ingredientsPreview);
    };
  }, [ingredientsPreview]);

  useEffect(() => {
    return () => {
      if (nutritionPreview) URL.revokeObjectURL(nutritionPreview);
    };
  }, [nutritionPreview]);

  const handleSelectImage = (file, setFile, setPreview) => {
    setError("");
    if (!file) return;
    const validationError = validateImageFile(file);
    if (validationError) {
      setError(validationError);
      return;
    }
    setFile(file);
    setPreview(URL.createObjectURL(file));
  };

  // Mode 2: Run Structured OCR (Combined OR Split)
  const handleRunOcr = async () => {
    const hasFile =
      ocrLayout === "combined"
        ? Boolean(combinedFile)
        : Boolean(ingredientsFile || nutritionFile);

    if (!hasFile) {
      setError(
        ocrLayout === "combined"
          ? "Please select a food packaging label photo first."
          : "Please upload an Ingredients photo and/or a Nutrition Facts photo."
      );
      return;
    }

    setOcrLoading(true);
    setError("");
    setBarcodeProduct(null);
    setAnalysisResult(null);

    try {
      const data = await extractStructuredLabelOcr(
        ocrLayout === "combined"
          ? { combinedFile }
          : { ingredientsFile, nutritionFile }
      );
      setStructuredProduct(data.structuredProduct);
      setIsConfirmed(false);
    } catch (err) {
      setError(err.response?.data?.error || "Failed to process image(s) with local OCR.");
    } finally {
      setOcrLoading(false);
    }
  };

  // Mode 3: Barcode Lookup -> Opens Verification Screen with Open Food Facts data
  const handleBarcodeLookup = async (codeToLookup) => {
    const code = String(codeToLookup || barcodeInput).trim();
    if (!code) {
      setError("Please enter a numeric barcode.");
      return;
    }

    setBarcodeLoading(true);
    setError("");
    setBarcodeProduct(null);
    setAnalysisResult(null);

    try {
      const data = await lookupBarcodeProduct(code);
      if (data.found && data.normalizedProduct) {
        setBarcodeProduct(data.product);
        setStructuredProduct(data.normalizedProduct);
        setIsConfirmed(false);
        if (!data.product?.ingredientsText) {
          setError(
            `Product "${data.product?.productName}" found, but no ingredients list is recorded in Open Food Facts. You can enter it manually below.`
          );
        }
      } else {
        setError(data.message || "Product not found.");
      }
    } catch (err) {
      setError(err.response?.data?.error || "Failed to fetch barcode info.");
    } finally {
      setBarcodeLoading(false);
    }
  };

  // Mode 1: Parse manual text/sample into the Verification Screen
  const handleReviewManualLabel = async () => {
    if (!ingredientsText.trim() && !manualNutritionText.trim()) {
      setError("Please enter declared ingredients and/or nutrition facts text.");
      return;
    }

    setParsingLoading(true);
    setError("");
    setBarcodeProduct(null);
    setAnalysisResult(null);

    try {
      const data = await parseStructuredLabel({
        productName: manualName.trim() || "Manual Label Entry",
        brand: manualBrand.trim() || null,
        ingredientsText: ingredientsText.trim(),
        nutritionText: manualNutritionText.trim(),
        source: "manual",
        verified: false,
      });
      setStructuredProduct(data.structuredProduct || createEmptyManualProduct(ingredientsText));
      setIsConfirmed(false);
    } catch (err) {
      setError(err.response?.data?.error || "Failed to structure the label text.");
    } finally {
      setParsingLoading(false);
    }
  };

  // Refresh structured Ingredient Declaration inside Verification Screen after user edits
  const handleReparseIngredients = async () => {
    if (!structuredProduct?.ingredients?.rawText?.trim()) return;
    setReparsing(true);
    setError("");
    try {
      const data = await parseStructuredLabel({
        ingredientsText: structuredProduct.ingredients.rawText,
        source: structuredProduct.source || "manual",
      });
      const updated = data.structuredProduct;
      setStructuredProduct((prev) => ({
        ...prev,
        ingredients: {
          ...prev.ingredients,
          ...updated.ingredients,
          rawText: prev.ingredients.rawText,
        },
        countryOfOrigin: prev.countryOfOrigin || updated.countryOfOrigin || null,
      }));
    } catch (err) {
      setError(err.response?.data?.error || "Failed to refresh ingredient structure.");
    } finally {
      setReparsing(false);
    }
  };

  // Run final regulatory + nutrition analysis from the verified product object
  const handleConfirmAndAnalyze = async () => {
    if (!structuredProduct?.ingredients?.rawText?.trim()) {
      setError("Please enter the product's declared ingredients before analyzing.");
      return;
    }

    setAnalysisLoading(true);
    setError("");

    try {
      const data = await analyzeIngredientsText({
        ingredientsText: structuredProduct.ingredients.rawText.trim(),
        source: structuredProduct.source || "manual",
        verified: isConfirmed,
        ocrConfidence: structuredProduct.verification?.confidence ?? null,
        confidenceLevel: structuredProduct.verification?.confidenceLevel ?? null,
        warnings: structuredProduct.verification?.warnings ?? [],
        nutrition: structuredProduct.nutrition || null,
        declaredAllergens: structuredProduct.ingredients?.declaredAllergens ?? [],
      });
      setAnalysisResult(data);
    } catch (err) {
      setError(err.response?.data?.error || "Analysis failed.");
    } finally {
      setAnalysisLoading(false);
    }
  };

  const handleSelectSample = (sampleText) => {
    setIngredientsText(sampleText);
    setError("");
    setBarcodeProduct(null);
  };

  const handleResetToInput = () => {
    setStructuredProduct(null);
    setAnalysisResult(null);
    setIsConfirmed(false);
    setError("");
  };

  return (
    <div className="scanner-container">
      {/* 1. Ingestion Surface (3 Clear Input Methods) */}
      {!structuredProduct && (
        <div className="surface-card ingestion-card">
          <div className="mode-segmented-bar">
            <button
              type="button"
              className={`mode-pill ${inputMode === "samples" ? "active" : ""}`}
              onClick={() => {
                setInputMode("samples");
                setError("");
              }}
            >
              <SparklesIcon className="mode-icon" />
              <span>Manual &amp; Samples</span>
            </button>
            <button
              type="button"
              className={`mode-pill ${inputMode === "upload" ? "active" : ""}`}
              onClick={() => {
                setInputMode("upload");
                setError("");
              }}
            >
              <CameraIcon className="mode-icon" />
              <span>Image OCR</span>
            </button>
            <button
              type="button"
              className={`mode-pill ${inputMode === "barcode" ? "active" : ""}`}
              onClick={() => {
                setInputMode("barcode");
                setError("");
              }}
            >
              <BarcodeIcon className="mode-icon" />
              <span>Barcode Lookup</span>
            </button>
          </div>

          {/* Mode 1: Manual Entry & Samples */}
          {inputMode === "samples" && (
            <div className="mode-pane">
              <SampleChips currentText={ingredientsText} onSelectSample={handleSelectSample} />

              <div className="manual-meta-row">
                <div className="verify-field">
                  <label htmlFor="m-name">Product Name (optional)</label>
                  <input
                    id="m-name"
                    type="text"
                    className="slot-text-input"
                    value={manualName}
                    onChange={(e) => setManualName(e.target.value)}
                    placeholder="e.g., Orange Drink Mix"
                  />
                </div>
                <div className="verify-field">
                  <label htmlFor="m-brand">Brand (optional)</label>
                  <input
                    id="m-brand"
                    type="text"
                    className="slot-text-input"
                    value={manualBrand}
                    onChange={(e) => setManualBrand(e.target.value)}
                    placeholder="e.g., Brand Name"
                  />
                </div>
              </div>

              <div className="verification-zone">
                <div className="verification-header">
                  <span className="field-label">A. Ingredients Declaration</span>
                  <span className="char-badge">{ingredientsText.length} chars</span>
                </div>
                <textarea
                  id="ingredients-editor"
                  rows={3}
                  className="editor-textarea"
                  value={ingredientsText}
                  onChange={(e) => setIngredientsText(e.target.value)}
                  placeholder="Paste ingredients declared on the packaging..."
                  spellCheck={false}
                  autoCorrect="off"
                  autoCapitalize="off"
                />
              </div>

              <div className="verification-zone">
                <div className="verification-header">
                  <span className="field-label">B. Nutrition Facts Text (optional)</span>
                  <span className="char-badge">e.g., Per 100g: Energy 554 kcal, Fat 35.5 g</span>
                </div>
                <textarea
                  id="nutrition-editor"
                  rows={3}
                  className="editor-textarea"
                  value={manualNutritionText}
                  onChange={(e) => setManualNutritionText(e.target.value)}
                  placeholder={"Per 100g\nEnergy: 554 kcal\nTotal Fat: 35.5 g\nSaturated Fat: 14 g\nSodium: 204 mg"}
                  spellCheck={false}
                  autoCorrect="off"
                  autoCapitalize="off"
                />
              </div>

              {error && <div className="toast-error">{error}</div>}

              <div className="action-row">
                <button
                  type="button"
                  className="btn btn-glow-primary"
                  onClick={handleReviewManualLabel}
                  disabled={parsingLoading || (!ingredientsText.trim() && !manualNutritionText.trim())}
                >
                  <ScanIcon className="btn-icon" />
                  <span>{parsingLoading ? "Structuring Label..." : "Review & Verify Label"}</span>
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => {
                    setIngredientsText("");
                    setManualNutritionText("");
                    setManualName("");
                    setManualBrand("");
                    setError("");
                  }}
                >
                  Clear
                </button>
              </div>
            </div>
          )}

          {/* Mode 2: Image OCR (Combined OR Separate Ingredients + Nutrition photos) */}
          {inputMode === "upload" && (
            <div className="mode-pane">
              <div className="ocr-layout-toggle" role="group" aria-label="Label Photo Mode">
                <button
                  type="button"
                  className={`ocr-toggle-btn ${ocrLayout === "combined" ? "active" : ""}`}
                  onClick={() => setOcrLayout("combined")}
                >
                  One Combined Photo
                </button>
                <button
                  type="button"
                  className={`ocr-toggle-btn ${ocrLayout === "split" ? "active" : ""}`}
                  onClick={() => setOcrLayout("split")}
                >
                  Separate Ingredients &amp; Nutrition Photos
                </button>
              </div>

              {ocrLayout === "combined" ? (
                <>
                  <div className="dropzone-box">
                    <label htmlFor="file-input-combined" className="dropzone-label">
                      <div className="dropzone-icon-circle">
                        <CameraIcon className="dropzone-icon" />
                      </div>
                      <div className="dropzone-text">
                        <span className="dropzone-main">Upload packaged food label photo</span>
                        <span className="dropzone-sub">
                          JPEG, PNG, WebP up to 5MB · Processed strictly in memory (packaged labels only, not cooked meals)
                        </span>
                      </div>
                    </label>
                    <input
                      id="file-input-combined"
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={(e) =>
                        handleSelectImage(e.target.files?.[0], setCombinedFile, setCombinedPreview)
                      }
                      className="sr-only"
                    />
                  </div>
                  {combinedPreview && (
                    <div className="preview-card">
                      <img src={combinedPreview} alt="Label preview" className="preview-img" />
                      <div className="preview-info">
                        <span className="preview-name">{combinedFile?.name}</span>
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <div className="split-dropzones-grid">
                  <div className="split-dropzone-col">
                    <label htmlFor="file-input-ing" className="dropzone-box compact-dropzone">
                      <div className="dropzone-text">
                        <span className="dropzone-main">A. Ingredients Photo</span>
                        <span className="dropzone-sub">
                          {ingredientsFile ? ingredientsFile.name : "JPEG/PNG/WebP ≤ 5MB"}
                        </span>
                      </div>
                      <input
                        id="file-input-ing"
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={(e) =>
                          handleSelectImage(
                            e.target.files?.[0],
                            setIngredientsFile,
                            setIngredientsPreview
                          )
                        }
                        className="sr-only"
                      />
                    </label>
                    {ingredientsPreview && (
                      <img
                        src={ingredientsPreview}
                        alt="Ingredients label preview"
                        className="split-preview-img"
                      />
                    )}
                  </div>

                  <div className="split-dropzone-col">
                    <label htmlFor="file-input-nut" className="dropzone-box compact-dropzone">
                      <div className="dropzone-text">
                        <span className="dropzone-main">B. Nutrition Facts Photo</span>
                        <span className="dropzone-sub">
                          {nutritionFile ? nutritionFile.name : "JPEG/PNG/WebP ≤ 5MB"}
                        </span>
                      </div>
                      <input
                        id="file-input-nut"
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={(e) =>
                          handleSelectImage(
                            e.target.files?.[0],
                            setNutritionFile,
                            setNutritionPreview
                          )
                        }
                        className="sr-only"
                      />
                    </label>
                    {nutritionPreview && (
                      <img
                        src={nutritionPreview}
                        alt="Nutrition facts preview"
                        className="split-preview-img"
                      />
                    )}
                  </div>
                </div>
              )}

              {error && <div className="toast-error">{error}</div>}

              <div className="action-row">
                <button
                  type="button"
                  className="btn btn-glow-primary"
                  onClick={handleRunOcr}
                  disabled={ocrLoading}
                >
                  <ScanIcon className="btn-icon" />
                  <span>
                    {ocrLoading ? "Extracting Label via Local OCR..." : "Extract Label via Local OCR"}
                  </span>
                </button>
              </div>
            </div>
          )}

          {/* Mode 3: Barcode Lookup */}
          {inputMode === "barcode" && (
            <div className="mode-pane">
              <div className="search-bar-row">
                <input
                  type="text"
                  placeholder="Enter 8 to 13 digit EAN/UPC barcode..."
                  value={barcodeInput}
                  onChange={(e) => setBarcodeInput(e.target.value)}
                  className="search-input"
                />
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => handleBarcodeLookup(barcodeInput)}
                  disabled={barcodeLoading}
                >
                  {barcodeLoading ? "Searching..." : "Lookup Barcode"}
                </button>
              </div>

              <div className="preset-barcodes-row">
                <span className="preset-tag-label">Popular Indian Foods:</span>
                <div className="preset-barcode-chips">
                  {DEMO_BARCODES.map((item) => (
                    <button
                      key={item.code}
                      type="button"
                      className="barcode-chip"
                      onClick={() => {
                        setBarcodeInput(item.code);
                        handleBarcodeLookup(item.code);
                      }}
                    >
                      {item.name}
                    </button>
                  ))}
                </div>
              </div>

              {error && <div className="toast-error">{error}</div>}
            </div>
          )}
        </div>
      )}

      {/* 2. Phase 2 Human-in-the-Loop Verification Screen */}
      {structuredProduct && (
        <>
          {barcodeProduct?.imageUrl && (
            <div className="surface-card product-match-card verified-match-strip">
              <img
                src={barcodeProduct.imageUrl}
                alt={barcodeProduct.productName}
                className="product-match-thumb"
              />
              <div className="product-match-details">
                <span className="match-title">{barcodeProduct.productName}</span>
                <span className="match-brand">
                  Brand: {barcodeProduct.brand}
                  {barcodeProduct.quantity ? ` · ${barcodeProduct.quantity}` : ""}
                  {barcodeProduct.nutriScore ? ` · Nutri-Score ${barcodeProduct.nutriScore}` : ""}
                </span>
              </div>
            </div>
          )}

          <LabelVerificationPanel
            product={structuredProduct}
            onChangeProduct={(next) => {
              setStructuredProduct(next);
              setAnalysisResult(null);
            }}
            onReparseIngredients={handleReparseIngredients}
            reparsing={reparsing}
            confirmed={isConfirmed}
            onChangeConfirmed={setIsConfirmed}
            onConfirmAndAnalyze={handleConfirmAndAnalyze}
            analyzing={analysisLoading}
            onBackToInput={handleResetToInput}
            error={error}
          />
        </>
      )}

      {/* 3. Analysis Results Surface */}
      {analysisResult && (
        <section className="results-surface" aria-label="Regulatory Compliance Report">
          {analysisResult.verification?.requiresReview && (
            <div className="ocr-unverified-result-note">
              Analysis is based on <strong>unverified OCR text</strong>
              {typeof analysisResult.verification.confidence === "number"
                ? ` (${analysisResult.verification.confidence}% confidence)`
                : ""}
              . Please verify ingredient names, INS/E-codes, and nutrition values above.
            </div>
          )}

          {/* Main Verdict Banner */}
          <ComplianceVerdict compliance={analysisResult.euCompliance} />

          {/* Plain-Language Bento Cards (Single Source of Truth) */}
          <ConsumerSummary analysis={analysisResult} />

          {/* Phase 3: Food Intelligence & Nutrition Analysis (6 dedicated views) */}
          <FoodIntelligencePanel
            product={structuredProduct}
            analysis={analysisResult}
          />

          {/* Progressive Disclosure: Full Legal Matrix */}
          <AdditivesTable additives={analysisResult.flaggedAdditives} />

          {onSendToCompare && structuredProduct && (
            <div className="send-to-compare-bar">
              <span className="send-to-compare-text">
                Export <strong>{structuredProduct.productName || "this product"}</strong> or compare it side by side with another label.
              </span>
              <div className="order-chips-row">
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={pdfLoading}
                  onClick={async () => {
                    setPdfLoading(true);
                    setError("");
                    try {
                      await downloadAuditReportPdf({
                        product: {
                          ...structuredProduct,
                          verification: {
                            ...structuredProduct.verification,
                            verified: isConfirmed,
                          },
                        },
                        analysis: analysisResult,
                      });
                    } catch (err) {
                      setError(err.response?.data?.error || "Failed to generate PDF report.");
                    } finally {
                      setPdfLoading(false);
                    }
                  }}
                >
                  {pdfLoading ? "Generating PDF..." : "Download PDF Report"}
                </button>
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={() =>
                    onSendToCompare({
                      ...structuredProduct,
                      verification: {
                        ...structuredProduct.verification,
                        verified: isConfirmed,
                      },
                    })
                  }
                >
                  Send to Compare →
                </button>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
