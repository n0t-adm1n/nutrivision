import { useState } from "react";

const TABS = [
  { id: "nutrition", label: "Nutrition" },
  { id: "ingredients", label: "Ingredients" },
  { id: "additives", label: "Additives" },
  { id: "allergens", label: "Allergens" },
  { id: "sugars", label: "Sugar Sources" },
  { id: "processing", label: "Processing" },
];

const MACRO_KEYS = [
  { key: "carbohydrates", label: "Carbohydrates", color: "bar-carbs" },
  { key: "totalFat", label: "Total Fat", color: "bar-fat" },
  { key: "saturatedFat", label: "Saturated Fat", color: "bar-satfat" },
  { key: "totalSugars", label: "Total Sugars", color: "bar-sugar" },
  { key: "protein", label: "Protein", color: "bar-protein" },
];

export default function FoodIntelligencePanel({ product, analysis }) {
  const [activeTab, setActiveTab] = useState("nutrition");
  const [viewMode, setViewMode] = useState("base"); // "base" | "serving"

  const nutritionAnalysis = analysis?.nutritionAnalysis || null;
  const intel = analysis?.ingredientIntelligence || null;

  if (!analysis || !intel) return null;

  const breakdown = nutritionAnalysis?.breakdown || [];
  const perServing = nutritionAnalysis?.perServing || null;
  const canShowServing = Boolean(perServing?.available);
  const effectiveView = viewMode === "serving" && canShowServing ? "serving" : "base";
  const refStandard = nutritionAnalysis?.referenceStandard || null;

  const basisLabel =
    nutritionAnalysis?.basis === "100g"
      ? "Per 100g"
      : nutritionAnalysis?.basis === "100ml"
      ? "Per 100ml"
      : nutritionAnalysis?.basis === "serving"
      ? "Per Serving"
      : "Declared Basis";

  const macroRows = MACRO_KEYS.map((m) => {
    const row = breakdown.find((r) => r.key === m.key);
    const val = effectiveView === "serving" ? row?.perServing : row?.value;
    const unit = effectiveView === "serving" ? row?.perServingUnit : row?.unit;
    return { ...m, value: typeof val === "number" ? val : null, unit: unit || "g" };
  }).filter((r) => r.value !== null);

  const maxMacro = macroRows.reduce((max, r) => (r.value > max ? r.value : max), 1);

  const {
    parsedLabel,
    ingredientExplanations = [],
    additives = [],
    sugarSources = {},
    allergens = {},
    processingIndicator = {},
  } = intel;

  const badgeCount = {
    nutrition: breakdown.filter((b) => b.value !== null).length,
    ingredients: parsedLabel?.ingredientCount || 0,
    additives: additives.length,
    allergens: allergens.totalDetected || 0,
    sugars: sugarSources.detectedCount || 0,
    processing: processingIndicator.group ? `N${processingIndicator.group}` : null,
  };

  return (
    <section className="surface-card fi-panel" aria-label="Food Intelligence Breakdown">
      <div className="fi-header">
        <div>
          <span className="fi-kicker">FOOD INTELLIGENCE &amp; NUTRITION ANALYSIS</span>
          <h3 className="fi-title">
            {product?.productName || "Label"} — Detailed Breakdown
          </h3>
        </div>
        <span className="fi-scope-pill">Declared Label Data Only</span>
      </div>

      {/* 6 Dedicated Sub-Views */}
      <div className="fi-tablist" role="tablist" aria-label="Food Intelligence Views">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            className={`fi-tab-btn ${activeTab === tab.id ? "active" : ""}`}
            onClick={() => setActiveTab(tab.id)}
          >
            <span>{tab.label}</span>
            {badgeCount[tab.id] !== null && badgeCount[tab.id] !== undefined && (
              <span className="fi-tab-count">{badgeCount[tab.id]}</span>
            )}
          </button>
        ))}
      </div>

      {/* TAB 1: Nutrition Breakdown */}
      {activeTab === "nutrition" && (
        <div className="fi-pane">
          {!nutritionAnalysis?.available ? (
            <div className="fi-empty-box">
              <p className="fi-empty-title">No declared nutrition facts available</p>
              <p className="fi-empty-copy">{nutritionAnalysis?.sourceNote}</p>
            </div>
          ) : (
            <>
              <div className="fi-nut-toolbar">
                <div className="ocr-layout-toggle" role="group" aria-label="Nutrition View Basis">
                  <button
                    type="button"
                    className={`ocr-toggle-btn ${effectiveView === "base" ? "active" : ""}`}
                    onClick={() => setViewMode("base")}
                  >
                    {basisLabel}
                  </button>
                  <button
                    type="button"
                    className={`ocr-toggle-btn ${effectiveView === "serving" ? "active" : ""}`}
                    onClick={() => setViewMode("serving")}
                    disabled={!canShowServing}
                    title={canShowServing ? "View per-serving values" : perServing?.limitation || ""}
                  >
                    Per Serving{perServing?.servingSize ? ` (${perServing.servingSize})` : ""}
                  </button>
                </div>

                {nutritionAnalysis?.nutriScore && (
                  <span className={`grade-pill grade-${nutritionAnalysis.nutriScore.toLowerCase()}`}>
                    Nutri-Score {nutritionAnalysis.nutriScore}
                  </span>
                )}
              </div>

              {!canShowServing && perServing?.limitation && (
                <p className="fi-note-line">Per-serving note: {perServing.limitation}</p>
              )}

              {canShowServing && perServing?.formula && effectiveView === "serving" && (
                <p className="fi-note-line">Formula used: <code>{perServing.formula}</code></p>
              )}

              {/* Visual Macronutrient Bar Chart */}
              {macroRows.length > 0 && (
                <div className="fi-chart-card">
                  <div className="fi-chart-header">
                    <span className="parsed-block-label">
                      Macronutrient Profile ({effectiveView === "serving" ? "Per Serving" : basisLabel})
                    </span>
                  </div>
                  <div className="fi-macro-bars">
                    {macroRows.map((row) => (
                      <div key={row.key} className="fi-bar-row">
                        <span className="fi-bar-label">{row.label}</span>
                        <div className="fi-bar-track">
                          <div
                            className={`fi-bar-fill ${row.color}`}
                            style={{ width: `${Math.max(2, (row.value / maxMacro) * 100)}%` }}
                          />
                        </div>
                        <span className="fi-bar-val">
                          {row.value} {row.unit}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Structured 9-Field Table with % FSSAI RDA */}
              <div className="nutrition-facts-table-wrap">
                <table className="nutrition-facts-table">
                  <thead>
                    <tr>
                      <th>Nutrient</th>
                      <th>{effectiveView === "serving" ? "Per Serving" : basisLabel}</th>
                      <th>% Daily Ref</th>
                      <th>Band / Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {breakdown.map((row) => {
                      const val = effectiveView === "serving" ? row.perServing : row.value;
                      const unit = effectiveView === "serving" ? row.perServingUnit : row.unit;
                      const hasVal = val !== null && val !== undefined;

                      return (
                        <tr key={row.key}>
                          <td className="nut-label-cell">{row.label}</td>
                          <td className="nut-value-cell">
                            {hasVal ? (
                              <strong>
                                {val} {unit}
                              </strong>
                            ) : (
                              <span className="nut-not-declared">Not declared</span>
                            )}
                          </td>
                          <td>
                            {row.drvPercent !== null ? (
                              <div className="fi-rda-cell">
                                <span className="fi-rda-num">{row.drvPercent}%</span>
                                <div className="fi-rda-track">
                                  <div
                                    className={`fi-rda-fill ${row.drvPercent > 30 ? "high" : row.drvPercent > 15 ? "mod" : "low"}`}
                                    style={{ width: `${Math.min(100, row.drvPercent)}%` }}
                                  />
                                </div>
                              </div>
                            ) : (
                              <span className="subtle-dash">—</span>
                            )}
                          </td>
                          <td>
                            {row.band ? (
                              <span className={`nut-band-pill ${row.band === "HIGH" ? "high" : row.band === "MODERATE" ? "mod" : "low"}`}>
                                {row.band}
                              </span>
                            ) : !hasVal ? (
                              <span className="extract-status-pill status-missing">Missing</span>
                            ) : (
                              <span className="extract-status-pill status-extracted">Declared</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {refStandard && (
                <div className="fi-standard-box">
                  <strong>Reference Standard ({refStandard.jurisdiction}):</strong>{" "}
                  {refStandard.standard}. {refStandard.basisNote} Missing values are never treated as zero, and added sugars are never guessed from total sugars.
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* TAB 2: Ingredients */}
      {activeTab === "ingredients" && (
        <div className="fi-pane">
          {parsedLabel?.ingredients?.length > 0 && (
            <div className="parsed-order-block">
              <span className="parsed-block-label">
                Declared Packaging Order ({parsedLabel.ingredientCount} items)
              </span>
              <div className="order-chips-row">
                {parsedLabel.ingredients.map((item) => (
                  <span key={`${item.order}-${item.raw}`} className="order-chip">
                    <strong>#{item.order}</strong> {item.raw}
                  </span>
                ))}
              </div>
              <p className="order-disclaimer">{parsedLabel.orderDisclaimer}</p>
            </div>
          )}

          {ingredientExplanations.length > 0 ? (
            <div className="fi-cards-grid">
              {ingredientExplanations.map((ing) => (
                <article key={ing.id} className="fi-info-card">
                  <div className="fi-info-head">
                    <span className="fi-info-name">{ing.name}</span>
                    <span className="fi-cat-pill">{ing.category}</span>
                  </div>
                  <p className="fi-info-text">
                    <strong>Purpose:</strong> {ing.commonPurpose}
                  </p>
                  <p className="fi-info-meta">{ing.labelInfo}</p>
                  {ing.regulatoryRef && (
                    <div className="fi-reg-ref-line">
                      Ref: <strong>{ing.regulatoryRef.code}</strong> · FSSAI: {ing.regulatoryRef.fssaiStatus} · EU: {ing.regulatoryRef.euStatus}
                    </div>
                  )}
                </article>
              ))}
            </div>
          ) : (
            <div className="fi-empty-box">
              <p className="fi-empty-copy">
                No common ingredient encyclopedia matches found beyond the raw declared list above.
              </p>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: Additives */}
      {activeTab === "additives" && (
        <div className="fi-pane">
          {additives.length === 0 ? (
            <div className="fi-empty-box">
              <p className="fi-empty-title">No flagged additives detected</p>
              <p className="fi-empty-copy">
                No additives matched the curated regulatory ruleset in the declared text.
              </p>
            </div>
          ) : (
            <div className="fi-cards-grid">
              {additives.map((add) => (
                <article key={add.id} className="fi-info-card">
                  <div className="fi-info-head">
                    <span className="fi-info-name">
                      {add.name} <span className="fi-code-inline">{add.code}</span>
                    </span>
                    <span className={`fi-risk-tag risk-${String(add.riskLevel || "").toLowerCase()}`}>
                      {add.riskLevel}
                    </span>
                  </div>
                  <p className="fi-info-text">
                    <strong>Purpose:</strong> {add.commonPurpose}
                  </p>
                  <p className="fi-info-meta">{add.explanation}</p>
                  <div className="fi-reg-ref-line">
                    FSSAI: <strong>{add.regulatoryLinks.fssai.status}</strong> · EU:{" "}
                    <strong>{add.regulatoryLinks.eu.status}</strong> · FDA:{" "}
                    <strong>{add.regulatoryLinks.fda.status}</strong>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: Allergens */}
      {activeTab === "allergens" && (
        <div className="fi-pane">
          <div className="fi-allergen-columns">
            <div className="fi-allergen-box">
              <span className="parsed-block-label">Explicitly Declared Allergens</span>
              {allergens.declared?.length > 0 ? (
                <div className="fi-allergen-list">
                  {allergens.declared.map((a) => (
                    <div key={a.id} className="fi-allergen-item declared">
                      <strong>{a.name}</strong>
                      <span className="fi-allergen-match">Declared: &ldquo;{a.matchedTerm}&rdquo;</span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="fi-info-meta">No explicit &ldquo;Contains / May contain&rdquo; matches detected in text.</p>
              )}
            </div>

            <div className="fi-allergen-box">
              <span className="parsed-block-label">Possible Ingredient-Based Matches</span>
              {allergens.possibleIngredientMatches?.length > 0 ? (
                <div className="fi-allergen-list">
                  {allergens.possibleIngredientMatches.map((a) => (
                    <div key={a.id} className="fi-allergen-item possible">
                      <strong>{a.name}</strong>
                      <span className="fi-allergen-match">{a.note}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="fi-info-meta">No indirect ingredient-level allergen terms detected.</p>
              )}
            </div>
          </div>

          <div className="fi-safety-disclaimer">{allergens.safetyDisclaimer}</div>
        </div>
      )}

      {/* TAB 5: Sugar Sources */}
      {activeTab === "sugars" && (
        <div className="fi-pane">
          {sugarSources.sugarSplittingDetected && (
            <div className="verify-warnings-box">
              <p className="verify-warning-line">
                <strong>Sugar splitting pattern detected:</strong> {sugarSources.detectedCount} distinct sugar sources/sweeteners appear in the declared text.
              </p>
            </div>
          )}

          {sugarSources.detectedSugars?.length > 0 ? (
            <div className="fi-cards-grid">
              {sugarSources.detectedSugars.map((s, idx) => (
                <article key={`${s.canonicalName}-${idx}`} className="fi-info-card">
                  <div className="fi-info-head">
                    <span className="fi-info-name">{s.canonicalName}</span>
                    <span className="fi-cat-pill">{s.type}</span>
                  </div>
                  <p className="fi-info-text">
                    <strong>Matched term:</strong> <code>{s.matchedAlias}</code>
                  </p>
                  <p className="fi-info-text">
                    <strong>Why categorized:</strong> {s.whyCategorized}
                  </p>
                </article>
              ))}
            </div>
          ) : (
            <div className="fi-empty-box">
              <p className="fi-empty-title">No caloric sugar sources detected</p>
              <p className="fi-empty-copy">
                No listed refined sugars, syrups, or hidden sugar aliases were matched in the ingredient declaration.
              </p>
            </div>
          )}

          <p className="nutrition-footnote">{sugarSources.quantityDisclaimer}</p>
        </div>
      )}

      {/* TAB 6: Processing Indicators */}
      {activeTab === "processing" && (
        <div className="fi-pane">
          <div className="fi-proc-card">
            <div className="fi-proc-head">
              <div>
                <span className="parsed-block-label">Automated Processing Indication</span>
                <h4 className="fi-proc-title">{processingIndicator.title}</h4>
              </div>
              <div className="fi-proc-badges">
                <span
                  className={`extract-status-pill ${
                    processingIndicator.evidenceStrength === "STRONG"
                      ? "status-extracted"
                      : processingIndicator.evidenceStrength === "MODERATE"
                      ? "status-missing"
                      : "status-uncertain"
                  }`}
                >
                  {processingIndicator.evidenceStrength} EVIDENCE
                </span>
                <span className="fi-cat-pill">
                  {processingIndicator.isProvisional ? "Provisional" : "Automated Indication"}
                </span>
              </div>
            </div>

            <p className="fi-info-text">{processingIndicator.summary}</p>

            {processingIndicator.novaTriggers?.length > 0 && (
              <div className="parsed-order-block">
                <span className="parsed-block-label">
                  Supporting Markers ({processingIndicator.evidenceCount})
                </span>
                <div className="order-chips-row">
                  {processingIndicator.novaTriggers.map((t, idx) => (
                    <span key={`${t}-${idx}`} className="trigger-pill">
                      {t}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {processingIndicator.reliabilityNotes?.length > 0 && (
              <div className="verify-warnings-box">
                {processingIndicator.reliabilityNotes.map((note, idx) => (
                  <p key={idx} className="verify-warning-line">• {note}</p>
                ))}
              </div>
            )}

            <p className="nutrition-footnote">{processingIndicator.disclaimer}</p>
          </div>
        </div>
      )}

      <p className="fi-global-disclaimer">{intel.disclaimer}</p>
    </section>
  );
}
