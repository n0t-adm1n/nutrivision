const NUTRITION_ROWS = [
  { key: "energy", label: "Energy", bandKey: null },
  { key: "totalFat", label: "Total Fat", bandKey: "fat" },
  { key: "saturatedFat", label: "Saturated Fat", bandKey: "saturatedFat" },
  { key: "transFat", label: "Trans Fat", bandKey: null },
  { key: "carbohydrates", label: "Carbohydrates", bandKey: null },
  { key: "totalSugars", label: "Total Sugars", bandKey: "sugars" },
  { key: "addedSugars", label: "Added Sugars", bandKey: null },
  { key: "protein", label: "Protein", bandKey: null },
  { key: "sodium", label: "Sodium", bandKey: "sodium" },
];

function getBandPillClass(band) {
  if (band === "HIGH") return "nut-band-pill high";
  if (band === "MODERATE") return "nut-band-pill mod";
  if (band === "LOW") return "nut-band-pill low";
  return "";
}

export default function NutritionFactsCard({ product, nutritionAnalysis }) {
  const nutrition = product?.nutrition;
  const fields = nutrition?.fields || {};
  const hasAnyValue = NUTRITION_ROWS.some(
    (r) => fields[r.key] && fields[r.key].value !== null && fields[r.key].value !== undefined && fields[r.key].value !== ""
  );

  const basisLabel =
    nutrition?.basis === "100g"
      ? "Per 100g"
      : nutrition?.basis === "100ml"
      ? "Per 100ml"
      : nutrition?.basis === "serving"
      ? `Per serving${nutrition?.servingSize ? ` (${nutrition.servingSize})` : ""}`
      : "Basis not specified";

  return (
    <div className="surface-card nutrition-facts-card">
      <div className="nutrition-card-header">
        <div>
          <span className="nutrition-kicker">DECLARED NUTRITION FACTS</span>
          <h3 className="nutrition-card-title">
            {product?.productName || "Product"} · {basisLabel}
          </h3>
        </div>
        <div className="nutrition-header-meta">
          {nutrition?.servingSize && (
            <span className="meta-pill-subtle">Serving: {nutrition.servingSize}</span>
          )}
          {nutrition?.nutriScore && (
            <span className={`grade-pill grade-${nutrition.nutriScore.toLowerCase()}`}>
              Nutri-Score {nutrition.nutriScore}
            </span>
          )}
        </div>
      </div>

      {!hasAnyValue ? (
        <p className="nutrition-empty-note">
          No nutrition facts were declared or verified for this item. NutriVision never estimates
          nutrients from food photos and never fills missing fields with zero.
        </p>
      ) : (
        <div className="nutrition-facts-table-wrap">
          <table className="nutrition-facts-table">
            <thead>
              <tr>
                <th>Nutrient</th>
                <th>Declared Value</th>
                <th>Status</th>
                <th>Reference Band</th>
              </tr>
            </thead>
            <tbody>
              {NUTRITION_ROWS.map((row) => {
                const field = fields[row.key];
                const hasVal =
                  field &&
                  field.value !== null &&
                  field.value !== undefined &&
                  field.value !== "";
                const band = row.bandKey ? nutritionAnalysis?.bandsPer100g?.[row.bandKey] : null;
                const status = !hasVal
                  ? field?.status === "uncertain"
                    ? "uncertain"
                    : "missing"
                  : field?.status || "extracted";

                return (
                  <tr key={row.key}>
                    <td className="nut-label-cell">{row.label}</td>
                    <td className="nut-value-cell">
                      {hasVal ? (
                        <strong>
                          {field.value} {field.unit || ""}
                        </strong>
                      ) : (
                        <span className="nut-not-declared">Not declared</span>
                      )}
                      {row.key === "energy" && fields.energyKj?.value !== null && fields.energyKj?.value !== undefined && field?.unit === "kcal" && (
                        <span className="nut-secondary-unit"> ({fields.energyKj.value} kJ)</span>
                      )}
                    </td>
                    <td>
                      <span className={`extract-status-pill status-${status}`}>
                        {status === "extracted"
                          ? "Declared"
                          : status === "uncertain"
                          ? "Uncertain"
                          : "Missing"}
                      </span>
                    </td>
                    <td>
                      {band ? (
                        <span className={getBandPillClass(band)}>{band}</span>
                      ) : (
                        <span className="subtle-dash">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <p className="nutrition-footnote">
        Missing values are kept blank (<strong>Not declared</strong>), never assumed to be zero.
        Added sugars are never guessed from total sugars.
        {nutritionAnalysis?.bandsPer100g
          ? " Reference bands reflect UK FSA per-100g solid-food thresholds."
          : ""}
      </p>
    </div>
  );
}
