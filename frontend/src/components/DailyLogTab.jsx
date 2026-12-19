import { useEffect, useState } from "react";
import { deleteIntakeLog, fetchDailyIntake } from "../services/api";

const PRIMARY_NUTRIENT_KEYS = [
  "energy",
  "addedSugars",
  "sodium",
  "totalFat",
  "saturatedFat",
  "transFat",
];

const EXTRA_NUTRIENT_KEYS = ["carbohydrates", "totalSugars", "protein"];

const ALL_NUTRIENT_META = [
  { key: "energy", label: "Energy", unit: "kcal" },
  { key: "totalFat", label: "Total Fat", unit: "g" },
  { key: "saturatedFat", label: "Saturated Fat", unit: "g" },
  { key: "transFat", label: "Trans Fat", unit: "g" },
  { key: "carbohydrates", label: "Carbohydrates", unit: "g" },
  { key: "totalSugars", label: "Total Sugars", unit: "g" },
  { key: "addedSugars", label: "Added Sugars", unit: "g" },
  { key: "protein", label: "Protein", unit: "g" },
  { key: "sodium", label: "Sodium", unit: "mg" },
];

const SOURCE_LABELS = {
  open_food_facts: "Barcode",
  ocr: "Image OCR",
  manual: "Manual",
  sample: "Sample",
};

function getTodayDateString(timezone) {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone || "Asia/Kolkata",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function shiftDateString(dateStr, deltaDays) {
  const [year, month, day] = dateStr.split("-").map(Number);
  const utcDate = new Date(Date.UTC(year, month - 1, day + deltaDays));
  const y = utcDate.getUTCFullYear();
  const m = String(utcDate.getUTCMonth() + 1).padStart(2, "0");
  const d = String(utcDate.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function formatNumber(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) {
    return "Not declared";
  }
  const num = Number(value);
  return Number.isInteger(num) ? String(num) : String(Number(num.toFixed(2)));
}

function formatNutrientValue(value, unit) {
  if (value === null || value === undefined) {
    return "Not declared";
  }
  return `${formatNumber(value)} ${unit}`;
}

function formatLoggedTime(isoString, timezone) {
  if (!isoString) return "";
  try {
    return new Intl.DateTimeFormat("en-IN", {
      timeZone: timezone || "Asia/Kolkata",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    }).format(new Date(isoString));
  } catch {
    return "";
  }
}

function formatPortion(item) {
  const qty = formatNumber(item.quantityConsumed);
  if (item.intakeMode === "servings") {
    const unitWord = Number(item.quantityConsumed) === 1 ? "serving" : "servings";
    if (item.servingSizeValue && item.servingSizeUnit) {
      const totalAmount = formatNumber(
        Number(item.quantityConsumed) * Number(item.servingSizeValue)
      );
      return `${qty} ${unitWord} (${totalAmount} ${item.servingSizeUnit})`;
    }
    return `${qty} ${unitWord}`;
  }
  if (item.intakeMode === "amount_g") {
    return `${qty} g`;
  }
  if (item.intakeMode === "amount_ml") {
    return `${qty} ml`;
  }
  return qty;
}

function getRdaToneClass(percent) {
  if (percent === null || percent === undefined) return "is-neutral";
  if (percent >= 100) return "is-high";
  if (percent >= 75) return "is-caution";
  return "is-ok";
}

export default function DailyLogTab({
  user = null,
  authLoading = false,
  onOpenAuth,
  onLaunchScanner,
}) {
  const activeTimezone = user?.timezone || "Asia/Kolkata";
  const todayStr = getTodayDateString(activeTimezone);

  const [selectedDate, setSelectedDate] = useState(todayStr);
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [showAllNutrients, setShowAllNutrients] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [deleteError, setDeleteError] = useState("");
  const [fetchState, setFetchState] = useState({
    requestKey: null,
    summary: null,
    error: "",
  });

  const activeRequestKey = user
    ? `${user.id}|${selectedDate}|${activeTimezone}|${refreshNonce}`
    : null;

  useEffect(() => {
    if (!user || !activeRequestKey) {
      return;
    }

    let cancelled = false;

    fetchDailyIntake({
      date: selectedDate,
      timezone: activeTimezone,
    })
      .then((data) => {
        if (!cancelled) {
          setFetchState({
            requestKey: activeRequestKey,
            summary: data,
            error: "",
          });
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setFetchState({
            requestKey: activeRequestKey,
            summary: null,
            error:
              err?.response?.data?.error ||
              err?.message ||
              "Could not load your daily intake log.",
          });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [user, selectedDate, activeTimezone, activeRequestKey]);

  const isLoading = Boolean(user) && fetchState.requestKey !== activeRequestKey;
  const summary =
    fetchState.requestKey === activeRequestKey ? fetchState.summary : null;
  const loadError =
    fetchState.requestKey === activeRequestKey ? fetchState.error : "";

  function handleDateChange(nextDate) {
    if (!nextDate) return;
    setSelectedDate(nextDate);
    setConfirmDeleteId(null);
    setDeleteError("");
  }

  async function handleConfirmDelete(logId) {
    setDeletingId(logId);
    setDeleteError("");
    try {
      await deleteIntakeLog(logId);
      setConfirmDeleteId(null);
      setRefreshNonce((n) => n + 1);
    } catch (err) {
      setDeleteError(
        err?.response?.data?.error ||
          err?.message ||
          "Failed to remove intake log entry."
      );
    } finally {
      setDeletingId(null);
    }
  }

  if (authLoading) {
    return (
      <section className="nv-daily-page">
        <p className="nv-daily-muted">Checking session...</p>
      </section>
    );
  }

  if (!user) {
    return (
      <section className="nv-daily-page">
        <header className="nv-daily-header">
          <h1 className="nv-daily-title">Daily Intake Log</h1>
          <p className="nv-daily-subtitle">
            Track declared nutrients from packaged foods across the day against India FSSAI 2020 daily reference limits.
          </p>
        </header>

        <div className="nv-daily-guest-block">
          <p>
            Sign in or create an account to save logged items and review daily totals. Label scanning, barcode lookup, and product comparisons remain open without an account.
          </p>
          <div className="nv-daily-guest-actions">
            <button
              type="button"
              className="nv-daily-primary-btn"
              onClick={() => onOpenAuth?.("login")}
            >
              Sign in
            </button>
            <button
              type="button"
              className="nv-daily-secondary-btn"
              onClick={() => onOpenAuth?.("register")}
            >
              Create account
            </button>
          </div>
        </div>
      </section>
    );
  }

  const visibleNutrientKeys = showAllNutrients
    ? [...PRIMARY_NUTRIENT_KEYS, ...EXTRA_NUTRIENT_KEYS]
    : PRIMARY_NUTRIENT_KEYS;

  const isToday = selectedDate === todayStr;

  return (
    <section className="nv-daily-page">
      <header className="nv-daily-header">
        <div>
          <h1 className="nv-daily-title">Daily Intake Log</h1>
          <p className="nv-daily-subtitle">
            {summary?.dailyRefStandard ||
              "India FSSAI (Labelling and Display) Regulations, 2020 (2,000 kcal Adult RDA)"}{" "}
            &middot; {activeTimezone}
          </p>
        </div>

        <div className="nv-daily-date-bar" aria-label="Select intake date">
          <button
            type="button"
            className="nv-daily-icon-btn"
            onClick={() => handleDateChange(shiftDateString(selectedDate, -1))}
            aria-label="Previous day"
          >
            &larr;
          </button>

          <input
            type="date"
            className="nv-daily-date-input"
            value={selectedDate}
            max={todayStr}
            onChange={(e) => handleDateChange(e.target.value)}
            aria-label="Log date"
          />

          <button
            type="button"
            className="nv-daily-icon-btn"
            onClick={() => handleDateChange(shiftDateString(selectedDate, 1))}
            disabled={selectedDate >= todayStr}
            aria-label="Next day"
          >
            &rarr;
          </button>

          {!isToday && (
            <button
              type="button"
              className="nv-daily-secondary-btn"
              onClick={() => handleDateChange(todayStr)}
            >
              Today
            </button>
          )}
        </div>
      </header>

      {isLoading && <p className="nv-daily-muted">Loading daily log...</p>}

      {!isLoading && loadError && (
        <div className="nv-daily-error" role="alert">
          <p>{loadError}</p>
          <button
            type="button"
            className="nv-daily-secondary-btn"
            onClick={() => setRefreshNonce((n) => n + 1)}
          >
            Retry
          </button>
        </div>
      )}

      {!isLoading && !loadError && summary && summary.totalItems === 0 && (
        <div className="nv-daily-empty">
          <p className="nv-daily-empty-title">
            No packaged items logged for {summary.date}.
          </p>
          <p className="nv-daily-muted">
            Scan a barcode or food label, verify the extracted values, and log the portion you consumed.
          </p>
          {onLaunchScanner && (
            <button
              type="button"
              className="nv-daily-primary-btn"
              onClick={() => onLaunchScanner({ mode: "barcode" })}
            >
              Open Label Scanner
            </button>
          )}
        </div>
      )}

      {!isLoading && !loadError && summary && summary.totalItems > 0 && (
        <>
          <section className="nv-daily-section" aria-labelledby="nv-daily-totals-heading">
            <div className="nv-daily-section-head">
              <div>
                <h2 id="nv-daily-totals-heading" className="nv-daily-section-title">
                  Declared Nutrient Totals
                </h2>
                <p className="nv-daily-section-meta">
                  Across {summary.totalItems}{" "}
                  {summary.totalItems === 1 ? "logged item" : "logged items"} on{" "}
                  {summary.date}
                </p>
              </div>
              <button
                type="button"
                className="nv-daily-text-btn"
                onClick={() => setShowAllNutrients((prev) => !prev)}
              >
                {showAllNutrients
                  ? "Show key FSSAI metrics"
                  : "Show all 9 nutrients"}
              </button>
            </div>

            <div className="nv-daily-totals-list">
              {visibleNutrientKeys.map((key) => {
                const entry = summary.totals?.[key];
                if (!entry) return null;

                const hasData = entry.declaredCount > 0 && entry.total !== null;
                const barWidth =
                  entry.percentDailyRef !== null
                    ? Math.min(100, Math.max(0, entry.percentDailyRef))
                    : 0;
                const toneClass = getRdaToneClass(entry.percentDailyRef);

                return (
                  <div key={key} className="nv-daily-nutrient-row">
                    <div className="nv-daily-nutrient-top">
                      <span className="nv-daily-nutrient-label">{entry.label}</span>
                      <span
                        className={`nv-daily-nutrient-value ${
                          hasData ? "" : "is-undeclared"
                        }`}
                      >
                        {hasData
                          ? formatNutrientValue(entry.total, entry.unit)
                          : "Not declared"}
                      </span>
                    </div>

                    {entry.dailyRefLimit !== null && hasData && (
                      <div className="nv-daily-bar-track" aria-hidden="true">
                        <div
                          className={`nv-daily-bar-fill ${toneClass}`}
                          style={{ width: `${barWidth}%` }}
                        />
                      </div>
                    )}

                    <div className="nv-daily-nutrient-meta">
                      <span>
                        {entry.dailyRefLimit !== null
                          ? hasData && entry.percentDailyRef !== null
                            ? `${formatNumber(entry.percentDailyRef)}% of ${formatNumber(
                                entry.dailyRefLimit
                              )} ${entry.unit} FSSAI 2020 RDA`
                            : `FSSAI 2020 RDA: ${formatNumber(entry.dailyRefLimit)} ${
                                entry.unit
                              }`
                          : "No FSSAI 2020 %RDA limit"}
                      </span>

                      {entry.declaredCount === 0 ? (
                        <span className="nv-daily-partial-note">
                          Not declared (0 of {entry.totalItems} items)
                        </span>
                      ) : entry.isPartial ? (
                        <span className="nv-daily-partial-note">
                          From {entry.declaredCount} of {entry.totalItems} items
                        </span>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>

            {summary.note && <p className="nv-daily-footnote">{summary.note}</p>}
          </section>

          <section className="nv-daily-section" aria-labelledby="nv-daily-items-heading">
            <div className="nv-daily-section-head">
              <h2 id="nv-daily-items-heading" className="nv-daily-section-title">
                Logged Items ({summary.items.length})
              </h2>
            </div>

            {deleteError && (
              <p className="nv-daily-error-inline" role="alert">
                {deleteError}
              </p>
            )}

            <ul className="nv-daily-items-list">
              {summary.items.map((item) => {
                const isConfirming = confirmDeleteId === item.id;
                const isDeleting = deletingId === item.id;
                const loggedTime = formatLoggedTime(item.consumedAt, activeTimezone);

                return (
                  <li key={item.id} className="nv-daily-item">
                    <div className="nv-daily-item-main">
                      <div className="nv-daily-item-info">
                        <div className="nv-daily-item-title-row">
                          <span className="nv-daily-item-name">
                            {item.productName}
                          </span>
                          {item.brand && (
                            <span className="nv-daily-item-brand">
                              {item.brand}
                            </span>
                          )}
                        </div>

                        <div className="nv-daily-item-meta">
                          <span>{formatPortion(item)}</span>
                          {loggedTime && <span>&middot; {loggedTime}</span>}
                          <span>
                            &middot; {SOURCE_LABELS[item.source] || item.source}
                          </span>
                          {item.novaGroup && (
                            <span>
                              &middot; NOVA {item.novaGroup}
                              {item.novaProvisional ? " (Provisional)" : ""}
                            </span>
                          )}
                          {item.additiveCount > 0 && (
                            <span>
                              &middot; {item.additiveCount}{" "}
                              {item.additiveCount === 1 ? "additive" : "additives"}
                            </span>
                          )}
                          {item.hiddenSugarCount > 0 && (
                            <span>
                              &middot; {item.hiddenSugarCount}{" "}
                              {item.hiddenSugarCount === 1
                                ? "sugar source"
                                : "sugar sources"}
                            </span>
                          )}
                        </div>

                        <div className="nv-daily-item-quick-nutrients">
                          <span>
                            Energy: {formatNutrientValue(item.nutrients?.energy, "kcal")}
                          </span>
                          <span>
                            Sodium: {formatNutrientValue(item.nutrients?.sodium, "mg")}
                          </span>
                          <span>
                            Added sugars:{" "}
                            {formatNutrientValue(item.nutrients?.addedSugars, "g")}
                          </span>
                          <span>
                            Protein: {formatNutrientValue(item.nutrients?.protein, "g")}
                          </span>
                        </div>

                        {item.regulatoryStatusLabel && (
                          <p className="nv-daily-item-reg">
                            Regulatory note: {item.regulatoryStatusLabel}
                          </p>
                        )}
                      </div>

                      <div className="nv-daily-item-actions">
                        {isConfirming ? (
                          <div className="nv-daily-confirm-group">
                            <button
                              type="button"
                              className="nv-daily-danger-btn"
                              disabled={isDeleting}
                              onClick={() => handleConfirmDelete(item.id)}
                            >
                              {isDeleting ? "Removing..." : "Confirm"}
                            </button>
                            <button
                              type="button"
                              className="nv-daily-text-btn"
                              disabled={isDeleting}
                              onClick={() => setConfirmDeleteId(null)}
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            className="nv-daily-text-btn nv-daily-remove-btn"
                            onClick={() => {
                              setDeleteError("");
                              setConfirmDeleteId(item.id);
                            }}
                          >
                            Remove
                          </button>
                        )}
                      </div>
                    </div>

                    <details className="nv-daily-item-details">
                      <summary>All 9 consumed nutrients</summary>
                      <dl className="nv-daily-nutrients-grid">
                        {ALL_NUTRIENT_META.map(({ key, label, unit }) => (
                          <div key={key} className="nv-daily-nutrients-cell">
                            <dt>{label}</dt>
                            <dd>
                              {formatNutrientValue(item.nutrients?.[key], unit)}
                            </dd>
                          </div>
                        ))}
                      </dl>
                    </details>
                  </li>
                );
              })}
            </ul>
          </section>
        </>
      )}
    </section>
  );
}