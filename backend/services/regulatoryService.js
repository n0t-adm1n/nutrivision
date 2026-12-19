/**
 * Regulatory Compliance Service
 * Evaluates cross-jurisdiction regulatory status (EU EFSA, India FSSAI, US FDA)
 * using additives detected by ingredientAnalysisService and warnings from labelParserService.
 */

const { ANNEX_V_WARNING_REGEX } = require("./labelParserService");

function isEuBanned(additive) {
  return additive.euStatus === "BANNED" || additive.classification === "EU_BANNED";
}

function isEuRestricted(additive) {
  return (
    additive.euStatus === "RESTRICTED" ||
    additive.classification === "EU_RESTRICTED" ||
    additive.euStatus === "STRICTLY_LIMITED"
  );
}

/**
 * Groups flagged additives by regulatory classification.
 */
function categorizeAdditives(flaggedAdditives) {
  return {
    euBanned: flaggedAdditives.filter(isEuBanned),
    annexVDyes: flaggedAdditives.filter((a) => a.classification === "ANNEX_V_DYE"),
    euRestricted: flaggedAdditives.filter(isEuRestricted),
    usRestricted: flaggedAdditives.filter((a) => a.classification === "US_RESTRICTED"),
    indiaBanned: flaggedAdditives.filter((a) => a.classification === "INDIA_BANNED"),
    vegBlindspots: flaggedAdditives.filter((a) => a.classification === "VEG_DOT_BLINDSPOT"),
    nova4Markers: flaggedAdditives.filter((a) => a.isNova4),
  };
}

/**
 * Evaluates EU shelf compliance verdict with scientifically defensible scope.
 * Preserves co-occurring restrictedAdditives even when a higher-severity flag triggers.
 */
function evaluateEuCompliance(flaggedAdditives, rawText, declaredWarnings = null) {
  const bannedAdditives = flaggedAdditives.filter(isEuBanned);
  const restrictedAdditives = flaggedAdditives.filter(isEuRestricted);
  const hasRestrictedAdditives = restrictedAdditives.length > 0;
  const restrictedNames = restrictedAdditives
    .map((a) => `${a.name} (${a.code})`)
    .join(", ");

  const cautionNote = hasRestrictedAdditives
    ? `Contains additive(s) subject to category and dosage restrictions under EU Regulation (EC) 1333/2008: ${restrictedNames}. Authorized only in specific food categories with strictly capped maximum mg/kg limits.`
    : null;

  // 1. EU-banned additives
  if (bannedAdditives.length > 0) {
    const names = bannedAdditives.map((a) => `${a.name} (${a.code})`).join(", ");
    return {
      verdict: "NON_COMPLIANT",
      badgeColor: "red",
      title: "Prohibited on European Shelves",
      pill: "BANNED IN EU",
      summary: `Contains additive(s) explicitly banned in food across the European Union: ${names}.`,
      scopeDisclaimer:
        "Note: This rule engine screens declared ingredients against EU statutory regulations (such as Regulation (EU) 2022/63) and does not verify chemical contaminant limits or laboratory pesticide thresholds.",
      offendingAdditives: bannedAdditives,
      restrictedAdditives,
      hasRestrictedAdditives,
      cautionNote,
      requiredAction:
        "Product cannot be legally placed on EU shelves under Regulation (EU) 2022/63 without reformulating to remove banned substances.",
    };
  }

  // 2. Southampton dyes requiring mandatory Annex V warning
  const annexVDyes = flaggedAdditives.filter(
    (item) => item.classification === "ANNEX_V_DYE" && item.euWarningRequired
  );

  if (annexVDyes.length > 0) {
    const hasRequiredWarning = Array.isArray(declaredWarnings)
      ? declaredWarnings.some((w) => w.type === "ANNEX_V_CHILD_ATTENTION")
      : ANNEX_V_WARNING_REGEX.test(rawText || "");

    if (!hasRequiredWarning) {
      const dyeNames = annexVDyes.map((a) => `${a.name} (${a.code})`).join(", ");
      return {
        verdict: "RESTRICTED_WARNING_REQUIRED",
        badgeColor: "amber",
        title: "Mandatory Child Warning Required in EU",
        pill: "WARNING REQUIRED",
        summary: `Contains Southampton azo dye(s) (${dyeNames}). Under Regulation (EC) No 1333/2008 Annex V, sale in the EU strictly requires the statutory warning: 'may have an adverse effect on activity and attention in children'.`,
        scopeDisclaimer:
          "Note: This rule engine screens declared ingredients against EU statutory regulations and does not verify laboratory thresholds.",
        offendingAdditives: annexVDyes,
        restrictedAdditives,
        hasRestrictedAdditives,
        cautionNote,
        requiredAction:
          "Label must either print the mandatory Annex V warning in the local EU language or reformulate using natural colorings (e.g. beta-carotene, beetroot, paprika).",
      };
    }
  }

  // 3. No banned additives or missing Annex V warning
  return {
    verdict: "COMPLIANT",
    badgeColor: hasRestrictedAdditives ? "amber" : "green",
    title: "No EU-Banned Additives Detected",
    pill: "NO BANNED ADDITIVES",
    summary:
      "No EU-prohibited additives or mandatory Annex V child-warning dyes were found in the declared text. Note: This rule engine screens declared ingredients only and does not verify laboratory limits such as heavy metals, pesticides, or dosage caps.",
    scopeDisclaimer:
      "Note: This rule engine screens declared ingredients only and does not verify laboratory limits such as heavy metals, pesticides, or dosage caps.",
    offendingAdditives: [],
    restrictedAdditives,
    hasRestrictedAdditives,
    cautionNote,
    requiredAction: hasRestrictedAdditives
      ? "Category-restricted additives present; verify dosage levels comply with EU Regulation (EC) 1333/2008 maximum limits."
      : "Product contains no EU-prohibited additives (declared ingredient screening only).",
  };
}

function getStatutoryVerdictSeverity(euCompliance) {
  if (!euCompliance) return 0;
  if (euCompliance.verdict === "NON_COMPLIANT") return 2;
  if (euCompliance.verdict === "RESTRICTED_WARNING_REQUIRED") return 1;
  return 0;
}

module.exports = {
  categorizeAdditives,
  evaluateEuCompliance,
  getStatutoryVerdictSeverity,
};
