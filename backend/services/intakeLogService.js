const { query } = require("../db/pool");

// Exclusive daily reference standard:
// India FSSAI (Labelling and Display) Regulations, 2020 (2,000 kcal Adult RDA).
// Fields without an official FSSAI 2020 %RDA limit stay null rather than inventing numbers.
const FSSAI_2020_STANDARD =
  "India FSSAI (Labelling and Display) Regulations, 2020 (2,000 kcal Adult RDA)";

const FSSAI_2020_DAILY_REF = {
  energy: { label: "Energy", unit: "kcal", rda: 2000, column: "energy_kcal" },
  totalFat: { label: "Total Fat", unit: "g", rda: 67, column: "total_fat_g" },
  saturatedFat: { label: "Saturated Fat", unit: "g", rda: 22, column: "saturated_fat_g" },
  transFat: { label: "Trans Fat", unit: "g", rda: 2, column: "trans_fat_g" },
  carbohydrates: { label: "Carbohydrates", unit: "g", rda: null, column: "carbohydrates_g" },
  totalSugars: { label: "Total Sugars", unit: "g", rda: null, column: "total_sugars_g" },
  addedSugars: { label: "Added Sugars", unit: "g", rda: 50, column: "added_sugars_g" },
  protein: { label: "Protein", unit: "g", rda: null, column: "protein_g" },
  sodium: { label: "Sodium", unit: "mg", rda: 2000, column: "sodium_mg" },
};

const VALID_SOURCES = new Set(["ocr", "open_food_facts", "manual", "sample"]);
const VALID_INTAKE_MODES = new Set(["servings", "amount_g", "amount_ml"]);
const VALID_UNITS = new Set(["g", "ml"]);
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function createHttpError(status, message, code = "VALIDATION_ERROR") {
  const err = new Error(message);
  err.status = status;
  err.code = code;
  return err;
}

function round2(value) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function normalizeUnit(unit) {
  if (!unit || typeof unit !== "string") return null;
  const cleaned = unit.trim().toLowerCase();
  if (cleaned === "g" || cleaned === "gm" || cleaned === "gms" || cleaned === "grams") {
    return "g";
  }
  if (cleaned === "ml" || cleaned === "millilitres" || cleaned === "milliliters") {
    return "ml";
  }
  return null;
}

function parseServingSizeInput(servingSize) {
  if (!servingSize) return { value: null, unit: null };

  if (typeof servingSize === "object") {
    const num = Number(servingSize.value);
    const unit = normalizeUnit(servingSize.unit);
    if (Number.isFinite(num) && num > 0 && unit) {
      return { value: round2(num), unit };
    }
    return { value: null, unit: null };
  }

  if (typeof servingSize === "string") {
    const match = servingSize.match(/(\d+(?:[.,]\d+)?)\s*(g|gm|gms|grams|ml|millilitres|milliliters)\b/i);
    if (!match) return { value: null, unit: null };
    const num = Number(match[1].replace(",", "."));
    const unit = normalizeUnit(match[2]);
    if (Number.isFinite(num) && num > 0 && unit) {
      return { value: round2(num), unit };
    }
  }

  return { value: null, unit: null };
}

// Preserves explicit 0 as 0 and missing/unreadable values as null.
function extractNumericNutrient(raw) {
  if (raw === null || raw === undefined || raw === "") return null;
  const candidate = typeof raw === "object" ? raw.value : raw;
  if (candidate === null || candidate === undefined || candidate === "") return null;
  const num = Number(candidate);
  if (!Number.isFinite(num) || num < 0) return null;
  return num;
}

function resolveBasisUnit(basisUnit, per100) {
  const explicit = normalizeUnit(basisUnit);
  if (explicit) return explicit;
  if (per100 && typeof per100 === "object") {
    return normalizeUnit(per100.basisUnit || per100.unit);
  }
  return null;
}

function scaleNutrientsForIntake({
  per100 = {},
  basisUnit = null,
  servingSize = null,
  intakeMode,
  quantityConsumed,
}) {
  if (!VALID_INTAKE_MODES.has(intakeMode)) {
    throw createHttpError(
      400,
      "intakeMode must be one of 'servings', 'amount_g', or 'amount_ml'."
    );
  }

  const qty = Number(quantityConsumed);
  if (!Number.isFinite(qty) || qty <= 0) {
    throw createHttpError(400, "quantityConsumed must be a positive number.");
  }

  const normalizedBasisUnit = resolveBasisUnit(basisUnit, per100);
  const parsedServing = parseServingSizeInput(servingSize);

  let factor;
  if (intakeMode === "servings") {
    if (!parsedServing.value || !parsedServing.unit) {
      throw createHttpError(
        400,
        "Logging by servings requires a valid serving size with a 'g' or 'ml' unit."
      );
    }
    if (normalizedBasisUnit && parsedServing.unit !== normalizedBasisUnit) {
      throw createHttpError(
        400,
        `Cannot calculate per-serving values across incompatible units (nutrition is per 100 ${normalizedBasisUnit}, serving size is in ${parsedServing.unit}).`,
        "UNIT_MISMATCH"
      );
    }
    factor = (parsedServing.value * qty) / 100;
  } else if (intakeMode === "amount_g") {
    if (normalizedBasisUnit && normalizedBasisUnit !== "g") {
      throw createHttpError(
        400,
        `Cannot log grams against a nutrition label declared per 100 ${normalizedBasisUnit}.`,
        "UNIT_MISMATCH"
      );
    }
    factor = qty / 100;
  } else {
    if (normalizedBasisUnit && normalizedBasisUnit !== "ml") {
      throw createHttpError(
        400,
        `Cannot log millilitres against a nutrition label declared per 100 ${normalizedBasisUnit}.`,
        "UNIT_MISMATCH"
      );
    }
    factor = qty / 100;
  }

  const scaled = {};
  for (const key of Object.keys(FSSAI_2020_DAILY_REF)) {
    const baseVal = extractNumericNutrient(per100 ? per100[key] : null);
    scaled[key] = baseVal === null ? null : round2(baseVal * factor);
  }

  return {
    basisUnit: normalizedBasisUnit,
    servingSizeValue: parsedServing.value,
    servingSizeUnit: parsedServing.unit,
    quantityConsumed: round2(qty),
    nutrients: scaled,
  };
}

function formatLogRow(row) {
  return {
    id: row.id,
    consumedAt: row.consumed_at,
    productName: row.product_name,
    brand: row.brand,
    barcode: row.barcode,
    countryOfOrigin: row.country_of_origin,
    source: row.source,
    verifiedByUser: row.verified_by_user,
    basisUnit: row.basis_unit,
    servingSizeValue: row.serving_size_value !== null ? Number(row.serving_size_value) : null,
    servingSizeUnit: row.serving_size_unit,
    intakeMode: row.intake_mode,
    quantityConsumed: Number(row.quantity_consumed),
    nutrients: {
      energy: row.energy_kcal !== null ? Number(row.energy_kcal) : null,
      totalFat: row.total_fat_g !== null ? Number(row.total_fat_g) : null,
      saturatedFat: row.saturated_fat_g !== null ? Number(row.saturated_fat_g) : null,
      transFat: row.trans_fat_g !== null ? Number(row.trans_fat_g) : null,
      carbohydrates: row.carbohydrates_g !== null ? Number(row.carbohydrates_g) : null,
      totalSugars: row.total_sugars_g !== null ? Number(row.total_sugars_g) : null,
      addedSugars: row.added_sugars_g !== null ? Number(row.added_sugars_g) : null,
      protein: row.protein_g !== null ? Number(row.protein_g) : null,
      sodium: row.sodium_mg !== null ? Number(row.sodium_mg) : null,
    },
    novaGroup: row.nova_group,
    novaProvisional: row.nova_provisional,
    regulatoryStatusLabel: row.regulatory_status_label,
    additiveCount: row.additive_count,
    hiddenSugarCount: row.hidden_sugar_count,
    analysisSnapshot: row.analysis_snapshot,
    createdAt: row.created_at,
  };
}

async function createIntakeLog(userId, payload = {}) {
  const productName = String(payload.productName || "").trim();
  if (productName.length < 1 || productName.length > 200) {
    throw createHttpError(400, "productName is required and must be 200 characters or fewer.");
  }

  const source = VALID_SOURCES.has(payload.source) ? payload.source : "manual";
  const consumedAt = payload.consumedAt ? new Date(payload.consumedAt) : new Date();
  if (Number.isNaN(consumedAt.getTime())) {
    throw createHttpError(400, "consumedAt must be a valid ISO timestamp.");
  }

  const per100 = payload.nutritionPer100 || payload.nutrition?.per100 || {};
  const scaled = scaleNutrientsForIntake({
    per100,
    basisUnit: payload.basisUnit || payload.nutrition?.basisUnit || null,
    servingSize: payload.servingSize || payload.nutrition?.servingSize || null,
    intakeMode: payload.intakeMode,
    quantityConsumed: payload.quantityConsumed,
  });

  const novaNum =
    payload.novaGroup !== null && payload.novaGroup !== undefined
      ? Number(payload.novaGroup)
      : null;
  const novaGroup =
    Number.isInteger(novaNum) && novaNum >= 1 && novaNum <= 4 ? novaNum : null;

  const additiveCount = Math.max(0, Number.parseInt(payload.additiveCount ?? 0, 10) || 0);
  const hiddenSugarCount = Math.max(0, Number.parseInt(payload.hiddenSugarCount ?? 0, 10) || 0);
  const snapshot =
    payload.analysisSnapshot && typeof payload.analysisSnapshot === "object"
      ? payload.analysisSnapshot
      : {};

  const result = await query(
    `INSERT INTO intake_logs (
       user_id, consumed_at, product_name, brand, barcode, country_of_origin,
       source, verified_by_user, basis_unit, serving_size_value, serving_size_unit,
       intake_mode, quantity_consumed,
       energy_kcal, total_fat_g, saturated_fat_g, trans_fat_g,
       carbohydrates_g, total_sugars_g, added_sugars_g, protein_g, sodium_mg,
       nova_group, nova_provisional, regulatory_status_label,
       additive_count, hidden_sugar_count, analysis_snapshot
     )
     VALUES (
       $1, $2, $3, $4, $5, $6,
       $7, $8, $9, $10, $11,
       $12, $13,
       $14, $15, $16, $17,
       $18, $19, $20, $21, $22,
       $23, $24, $25,
       $26, $27, $28::jsonb
     )
     RETURNING *`,
    [
      userId,
      consumedAt.toISOString(),
      productName,
      payload.brand ? String(payload.brand).trim() : null,
      payload.barcode ? String(payload.barcode).trim() : null,
      payload.countryOfOrigin ? String(payload.countryOfOrigin).trim() : null,
      source,
      payload.verifiedByUser !== false,
      scaled.basisUnit,
      scaled.servingSizeValue,
      scaled.servingSizeUnit,
      payload.intakeMode,
      scaled.quantityConsumed,
      scaled.nutrients.energy,
      scaled.nutrients.totalFat,
      scaled.nutrients.saturatedFat,
      scaled.nutrients.transFat,
      scaled.nutrients.carbohydrates,
      scaled.nutrients.totalSugars,
      scaled.nutrients.addedSugars,
      scaled.nutrients.protein,
      scaled.nutrients.sodium,
      novaGroup,
      payload.novaProvisional !== false,
      payload.regulatoryStatusLabel ? String(payload.regulatoryStatusLabel).trim() : null,
      additiveCount,
      hiddenSugarCount,
      JSON.stringify(snapshot),
    ]
  );

  return formatLogRow(result.rows[0]);
}

function resolveTimezone(timezone) {
  const candidate = typeof timezone === "string" && timezone.trim() ? timezone.trim() : "Asia/Kolkata";
  try {
    Intl.DateTimeFormat(undefined, { timeZone: candidate });
    return candidate;
  } catch {
    throw createHttpError(400, "Invalid IANA timezone value.");
  }
}

function resolveDateString(dateStr, timezone) {
  if (!dateStr) {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
  }
  if (!DATE_REGEX.test(dateStr)) {
    throw createHttpError(400, "date must use YYYY-MM-DD format.");
  }
  return dateStr;
}

async function getDailyIntakeSummary(userId, { date, timezone } = {}) {
  const tz = resolveTimezone(timezone);
  const day = resolveDateString(date, tz);

  const [aggResult, logsResult] = await Promise.all([
    query(
      `SELECT
         COUNT(*)::int                     AS total_items,
         SUM(energy_kcal)                  AS energy_kcal_total,
         COUNT(energy_kcal)::int           AS energy_kcal_declared_count,
         SUM(total_fat_g)                  AS total_fat_g_total,
         COUNT(total_fat_g)::int           AS total_fat_g_declared_count,
         SUM(saturated_fat_g)              AS saturated_fat_g_total,
         COUNT(saturated_fat_g)::int       AS saturated_fat_g_declared_count,
         SUM(trans_fat_g)                  AS trans_fat_g_total,
         COUNT(trans_fat_g)::int           AS trans_fat_g_declared_count,
         SUM(carbohydrates_g)              AS carbohydrates_g_total,
         COUNT(carbohydrates_g)::int       AS carbohydrates_g_declared_count,
         SUM(total_sugars_g)               AS total_sugars_g_total,
         COUNT(total_sugars_g)::int        AS total_sugars_g_declared_count,
         SUM(added_sugars_g)               AS added_sugars_g_total,
         COUNT(added_sugars_g)::int        AS added_sugars_g_declared_count,
         SUM(protein_g)                    AS protein_g_total,
         COUNT(protein_g)::int             AS protein_g_declared_count,
         SUM(sodium_mg)                    AS sodium_mg_total,
         COUNT(sodium_mg)::int             AS sodium_mg_declared_count
       FROM intake_logs
       WHERE user_id = $1
         AND consumed_at >= ($2::date::timestamp AT TIME ZONE $3)
         AND consumed_at <  (($2::date + INTERVAL '1 day')::timestamp AT TIME ZONE $3)`,
      [userId, day, tz]
    ),
    query(
      `SELECT *
       FROM intake_logs
       WHERE user_id = $1
         AND consumed_at >= ($2::date::timestamp AT TIME ZONE $3)
         AND consumed_at <  (($2::date + INTERVAL '1 day')::timestamp AT TIME ZONE $3)
       ORDER BY consumed_at DESC`,
      [userId, day, tz]
    ),
  ]);

  const agg = aggResult.rows[0] || { total_items: 0 };
  const totalItems = agg.total_items || 0;
  const totals = {};

  for (const [key, meta] of Object.entries(FSSAI_2020_DAILY_REF)) {
    const rawSum = agg[`${meta.column}_total`];
    const declaredCount = agg[`${meta.column}_declared_count`] || 0;
    const total = declaredCount > 0 && rawSum !== null ? round2(Number(rawSum)) : null;
    const percentDailyRef =
      total !== null && meta.rda !== null ? round2((total / meta.rda) * 100) : null;

    totals[key] = {
      label: meta.label,
      unit: meta.unit,
      total,
      declaredCount,
      totalItems,
      isPartial: totalItems > 0 && declaredCount < totalItems,
      dailyRefLimit: meta.rda,
      percentDailyRef,
    };
  }

  return {
    date: day,
    timezone: tz,
    dailyRefStandard: FSSAI_2020_STANDARD,
    totalItems,
    totals,
    items: logsResult.rows.map(formatLogRow),
    note: "Totals reflect declared label values only. Missing nutrient declarations are excluded rather than treated as 0.",
  };
}

async function deleteIntakeLog(userId, logId) {
  if (!UUID_REGEX.test(String(logId || ""))) {
    throw createHttpError(400, "Invalid intake log ID.");
  }

  const result = await query(
    `DELETE FROM intake_logs
     WHERE id = $1 AND user_id = $2
     RETURNING id`,
    [logId, userId]
  );

  return result.rows.length > 0;
}

module.exports = {
  FSSAI_2020_STANDARD,
  FSSAI_2020_DAILY_REF,
  parseServingSizeInput,
  scaleNutrientsForIntake,
  createIntakeLog,
  getDailyIntakeSummary,
  deleteIntakeLog,
};