import { useState } from "react";
import { ChevronDown, ChevronUp } from "./Icons";
import LogIntakeControl from "./LogIntakeControl";

const ESSENTIAL_NUTRIENT_KEYS = [
  "energy",
  "totalFat",
  "saturatedFat",
  "totalSugars",
  "addedSugars",
  "protein",
  "sodium",
];

const SOURCE_LABELS = {
  ocr: "Photo OCR",
  open_food_facts: "Open Food Facts",
  manual: "Manual entry",
  sample: "Sample label",
};

function ExpandableRow({ title, meta, children, defaultOpen = false }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="sr-accordion">
      <button
        type="button"
        className="sr-accordion-trigger"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
      >
        <span className="sr-accordion-left">
          <span className="sr-accordion-title">{title}</span>
          {meta && <span className="sr-accordion-meta">{meta}</span>}
        </span>
        {open ? (
          <ChevronUp className="sr-chevron" />
        ) : (
          <ChevronDown className="sr-chevron" />
        )}
      </button>
      {open && <div className="sr-accordion-body">{children}</div>}
    </div>
  );
}

function buildHumanSummary({ analysis, findings, allergenCount, additiveCount }) {
  const eu = analysis?.euCompliance || {};
  const parts = [];

  if (eu.verdict === "NON_COMPLIANT") {
    parts.push(
      "A potential EU regulatory issue was identified based on the declared ingredients."
    );
  } else if (eu.verdict === "RESTRICTED_WARNING_REQUIRED") {
    parts.push(
      "One or more declared colour additives require a warning label under EU rules."
    );
  } else if (eu.verdict === "INSUFFICIENT_INFO") {
    parts.push("There is not enough ingredient information to complete a regulatory check.");
  } else {
    parts.push(
      "No major regulatory trigger was identified in the available label information."
    );
  }

  const highNutrients = [];
  const bands = analysis?.nutritionAnalysis?.bandsPer100g;
  if (bands?.saturatedFat === "HIGH") highNutrients.push("saturated fat");
  if (bands?.sodium === "HIGH" || bands?.salt === "HIGH") highNutrients.push("sodium");
  if (bands?.sugars === "HIGH") highNutrients.push("total sugars");
  if (bands?.fat === "HIGH") highNutrients.push("total fat");

  if (highNutrients.length > 0) {
    parts.push(
      `Some nutritional values are worth reviewing, particularly ${highNutrients.join(", ")}.`
    );
  } else if (analysis?.hiddenSugars?.sugarSplittingDetected) {
    parts.push("Multiple sugar sources appear in the ingredient list.");
  } else if (findings.length === 0 && allergenCount === 0 && additiveCount === 0) {
    parts.push("No significant additive, sugar-splitting, or allergen flags were matched.");
  }

  return parts.join(" ");
}

function buildImportantFindings(analysis) {
  const items = [];
  const eu = analysis?.euCompliance || {};
  const intel = analysis?.ingredientIntelligence || {};
  const bands = analysis?.nutritionAnalysis?.bandsPer100g || {};
  const values = analysis?.nutritionAnalysis?.values || {};
  const basis = analysis?.nutritionAnalysis?.basis || "100g";

  // 1. EU-banned additives (red)
  if (eu.verdict === "NON_COMPLIANT" && eu.offendingAdditives?.length > 0) {
    const names = eu.offendingAdditives.map((a) => `${a.name} (${a.code})`).join(", ");
    items.push({
      id: "eu-banned",
      severity: "danger",
      title: "Additive prohibited in EU regulations",
      summary: `Declared label lists ${names}, which is not permitted in food in the European Union.`,
      detail: eu.summary || eu.requiredAction,
    });
  }

  // 2. Annex V warning dyes (amber)
  if (eu.verdict === "RESTRICTED_WARNING_REQUIRED" && eu.offendingAdditives?.length > 0) {
    const names = eu.offendingAdditives.map((a) => `${a.name} (${a.code})`).join(", ");
    items.push({
      id: "eu-warning-dye",
      severity: "caution",
      title: "Colour additive requiring warning in EU",
      summary: `Contains ${names}, which carries a mandatory child-attention warning under EU rules unless printed on the pack.`,
      detail: eu.summary || eu.requiredAction,
    });
  }

  // 3. Category-restricted additives (e.g. TBHQ)
  if (eu.hasRestrictedAdditives && eu.restrictedAdditives?.length > 0) {
    const names = eu.restrictedAdditives.map((a) => `${a.name} (${a.code})`).join(", ");
    items.push({
      id: "eu-restricted",
      severity: "caution",
      title: "Category-restricted additive detected",
      summary: `Contains ${names}, which is limited to specific food categories and maximum dosage caps in the EU.`,
      detail: eu.cautionNote,
    });
  }

  // 4. Nutrition highlights (only when per-100g/100ml data exists)
  if (bands.saturatedFat === "HIGH") {
    items.push({
      id: "high-sat-fat",
      severity: "caution",
      title: "High saturated fat",
      summary: `Declares ${values.saturatedFat} g saturated fat per ${basis}, which falls in the high reference band.`,
      detail:
        "Compared against the UK FSA per-100g solid-food reference (> 5 g per 100 g is categorized as high). Exact dietary impact depends on total intake and portion size.",
    });
  }
  if (bands.sodium === "HIGH" || bands.salt === "HIGH") {
    const detailVal =
      bands.sodium === "HIGH" && values.sodium !== null
        ? `${Math.round(values.sodium * 1000)} mg sodium`
        : `${values.salt} g salt`;
    items.push({
      id: "high-sodium",
      severity: "caution",
      title: "High sodium",
      summary: `Declares ${detailVal} per ${basis}, which falls in the high reference band.`,
      detail:
        "Compared against the UK FSA per-100g solid-food reference (> 600 mg sodium or > 1.5 g salt per 100 g is categorized as high).",
    });
  }
  if (bands.sugars === "HIGH") {
    items.push({
      id: "high-sugars",
      severity: "caution",
      title: "High total sugars",
      summary: `Declares ${values.sugars} g total sugars per ${basis}, which falls in the high reference band.`,
      detail:
        "Total sugars include both naturally occurring sugars (e.g., from milk or fruit) and added sugars. Check Added Sugars when declared.",
    });
  }

  // 5. Multiple sugar sources (sugar splitting)
  const sugars = intel.sugarSources || analysis?.hiddenSugars;
  if (sugars?.sugarSplittingDetected) {
    const names = (sugars.detectedSugars || [])
      .map((s) => s.matchedAlias || s.canonicalName)
      .join(", ");
    items.push({
      id: "sugar-splitting",
      severity: "caution",
      title: "Multiple sugar sources declared",
      summary: `${sugars.detectedCount} distinct sugar sources were matched (${names}).`,
      detail:
        "Ingredient presence does not show total sugar quantity — refer to Total Sugars and Added Sugars in Nutrition Overview.",
    });
  }

  // 6. Veg-dot blindspots
  if (analysis?.vegBlindspots?.hasBlindspots) {
    const names = analysis.vegBlindspots.blindspots.map((b) => `${b.name} (${b.code})`).join(", ");
    items.push({
      id: "veg-blindspot",
      severity: "caution",
      title: "Vegetarian label transparency note",
      summary: `Contains ${names}, an animal- or insect-derived additive exempt from India's brown non-veg dot.`,
      detail: analysis.vegBlindspots.explanation,
    });
  }

  // 7. Declared / possible allergens
  const declaredAllergens = intel.allergens?.declared || [];
  const possibleAllergens = intel.allergens?.possibleIngredientMatches || [];
  if (declaredAllergens.length > 0) {
    items.push({
      id: "allergens-declared",
      severity: "caution",
      title: "Declared allergen notice",
      summary: `Label statement mentions: ${declaredAllergens.map((a) => a.name).join(", ")}.`,
      detail: intel.allergens?.safetyDisclaimer,
    });
  } else if (possibleAllergens.length > 0) {
    items.push({
      id: "allergens-possible",
      severity: "neutral",
      title: "Possible allergen-containing ingredient",
      summary: `Ingredient list matched terms linked to: ${possibleAllergens.map((a) => a.name).join(", ")}.`,
      detail: intel.allergens?.safetyDisclaimer,
    });
  }

  return items;
}

export default function ScanResultsView({
  product,
  analysis,
  imageUrl = null,
  verified = false,
  user = null,
  onOpenAuth,
  onOpenDailyLog,
  onEditLabel,
  onNewScan,
  onSendToCompare,
}) {
  const [nutMode, setNutMode] = useState("base"); // "base" | "serving"
  const [showAllNutrition, setShowAllNutrition] = useState(false);
  const [showRegDetails, setShowRegDetails] = useState(false);
  const [showNovaDetail, setShowNovaDetail] = useState(false);
  const [openFindingId, setOpenFindingId] = useState(null);

  if (!analysis || !product) return null;

  const eu = analysis.euCompliance || {};
  const nutrition = analysis.nutritionAnalysis || {};
  const intel = analysis.ingredientIntelligence || {};
  const verification = analysis.verification || product.verification || {};

  const breakdown = nutrition.breakdown || [];
  const perServing = nutrition.perServing || {};
  const canShowServing = Boolean(perServing.available);
  const effectiveMode = nutMode === "serving" && canShowServing ? "serving" : "base";

  const basisLabel =
    nutrition.basis === "100g"
      ? "Per 100 g"
      : nutrition.basis === "100ml"
      ? "Per 100 ml"
      : nutrition.basis === "serving"
      ? "Per serving"
      : "Declared basis";

  const essentialRows = ESSENTIAL_NUTRIENT_KEYS.map((key) =>
    breakdown.find((r) => r.key === key)
  ).filter(Boolean);

  const additives = intel.additives || analysis.flaggedAdditives || [];
  const sugars = intel.sugarSources || analysis.hiddenSugars || {};
  const allergens = intel.allergens || {};
  const allergenCount =
    (allergens.declared?.length || 0) + (allergens.possibleIngredientMatches?.length || 0);
  const ingredientCount = intel.parsedLabel?.ingredientCount || 0;
  const ingredientExplanations = intel.ingredientExplanations || [];
  const proc = intel.processingIndicator || analysis.novaGroup || {};
  const regulatoryFindings = eu.regulatoryFindings || [];

  const findings = buildImportantFindings(analysis);
  const summaryText = buildHumanSummary({
    analysis,
    findings,
    allergenCount,
    additiveCount: additives.length,
  });

  const statusTone =
    eu.verdict === "NON_COMPLIANT"
      ? "danger"
      : eu.verdict === "RESTRICTED_WARNING_REQUIRED" || eu.hasRestrictedAdditives
      ? "caution"
      : eu.verdict === "INSUFFICIENT_INFO"
      ? "neutral"
      : "clean";

  const hasRawOcr =
    product.originalOcrText &&
    (product.originalOcrText.full ||
      product.originalOcrText.ingredients ||
      product.originalOcrText.nutrition);

  const showBarcode = Boolean(product.barcode && /^\d+$/.test(String(product.barcode).trim()));

  return (
    <article className="sr-page" aria-label="Product Label Analysis">
      {/* A. Compact Product Header */}
      <header className="sr-header">
        <div className="sr-header-main">
          {imageUrl && (
            <img
              src={imageUrl}
              alt={product.productName || "Product"}
              className="sr-thumb"
            />
          )}
          <div className="sr-header-text">
            <h2 className="sr-product-name">
              {product.productName || "Food Product"}
            </h2>
            <p className="sr-product-sub">
              {product.brand ? product.brand : "Unbranded / not provided"}
              {showBarcode ? ` · ${product.barcode}` : ""}
            </p>
          </div>
        </div>

        <div className="sr-header-actions">
          <span className={`sr-verify-tag ${verified ? "verified" : "unverified"}`}>
            {verified
              ? "Verified"
              : verification.source === "ocr"
              ? "Unverified OCR"
              : "Unverified"}
          </span>
          <button type="button" className="sr-link-btn" onClick={onEditLabel}>
            Edit label
          </button>
          {onSendToCompare && (
            <button type="button" className="sr-link-btn" onClick={onSendToCompare}>
              Compare
            </button>
          )}
          <button type="button" className="sr-link-btn" onClick={onNewScan}>
            New scan
          </button>
        </div>
      </header>

      {/* B. Product Analysis Summary */}
      <section className="sr-section" aria-label="Analysis Summary">
        <div className="sr-summary-status-row">
          <span className={`sr-status-dot ${statusTone}`} aria-hidden="true" />
          <span className="sr-status-heading">
            {eu.statusLabel || "No listed regulatory trigger detected"}
          </span>
        </div>

        <p className="sr-summary-copy">{summaryText}</p>

        <div className="sr-quick-stats">
          <span>
            <strong>{findings.length}</strong> important finding{findings.length === 1 ? "" : "s"}
          </span>
          <span className="sr-stat-sep">·</span>
          <span>
            <strong>{allergenCount}</strong> allergen match{allergenCount === 1 ? "" : "es"}
          </span>
          <span className="sr-stat-sep">·</span>
          <span>
            <strong>{additives.length}</strong> additive{additives.length === 1 ? "" : "s"}
          </span>
        </div>
      </section>

      {/* B2. Optional Daily Intake Logging */}
      <LogIntakeControl
        product={product}
        analysis={analysis}
        nutritionAnalysis={nutrition}
        ingredientIntelligence={intel}
        user={user}
        onOpenAuth={onOpenAuth}
        onOpenDailyLog={onOpenDailyLog}
      />

      {/* C. Nutrition Overview */}
      <section className="sr-section" aria-label="Nutrition Overview">
        <div className="sr-section-top">
          <div>
            <h3 className="sr-section-title">Nutrition overview</h3>
            <p className="sr-section-note">
              Values as declared on the product label. Missing values are never treated as zero.
            </p>
          </div>

          {nutrition.available && (
            <div className="sr-segmented" role="group" aria-label="Nutrition basis">
              <button
                type="button"
                className={`sr-seg-btn ${effectiveMode === "base" ? "active" : ""}`}
                onClick={() => setNutMode("base")}
              >
                {basisLabel}
              </button>
              <button
                type="button"
                className={`sr-seg-btn ${effectiveMode === "serving" ? "active" : ""}`}
                onClick={() => setNutMode("serving")}
                disabled={!canShowServing}
                title={canShowServing ? "" : perServing.limitation || "Serving size unavailable"}
              >
                Per serving
              </button>
            </div>
          )}
        </div>

        {!nutrition.available ? (
          <p className="sr-muted-line">
            No nutrition facts were declared for this product. Add them under &ldquo;Edit label&rdquo; to view a nutrition breakdown.
          </p>
        ) : (
          <>
            <div className="sr-nutrient-list">
              {essentialRows.map((row) => {
                const val = effectiveMode === "serving" ? row.perServing : row.value;
                const unit = effectiveMode === "serving" ? row.perServingUnit : row.unit;
                const hasVal = val !== null && val !== undefined;
                const bandTone =
                  row.band === "HIGH"
                    ? "high"
                    : row.band === "MODERATE"
                    ? "mod"
                    : row.band === "LOW"
                    ? "low"
                    : "";

                return (
                  <div key={row.key} className="sr-nutrient-row">
                    <div className="sr-nut-left">
                      <span className="sr-nut-name">{row.label}</span>
                      {row.drvPercent !== null && (
                        <span className="sr-nut-rda">
                          {row.drvPercent}% daily ref
                        </span>
                      )}
                    </div>

                    <div className="sr-nut-right">
                      {bandTone && hasVal && (
                        <span className="sr-mini-track" aria-hidden="true">
                          <span
                            className={`sr-mini-fill ${bandTone}`}
                            style={{
                              width:
                                row.band === "HIGH"
                                  ? "90%"
                                  : row.band === "MODERATE"
                                  ? "55%"
                                  : "25%",
                            }}
                          />
                        </span>
                      )}
                      {hasVal ? (
                        <span className="sr-nut-value">
                          {val} {unit}
                        </span>
                      ) : (
                        <span className="sr-nut-missing">Not declared</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              className="sr-text-toggle"
              onClick={() => setShowAllNutrition((v) => !v)}
              aria-expanded={showAllNutrition}
            >
              <span>{showAllNutrition ? "Hide full nutrition table" : "View all nutritional values"}</span>
              {showAllNutrition ? (
                <ChevronUp className="sr-chevron-sm" />
              ) : (
                <ChevronDown className="sr-chevron-sm" />
              )}
            </button>

            {showAllNutrition && (
              <div className="sr-disclosure-panel">
                <div className="nutrition-facts-table-wrap">
                  <table className="sr-clean-table">
                    <thead>
                      <tr>
                        <th>Nutrient</th>
                        <th>{basisLabel}</th>
                        <th>Per serving</th>
                        <th>% Daily ref</th>
                      </tr>
                    </thead>
                    <tbody>
                      {breakdown.map((row) => (
                        <tr key={row.key}>
                          <td>{row.label}</td>
                          <td>
                            {row.value !== null && row.value !== undefined
                              ? `${row.value} ${row.unit}`
                              : "Not declared"}
                          </td>
                          <td>
                            {row.perServing !== null && row.perServing !== undefined
                              ? `${row.perServing} ${row.perServingUnit}`
                              : "—"}
                          </td>
                          <td>{row.drvPercent !== null ? `${row.drvPercent}%` : "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="sr-footnote">
                  Reference standard: {nutrition.referenceStandard?.standard || "India FSSAI 2020"}.
                  {perServing.formula && canShowServing ? ` Calculation: ${perServing.formula}.` : ""}
                  {!canShowServing && perServing.limitation ? ` ${perServing.limitation}` : ""}
                </p>
              </div>
            )}
          </>
        )}
      </section>

      {/* D. Important Findings — "What you should know" */}
      <section className="sr-section" aria-label="What you should know">
        <h3 className="sr-section-title">What you should know</h3>

        {findings.length === 0 ? (
          <p className="sr-muted-line">
            No major nutrition, allergen, or additive cautions were identified in the available label data.
          </p>
        ) : (
          <div className="sr-findings-list">
            {findings.map((f) => {
              const isOpen = openFindingId === f.id;
              return (
                <div key={f.id} className="sr-finding-item">
                  <div className="sr-finding-row">
                    <span className={`sr-status-dot ${f.severity}`} aria-hidden="true" />
                    <div className="sr-finding-content">
                      <span className="sr-finding-title">{f.title}</span>
                      <p className="sr-finding-summary">{f.summary}</p>
                      {f.detail && (
                        <>
                          <button
                            type="button"
                            className="sr-learn-more-btn"
                            onClick={() => setOpenFindingId(isOpen ? null : f.id)}
                            aria-expanded={isOpen}
                          >
                            {isOpen ? "Show less" : "Learn more"}
                          </button>
                          {isOpen && <p className="sr-finding-detail">{f.detail}</p>}
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* E. Ingredient Analysis */}
      <section className="sr-section" aria-label="Ingredient analysis">
        <h3 className="sr-section-title">Ingredient analysis</h3>
        <p className="sr-summary-line-compact">
          {ingredientCount} ingredient{ingredientCount === 1 ? "" : "s"} declared ·{" "}
          {sugars.detectedCount || 0} sugar source{sugars.detectedCount === 1 ? "" : "s"} ·{" "}
          {additives.length} additive{additives.length === 1 ? "" : "s"} ·{" "}
          {allergenCount} allergen match{allergenCount === 1 ? "" : "es"}
        </p>

        <div className="sr-accordions-group">
          <ExpandableRow
            title="Full ingredient list"
            meta={`${ingredientCount} item${ingredientCount === 1 ? "" : "s"}`}
          >
            {intel.parsedLabel?.ingredients?.length > 0 ? (
              <>
                <ol className="sr-ordered-ing">
                  {intel.parsedLabel.ingredients.map((item) => (
                    <li key={`${item.order}-${item.raw}`}>{item.raw}</li>
                  ))}
                </ol>
                <p className="sr-footnote">
                  Order reflects declared packaging sequence only. Actual quantities are not inferred.
                </p>
              </>
            ) : (
              <p className="sr-muted-line">No ingredient items parsed.</p>
            )}
          </ExpandableRow>

          <ExpandableRow
            title="Ingredient explanations"
            meta={`${ingredientExplanations.length} explained`}
          >
            {ingredientExplanations.length > 0 ? (
              <div className="sr-detail-list">
                {ingredientExplanations.map((ing) => (
                  <div key={ing.id} className="sr-detail-item">
                    <div className="sr-detail-head">
                      <strong>{ing.name}</strong>
                      <span className="sr-detail-cat">{ing.category}</span>
                    </div>
                    <p className="sr-detail-copy">{ing.commonPurpose}</p>
                    <p className="sr-footnote">{ing.labelInfo}</p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="sr-muted-line">No common encyclopedia entries matched.</p>
            )}
          </ExpandableRow>

          <ExpandableRow
            title="Sugar sources"
            meta={`${sugars.detectedCount || 0} detected`}
          >
            {sugars.detectedSugars?.length > 0 ? (
              <>
                <div className="sr-detail-list">
                  {sugars.detectedSugars.map((s, i) => (
                    <div key={`${s.canonicalName}-${i}`} className="sr-detail-item">
                      <div className="sr-detail-head">
                        <strong>{s.canonicalName}</strong>
                        <span className="sr-detail-cat">{s.matchedAlias}</span>
                      </div>
                      <p className="sr-detail-copy">{s.whyCategorized}</p>
                    </div>
                  ))}
                </div>
                <p className="sr-footnote">
                  Presence of a sugar source does not indicate total sugar quantity.
                </p>
              </>
            ) : (
              <p className="sr-muted-line">No caloric sugar aliases matched in the declaration.</p>
            )}
          </ExpandableRow>

          <ExpandableRow
            title="Additives"
            meta={`${additives.length} identified`}
          >
            {additives.length > 0 ? (
              <div className="sr-detail-list">
                {additives.map((a) => (
                  <div key={a.id} className="sr-detail-item">
                    <div className="sr-detail-head">
                      <strong>
                        {a.name} <span className="sr-code-muted">{a.code}</span>
                      </strong>
                      <span className="sr-detail-cat">{a.commonPurpose}</span>
                    </div>
                    <p className="sr-detail-copy">{a.explanation}</p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="sr-muted-line">No additives matched the curated ruleset.</p>
            )}
          </ExpandableRow>

          <ExpandableRow
            title="Allergens"
            meta={`${allergenCount} match${allergenCount === 1 ? "" : "es"}`}
          >
            <div className="sr-detail-list">
              {allergens.declared?.length > 0 && (
                <div className="sr-detail-item">
                  <strong>Explicitly declared:</strong>{" "}
                  {allergens.declared.map((a) => a.name).join(", ")}
                </div>
              )}
              {allergens.possibleIngredientMatches?.length > 0 && (
                <div className="sr-detail-item">
                  <strong>Possible ingredient matches:</strong>{" "}
                  {allergens.possibleIngredientMatches.map((a) => `${a.name} (${a.matchedTerm})`).join(", ")}
                </div>
              )}
              {allergenCount === 0 && (
                <p className="sr-muted-line">No allergen statements or ingredient aliases matched.</p>
              )}
            </div>
            <p className="sr-footnote">
              {allergens.safetyDisclaimer ||
                "Absence of a detected allergen does not guarantee this product is allergen-free."}
            </p>
          </ExpandableRow>
        </div>
      </section>

      {/* F. Regulatory Information */}
      <section className="sr-section" aria-label="Regulatory information">
        <div className="sr-section-top">
          <div>
            <h3 className="sr-section-title">Regulatory information</h3>
            <p className="sr-section-note">
              {eu.statusLabel || "No listed regulatory trigger detected"} ·{" "}
              {regulatoryFindings.length} jurisdiction finding{regulatoryFindings.length === 1 ? "" : "s"} ·{" "}
              India (FSSAI), EU &amp; US (FDA)
            </p>
          </div>
        </div>

        <p className="sr-muted-line">
          No listed trigger does not confirm complete legal compliance, because additive concentrations and exact food categories are not shown on ingredient labels.
        </p>

        <button
          type="button"
          className="sr-text-toggle"
          onClick={() => setShowRegDetails((v) => !v)}
          aria-expanded={showRegDetails}
        >
          <span>{showRegDetails ? "Hide regulatory details" : "View regulatory details"}</span>
          {showRegDetails ? (
            <ChevronUp className="sr-chevron-sm" />
          ) : (
            <ChevronDown className="sr-chevron-sm" />
          )}
        </button>

        {showRegDetails && (
          <div className="sr-disclosure-panel">
            {regulatoryFindings.length === 0 ? (
              <p className="sr-muted-line">
                No regulatory entries were triggered by the declared ingredient text.
              </p>
            ) : (
              <div className="nutrition-facts-table-wrap">
                <table className="sr-clean-table">
                  <thead>
                    <tr>
                      <th>Jurisdiction</th>
                      <th>Detected</th>
                      <th>Status &amp; Rule</th>
                      <th>Source / Notes</th>
                    </tr>
                  </thead>
                  <tbody>
                    {regulatoryFindings.map((f, idx) => (
                      <tr key={`${f.ruleId}-${f.jurisdiction}-${idx}`}>
                        <td><strong>{f.jurisdiction}</strong></td>
                        <td>
                          {f.ruleName}
                          <div className="sr-code-muted">{f.ruleCode}</div>
                        </td>
                        <td>
                          <div>{f.statusLabel}</div>
                          <div className="sr-footnote">{f.whyGenerated}</div>
                        </td>
                        <td>
                          <div>{f.regulationReference || "Requires verification"}</div>
                          {f.officialUrl && (
                            <a
                              href={f.officialUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="sr-ext-link"
                            >
                              Official portal
                            </a>
                          )}
                          {f.requiresManualVerification && (
                            <div className="sr-footnote">Manual gazette check pending</div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </section>

      {/* G. Processing Indicators (quiet secondary section) */}
      <section className="sr-section sr-section-quiet" aria-label="Processing indicator">
        <div className="sr-proc-compact">
          <div>
            <span className="sr-proc-label">
              Processing indicator ·{" "}
              <strong>
                NOVA {proc.group || "?"}
                {proc.isProvisional ? " (Provisional)" : ""}
              </strong>
            </span>
            <p className="sr-section-note">
              Automated indication from declared ingredients only — not a definitive classification.
            </p>
          </div>

          <button
            type="button"
            className="sr-text-toggle"
            onClick={() => setShowNovaDetail((v) => !v)}
            aria-expanded={showNovaDetail}
          >
            <span>{showNovaDetail ? "Hide" : "Details"}</span>
          </button>
        </div>

        {showNovaDetail && (
          <div className="sr-disclosure-panel">
            <p className="sr-detail-copy">{proc.summary}</p>
            {proc.novaTriggers?.length > 0 && (
              <p className="sr-footnote">
                Evidence markers: {proc.novaTriggers.join(", ")}.
              </p>
            )}
            {proc.reliabilityNotes?.map((note, i) => (
              <p key={i} className="sr-footnote">
                - {note}
              </p>
            ))}
          </div>
        )}
      </section>

      {/* H. Additional Technical Information */}
      <section className="sr-section sr-section-last" aria-label="Additional technical information">
        <ExpandableRow title="Additional technical information" meta={SOURCE_LABELS[product.source] || product.source}>
          <dl className="sr-tech-dl">
            <div>
              <dt>Data source</dt>
              <dd>{SOURCE_LABELS[product.source] || product.source || "Not specified"}</dd>
            </div>
            <div>
              <dt>Serving size</dt>
              <dd>{product.servingSize || nutrition.servingSize || "Not provided"}</dd>
            </div>
            <div>
              <dt>Country of origin</dt>
              <dd>{product.countryOfOrigin || "Not provided"}</dd>
            </div>
            <div>
              <dt>Verification status</dt>
              <dd>
                {verified
                  ? "Reviewed and confirmed by user"
                  : verification.status === "unverified_ocr"
                  ? "Unverified OCR text"
                  : "Not user-confirmed"}
                {typeof verification.confidence === "number"
                  ? ` (${verification.confidence}% OCR confidence)`
                  : ""}
              </dd>
            </div>
          </dl>

          {hasRawOcr && (
            <div className="sr-raw-ocr-box">
              <span className="sr-accordion-meta">Original OCR text</span>
              <pre className="raw-ocr-pre">
                {product.originalOcrText.full ||
                  [product.originalOcrText.ingredients, product.originalOcrText.nutrition]
                    .filter(Boolean)
                    .join("\n\n")}
              </pre>
            </div>
          )}
        </ExpandableRow>
      </section>
    </article>
  );
}