import { ShieldBan, ShieldAlert, ShieldCheck } from "./Icons";

export default function ComplianceVerdict({ compliance }) {
  if (!compliance) return null;

  const { verdict, offendingAdditives, hasRestrictedAdditives, restrictedAdditives } = compliance;

  const getVerdictConfig = () => {
    switch (verdict) {
      case "NON_COMPLIANT":
        return {
          cardClass: "verdict-banner banner-danger",
          icon: <ShieldBan className="verdict-svg danger" />,
          title: compliance.statusLabel || "Potential regulatory violation detected",
          pill: "POTENTIAL VIOLATION",
          pillClass: "status-pill-danger",
          tagline: "Contains declared additive(s) listed as prohibited in EU food regulations (e.g., Regulation (EU) 2022/63). Ingredient declarations alone cannot establish complete legal compliance.",
        };
      case "RESTRICTED_WARNING_REQUIRED":
        return {
          cardClass: "verdict-banner banner-warning",
          icon: <ShieldAlert className="verdict-svg warning" />,
          title: compliance.statusLabel || "Warning or category-dependent restriction",
          pill: "WARNING / RESTRICTION",
          pillClass: "status-pill-warning",
          tagline: "Contains Southampton azo dye(s) subject to Regulation (EC) 1333/2008 Annex V child-attention labelling unless the statutory warning is printed on the physical pack.",
        };
      case "INSUFFICIENT_INFO":
        return {
          cardClass: "verdict-banner banner-warning-subtle",
          icon: <ShieldAlert className="verdict-svg warning" />,
          title: "Insufficient information to determine status",
          pill: "INSUFFICIENT INFO",
          pillClass: "status-pill-warning",
          tagline: "No declared ingredient text was supplied to evaluate against regulatory rules.",
        };
      case "COMPLIANT":
      default:
        return {
          cardClass: hasRestrictedAdditives
            ? "verdict-banner banner-warning-subtle"
            : "verdict-banner banner-success",
          icon: hasRestrictedAdditives ? (
            <ShieldAlert className="verdict-svg warning" />
          ) : (
            <ShieldCheck className="verdict-svg success" />
          ),
          title:
            compliance.statusLabel ||
            (hasRestrictedAdditives
              ? "Warning or category-dependent restriction"
              : "No listed regulatory trigger detected"),
          pill: hasRestrictedAdditives ? "CATEGORY-RESTRICTED" : "NO LISTED TRIGGER",
          pillClass: "status-pill-clean",
          tagline:
            "No EU-prohibited additives or missing Annex V warning dyes were found in the declared text. Ingredient declarations alone cannot verify concentrations, food-category limits, or complete legal compliance.",
        };
    }
  };

  const config = getVerdictConfig();

  return (
    <div className={config.cardClass}>
      <div className="verdict-top-bar">
        <div className="verdict-icon-container">
          {config.icon}
        </div>
        <div className="verdict-text-block">
          <div className="verdict-heading-line">
            <span className="verdict-title">{config.title}</span>
            <span className={`status-pill ${config.pillClass}`}>{config.pill}</span>
            {hasRestrictedAdditives && verdict === "COMPLIANT" && (
              <span className="caution-tag-pill">Category-Restricted In EU</span>
            )}
          </div>
          <p className="verdict-description">{config.tagline}</p>
        </div>
      </div>

      {/* Flagged Banned or Warning Offender Chips */}
      {offendingAdditives && offendingAdditives.length > 0 && (
        <div className="verdict-footer-chips">
          <span className="chips-title">Triggering Substance{offendingAdditives.length > 1 ? "s" : ""}:</span>
          <div className="chips-list">
            {offendingAdditives.map((item) => (
              <span key={item.id} className="flagged-chip">
                <span className="chip-code">{item.code}</span>
                <span className="chip-name">{item.name}</span>
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Restricted Additives Chips (e.g. TBHQ) */}
      {hasRestrictedAdditives && restrictedAdditives && restrictedAdditives.length > 0 && (
        <div className="verdict-footer-chips">
          <span className="chips-title">Restricted In EU (Dosage Capped):</span>
          <div className="chips-list">
            {restrictedAdditives.map((item) => (
              <span key={item.id} className="flagged-chip chip-restricted">
                <span className="chip-code">{item.code}</span>
                <span className="chip-name">{item.name}</span>
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
