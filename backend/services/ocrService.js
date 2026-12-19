const path = require("path");
const Tesseract = require("tesseract.js");

const trainedDataDir = path.join(__dirname, "..");

function classifyConfidenceLevel(text, confidence) {
  if (!text || !text.trim()) return "UNREADABLE";
  if (confidence >= 80) return "HIGH";
  if (confidence >= 50) return "MEDIUM";
  return "LOW";
}

function buildOcrWarnings(text, confidenceLevel) {
  const warnings = [];
  if (confidenceLevel === "UNREADABLE") {
    warnings.push("No legible text was detected. Try a sharper, well-lit close-up or paste ingredients manually.");
  } else if (confidenceLevel === "LOW") {
    warnings.push("Low OCR confidence — carefully verify all numbers, INS/E-codes, and chemical names before running analysis.");
  } else if (confidenceLevel === "MEDIUM") {
    warnings.push("Moderate OCR confidence — please review the extracted declaration for typos before analyzing.");
  } else {
    warnings.push("OCR output is unverified — confirm key additive codes (INS/E-numbers) before treating results as final.");
  }
  return warnings;
}

/**
 * Extracts text from an image buffer using tesseract.js locally.
 * Always flags output as unverified (`requiresReview: true`) so callers enforce human review.
 * @param {Buffer} imageBuffer - In-memory image file buffer
 * @returns {Promise<{ text: string, confidence: number, confidenceLevel: string, requiresReview: boolean, verificationStatus: string, warnings: string[] }>}
 */
async function extractTextFromImage(imageBuffer) {
  if (!imageBuffer || !Buffer.isBuffer(imageBuffer)) {
    throw new Error("Invalid or empty image buffer provided for OCR.");
  }

  try {
    const result = await Tesseract.recognize(imageBuffer, "eng", {
      langPath: trainedDataDir,
      logger: () => {}, // suppress verbose logs
    });

    const rawText = result?.data?.text || "";
    const rawConfidence = result?.data?.confidence || 0;
    const confidence = Math.round(rawConfidence);

    const cleanedText = rawText
      .replace(/\r\n/g, "\n")
      .trim();

    const confidenceLevel = classifyConfidenceLevel(cleanedText, confidence);
    const warnings = buildOcrWarnings(cleanedText, confidenceLevel);

    return {
      text: cleanedText,
      confidence,
      confidenceLevel,
      requiresReview: true,
      verificationStatus: "unverified_ocr",
      warnings,
    };
  } catch (error) {
    console.error("OCR Extraction failed:", error);
    throw new Error(`OCR processing failed: ${error.message || "Unknown error"}`);
  }
}

module.exports = {
  extractTextFromImage,
  classifyConfidenceLevel,
};
