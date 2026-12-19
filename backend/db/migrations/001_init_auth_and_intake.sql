-- 001_init_auth_and_intake.sql
-- NutriVision user accounts and daily packaged-food intake logs

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Users table
CREATE TABLE IF NOT EXISTS users (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email         TEXT NOT NULL CHECK (char_length(trim(email)) BETWEEN 3 AND 254),
  password_hash TEXT NOT NULL,
  display_name  TEXT NOT NULL CHECK (char_length(trim(display_name)) BETWEEN 1 AND 80),
  timezone      TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_lower
  ON users (LOWER(email));

-- 2. Daily packaged-food intake logs
CREATE TABLE IF NOT EXISTS intake_logs (
  id                       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id                  UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  consumed_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  -- Product identity snapshot (aligned with backend/models/productModel.js)
  product_name             TEXT NOT NULL CHECK (char_length(trim(product_name)) BETWEEN 1 AND 200),
  brand                    TEXT,
  barcode                  TEXT,
  country_of_origin        TEXT,
  source                   TEXT NOT NULL CHECK (source IN ('ocr', 'open_food_facts', 'manual', 'sample')),
  verified_by_user         BOOLEAN NOT NULL DEFAULT TRUE,

  -- Portion & unit basis (enforces g vs. ml compatibility)
  basis_unit               TEXT CHECK (basis_unit IN ('g', 'ml')),
  serving_size_value       NUMERIC(10, 2) CHECK (serving_size_value > 0),
  serving_size_unit        TEXT CHECK (serving_size_unit IN ('g', 'ml')),
  intake_mode              TEXT NOT NULL CHECK (intake_mode IN ('servings', 'amount_g', 'amount_ml')),
  quantity_consumed        NUMERIC(10, 2) NOT NULL CHECK (quantity_consumed > 0),

  -- Consumed nutrition values (strictly nullable: NULL = "Not declared", 0 = explicit zero)
  -- Never derive added_sugars_g from total_sugars_g.
  energy_kcal              NUMERIC(10, 2) CHECK (energy_kcal >= 0),
  total_fat_g              NUMERIC(10, 2) CHECK (total_fat_g >= 0),
  saturated_fat_g          NUMERIC(10, 2) CHECK (saturated_fat_g >= 0),
  trans_fat_g              NUMERIC(10, 2) CHECK (trans_fat_g >= 0),
  carbohydrates_g          NUMERIC(10, 2) CHECK (carbohydrates_g >= 0),
  total_sugars_g           NUMERIC(10, 2) CHECK (total_sugars_g >= 0),
  added_sugars_g           NUMERIC(10, 2) CHECK (added_sugars_g >= 0),
  protein_g                NUMERIC(10, 2) CHECK (protein_g >= 0),
  sodium_mg                NUMERIC(10, 2) CHECK (sodium_mg >= 0),

  -- High-level intelligence indicators for fast filtering/summaries
  nova_group               SMALLINT CHECK (nova_group BETWEEN 1 AND 4),
  nova_provisional         BOOLEAN NOT NULL DEFAULT TRUE,
  regulatory_status_label  TEXT,
  additive_count           INTEGER NOT NULL DEFAULT 0 CHECK (additive_count >= 0),
  hidden_sugar_count       INTEGER NOT NULL DEFAULT 0 CHECK (hidden_sugar_count >= 0),

  -- Full point-in-time verified analysis (ingredients, additives, sugars, allergens, disclaimers)
  analysis_snapshot        JSONB NOT NULL DEFAULT '{}'::jsonb,

  created_at               TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at               TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  -- Guard 1: Servings mode requires a valid serving size whose unit matches the nutrition basis unit
  CONSTRAINT chk_intake_servings_unit_match CHECK (
    intake_mode <> 'servings'
    OR (
      serving_size_value IS NOT NULL
      AND serving_size_unit IS NOT NULL
      AND (basis_unit IS NULL OR serving_size_unit = basis_unit)
    )
  ),

  -- Guard 2: Direct g/ml logging cannot cross-calculate across incompatible basis units
  CONSTRAINT chk_intake_amount_unit_match CHECK (
    (intake_mode <> 'amount_g'  OR basis_unit IS NULL OR basis_unit = 'g')
    AND
    (intake_mode <> 'amount_ml' OR basis_unit IS NULL OR basis_unit = 'ml')
  )
);

-- Fast lookups for daily dashboard, weekly trends, and user history
CREATE INDEX IF NOT EXISTS idx_intake_logs_user_consumed_at
  ON intake_logs (user_id, consumed_at DESC);

CREATE INDEX IF NOT EXISTS idx_intake_logs_user_barcode
  ON intake_logs (user_id, barcode)
  WHERE barcode IS NOT NULL;

-- Automatic updated_at maintenance
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_users_updated_at ON users;
CREATE TRIGGER trg_users_updated_at
  BEFORE UPDATE ON users
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_intake_logs_updated_at ON intake_logs;
CREATE TRIGGER trg_intake_logs_updated_at
  BEFORE UPDATE ON intake_logs
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();