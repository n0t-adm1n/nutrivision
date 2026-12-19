/**
 * Regulatory Compliance Service (Phase 5)
 * Evaluates cross-jurisdiction regulatory status (India – FSSAI, European Union, United States – FDA)
 * using cautious, legally defensible labels and traceable explanations.
 *
 * Core rule: A simple ingredient declaration alone CANNOT establish complete legal compliance,
 * because additive concentrations and exact statutory food categories are not shown on labels.
 */

const { ANNEX_V_WARNING_REGEX } = require("./labelParserService");

const RESULT_LABELS = {
  NO_TRIGGER: "No listed regulatory trigger detected",
  POTENTIAL_VIOLATION: "Potential regulatory violation detected",
  WARNING_OR_RESTRICTION: "Warning or category-dependent restriction",
  INSUFFICIENT_INFO: "Insufficient information to determine status",
  NO_MATCHING_ISSUE: "No matching issue identified in available label data",
};

const LEGAL_COMPLIANCE_DISCLAIMER =
  "An ingredient declaration alone cannot establish complete legal compliance. Additive concentrations (mg/kg), exact statutory food categories, contaminant thresholds, and processing aids are not disclosed on standard ingredient lists.";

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

function isFssaiProhibited(additive) {
  const s = String(additive.fssaiStatus || "").toUpperCase();
  return s.includes("BANNED") || s.includes("PROHIBITED");
}

function isFdaProhibited(additive) {
  const s = String(additive.fdaStatus || "").toUpperCase();
  return s.includes("BANNED") || s.includes("UNAPPROVED") || s.includes("REVOCATION");
}

function mapJurisdictionStatusLabel(status, isWarningRequired) {
  const s = String(status || "").toUpperCase();
  if (s.includes("BANNED") || s.includes("PROHIBITED") || s.includes("UNAPPROVED")) {
    return RESULT_LABELS.POTENTIAL_VIOLATION;
  }
  if (
    isWarningRequired ||
    s.includes("RESTRICTED") ||
    s.includes("LIMITED") ||
    s.includes("WARNING") ||
    s.includes("EXEMPT") ||
    s.includes("GROUP_LIMIT") ||
    s.includes("MAX_LIMITS")
  ) {
    return RESULT_LABELS.WARNING_OR_RESTRICTION;
  }
  return RESULT_LABELS.NO_MATCHING_ISSUE;
}

/**
 * Generates structured, traceable regulatory findings across India (FSSAI), EU, and US FDA.
 */
function buildRegulatoryFindings(flaggedAdditives = []) {
  const findings = [];

  for (const additive of flaggedAdditives) {
    const jurisdictions = Array.isArray(additive.jurisdictions) ? additive.jurisdictions : [];

    if (jurisdictions.length > 0) {
      for (const j of jurisdictions) {
        const isEuAnnexV =
          j.jurisdiction === "European Union" && Boolean(additive.euWarningRequired);
        const statusLabel = mapJurisdictionStatusLabel(j.status, isEuAnnexV);

        const missingInformation = [
          "Additive concentration (mg/kg or %) is not disclosed in ingredient declarations.",
        ];
        if (j.maxPermittedLevel) {
          missingInformation.push(
            `Cannot verify compliance against maximum permitted level (${j.maxPermittedLevel}).`
          );
        }
        if (statusLabel === RESULT_LABELS.WARNING_OR_RESTRICTION) {
          missingInformation.push(
            "Exact statutory food category and applicable exemption/condition must be confirmed."
          );
        }
        if (j.verificationStatus === "requires_manual_verification") {
          missingInformation.push(
            "Rule entry is flagged as requiring manual verification against the latest official gazette."
          );
        }

        findings.push({
          detected: additive.matchedSnippet || additive.name,
          ruleId: additive.id,
          ruleCode: additive.code,
          ruleName: additive.name,
          jurisdiction: j.jurisdiction,
          status: j.status,
          statusLabel,
          foodCategory: j.foodCategory || additive.category,
          maxPermittedLevel: j.maxPermittedLevel || null,
          regulationReference: j.regulationName || null,
          officialUrl: j.officialUrl || null,
          effectiveDate: j.effectiveDate || null,
          lastVerifiedDate: j.lastVerifiedDate || null,
          verificationStatus: j.verificationStatus || "requires_manual_verification",
          requiresManualVerification:
            (j.verificationStatus || "requires_manual_verification") ===
            "requires_manual_verification",
          whyGenerated: j.conditions || additive.explanation,
          missingInformation,
        });
      }
    } else {
      // Fallback for rules without expanded jurisdiction array
      findings.push({
        detected: additive.matchedSnippet || additive.name,
        ruleId: additive.id,
        ruleCode: additive.code,
        ruleName: additive.name,
        jurisdiction: "European Union",
        status: additive.euStatus,
        statusLabel: mapJurisdictionStatusLabel(additive.euStatus, additive.euWarningRequired),
        foodCategory: additive.category,
        maxPermittedLevel: null,
        regulationReference: additive.euCitation || null,
        officialUrl: null,
        effectiveDate: null,
        lastVerifiedDate: null,
        verificationStatus: "requires_manual_verification",
        requiresManualVerification: true,
        whyGenerated: additive.euDetails || additive.explanation,
        missingInformation: [
          "Additive concentration (mg/kg) is not declared on ingredient labels.",
          "Rule entry requires manual verification against current official statute.",
        ],
      });
    }
  }

  return findings;
}

/**
 * Groups flagged additives by regulatory classification.
 */
function categorizeAdditives(flaggedAdditives) {
  return {
    euBanned: flaggedAdditives.filter(isEuBanned),
    annexVDyes: flaggedAdditives.filter((a) => a.classification === "ANNEX_V_DYE"),
    euRestricted: flaggedAdditives.filter(isEuRestricted),
    usRestricted: flaggedAdditives.filter(
      (a) => a.classification === "US_RESTRICTED" || isFdaProhibited(a)
    ),
    indiaBanned: flaggedAdditives.filter(
      (a) => a.classification === "INDIA_BANNED" || isFssaiProhibited(a)
    ),
    vegBlindspots: flaggedAdditives.filter((a) => a.classification === "VEG_DOT_BLINDSPOT"),
    nova4Markers: flaggedAdditives.filter((a) => a.isNova4),
  };
}

/**
 * Evaluates EU shelf compliance verdict while surfacing cautious labels and full
 * multi-jurisdiction traceable findings.
 */
function evaluateEuCompliance(flaggedAdditives, rawText, declaredWarnings = null) {
  const regulatoryFindings = buildRegulatoryFindings(flaggedAdditives);
  const unverifiedRuleCount = new Set(
    regulatoryFindings.filter((f) => f.requiresManualVerification).map((f) => f.ruleId)
  ).size;

  const trimmed = String(rawText || "").trim();
  if (!trimmed) {
    return {
      verdict: "INSUFFICIENT_INFO",
      statusLabel: RESULT_LABELS.INSUFFICIENT_INFO,
      badgeColor: "slate",
      title: RESULT_LABELS.INSUFFICIENT_INFO,
      pill: "INSUFFICIENT INFO",
      summary: "No declared ingredient text was provided to evaluate against regulatory rules.",
      scopeDisclaimer: LEGAL_COMPLIANCE_DISCLAIMER,
      offendingAdditives: [],
      restrictedAdditives: [],
      hasRestrictedAdditives: false,
      cautionNote: null,
      requiredAction: "Provide a complete ingredient declaration from the physical packaging.",
      regulatoryFindings: [],
      unverifiedRuleCount: 0,
      legalComplianceDisclaimer: LEGAL_COMPLIANCE_DISCLAIMER,
    };
  }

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
      statusLabel: RESULT_LABELS.POTENTIAL_VIOLATION,
      badgeColor: "red",
      title: "Prohibited on European Shelves",
      pill: "BANNED IN EU",
      summary: `Potential regulatory violation detected: declared additive(s) listed as prohibited in EU food regulations: ${names}.`,
      scopeDisclaimer: LEGAL_COMPLIANCE_DISCLAIMER,
      offendingAdditives: bannedAdditives,
      restrictedAdditives,
      hasRestrictedAdditives,
      cautionNote,
      requiredAction:
        "Verify exact ingredient identity and current official EU annex status; reformulation may be required for EU placement.",
      regulatoryFindings,
      unverifiedRuleCount,
      legalComplianceDisclaimer: LEGAL_COMPLIANCE_DISCLAIMER,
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
        statusLabel: RESULT_LABELS.WARNING_OR_RESTRICTION,
        badgeColor: "amber",
        title: "Mandatory Child Warning Required in EU",
        pill: "WARNING REQUIRED",
        summary: `Contains Southampton azo dye(s) (${dyeNames}). Under Regulation (EC) No 1333/2008 Annex V, sale in the EU strictly requires the statutory warning: 'may have an adverse effect on activity and attention in children'.`,
        scopeDisclaimer: LEGAL_COMPLIANCE_DISCLAIMER,
        offendingAdditives: annexVDyes,
        restrictedAdditives,
        hasRestrictedAdditives,
        cautionNote,
        requiredAction:
          "Confirm whether the physical label prints the mandatory Annex V warning in the local EU language or verify natural-colour reformulation.",
        regulatoryFindings,
        unverifiedRuleCount,
        legalComplianceDisclaimer: LEGAL_COMPLIANCE_DISCLAIMER,
      };
    }
  }

  // 3. No EU-banned additives or missing Annex V warning detected
  const cautiousLabel = hasRestrictedAdditives
    ? RESULT_LABELS.WARNING_OR_RESTRICTION
    : flaggedAdditives.length === 0
    ? RESULT_LABELS.NO_TRIGGER
    : RESULT_LABELS.NO_MATCHING_ISSUE;

  return {
    verdict: "COMPLIANT",
    statusLabel: cautiousLabel,
    badgeColor: hasRestrictedAdditives ? "amber" : "green",
    title: "No EU-Banned Additives Detected",
    pill: "NO BANNED ADDITIVES",
    summary:
      "No EU-prohibited additives or mandatory Annex V child-warning dyes were found in the declared text. Note: This rule engine screens declared ingredients only and does not verify laboratory limits such as heavy metals, pesticides, or dosage caps.",
    scopeDisclaimer: LEGAL_COMPLIANCE_DISCLAIMER,
    offendingAdditives: [],
    restrictedAdditives,
    hasRestrictedAdditives,
    cautionNote,
    requiredAction: hasRestrictedAdditives
      ? "Category-restricted additives present; verify dosage levels comply with applicable EU Regulation (EC) 1333/2008 limits."
      : "No listed EU-banned trigger identified in available label data. This does not establish complete legal compliance.",
    regulatoryFindings,
    unverifiedRuleCount,
    legalComplianceDisclaimer: LEGAL_COMPLIANCE_DISCLAIMER,
  };
}

function getStatutoryVerdictSeverity(euCompliance) {
  if (!euCompliance) return 0;
  if (euCompliance.verdict === "NON_COMPLIANT") return 2;
  if (euCompliance.verdict === "RESTRICTED_WARNING_REQUIRED") return 1;
  return 0;
}

module.exports = {
  RESULT_LABELS,
  LEGAL_COMPLIANCE_DISCLAIMER,
  categorizeAdditives,
  buildRegulatoryFindings,
  evaluateEuCompliance,
  getStatutoryVerdictSeverity,
};
