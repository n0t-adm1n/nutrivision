import axios from "axios";

export const API_BASE = import.meta.env.VITE_API_URL || "http://localhost:5000/api";

const apiClient = axios.create({
  baseURL: API_BASE,
  withCredentials: true,
});

export const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export function validateImageFile(file) {
  if (!file) {
    return "Please select an image file first.";
  }
  if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
    return "Please upload a valid JPEG, PNG, or WebP image.";
  }
  if (file.size > MAX_IMAGE_BYTES) {
    return "Image file exceeds the 5MB maximum limit.";
  }
  return null;
}

export async function extractOcrFromImage(file) {
  const formData = new FormData();
  formData.append("image", file);
  const response = await apiClient.post("/ocr", formData, {
    headers: { "Content-Type": "multipart/form-data" },
  });
  return response.data;
}

/**
 * Phase 2: Structured dual-section OCR (combined photo OR separate Ingredients & Nutrition photos).
 */
export async function extractStructuredLabelOcr({
  combinedFile = null,
  ingredientsFile = null,
  nutritionFile = null,
  productName = "",
  brand = "",
  barcode = "",
} = {}) {
  const formData = new FormData();
  if (combinedFile) formData.append("image", combinedFile);
  if (ingredientsFile) formData.append("ingredientsImage", ingredientsFile);
  if (nutritionFile) formData.append("nutritionImage", nutritionFile);
  if (productName) formData.append("productName", productName);
  if (brand) formData.append("brand", brand);
  if (barcode) formData.append("barcode", barcode);

  const response = await apiClient.post("/ocr/label", formData, {
    headers: { "Content-Type": "multipart/form-data" },
  });
  return response.data;
}

/**
 * Phase 2: Structured parsing of raw/pasted ingredient and nutrition text.
 */
export async function parseStructuredLabel(payload) {
  const response = await apiClient.post("/parse-label", payload);
  return response.data;
}

export async function analyzeIngredientsText(payload) {
  const body =
    typeof payload === "string" ? { ingredientsText: payload } : payload;
  const response = await apiClient.post("/analyze-text", body);
  return response.data;
}

export async function lookupBarcodeProduct(code) {
  const response = await apiClient.get(`/barcode/${encodeURIComponent(code)}`);
  return response.data;
}

export async function fetchDualQualityComparisons() {
  const response = await apiClient.get("/comparisons");
  return response.data;
}

export async function compareCustomProducts(itemA, itemB) {
  const response = await apiClient.post("/compare-custom", {
    itemA,
    itemB,
  });
  return response.data;
}

export async function compareNutritionProfiles(nutritionA, nutritionB) {
  const response = await apiClient.post("/intelligence/compare-nutrition", {
    nutritionA,
    nutritionB,
  });
  return response.data;
}

/**
 * Phase 4: Multi-Product Comparison (2 to 4 products across all 4 dimensions).
 */
export async function compareMultipleProductsApi(products) {
  const response = await apiClient.post("/compare-products", {
    products,
  });
  return response.data;
}

/**
 * Phase 5: Requests a downloadable PDF audit report built strictly from real product/analysis data.
 */
export async function downloadAuditReportPdf({ product, analysis }) {
  const response = await apiClient.post(
    "/reports/pdf",
    { product, analysis },
    { responseType: "blob" }
  );
  const safeName =
    String(product?.productName || "product")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "product";
  const url = URL.createObjectURL(response.data);
  const link = document.createElement("a");
  link.href = url;
  link.download = `nutrivision-${safeName}-report.pdf`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

// --------------------------------------------------
// Auth (Optional — guest scanning stays unrestricted)
// --------------------------------------------------

export async function fetchCurrentUser() {
  const response = await apiClient.get("/auth/me");
  return response.data; // { authenticated, user }
}

export async function registerUser({ email, password, displayName, timezone }) {
  const response = await apiClient.post("/auth/register", {
    email,
    password,
    displayName,
    timezone,
  });
  return response.data; // { user }
}

export async function loginUser({ email, password }) {
  const response = await apiClient.post("/auth/login", {
    email,
    password,
  });
  return response.data; // { user }
}

export async function logoutUser() {
  const response = await apiClient.post("/auth/logout");
  return response.data; // { ok: true }
}

// --------------------------------------------------
// Daily Packaged-Food Intake Logs
// --------------------------------------------------

export async function createIntakeLog(payload) {
  const response = await apiClient.post("/logs", payload);
  return response.data; // { log }
}

export async function fetchDailyIntake({ date, timezone } = {}) {
  const params = {};
  if (date) params.date = date;
  if (timezone) params.timezone = timezone;
  const response = await apiClient.get("/logs/daily", { params });
  return response.data; // { date, timezone, dailyRefStandard, totalItems, totals, items, note }
}

export async function deleteIntakeLog(logId) {
  const response = await apiClient.delete(`/logs/${encodeURIComponent(logId)}`);
  return response.data; // { ok: true, id }
}