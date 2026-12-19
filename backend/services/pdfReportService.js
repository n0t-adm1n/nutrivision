/**
 * Zero-Dependency Pure-Node PDF 1.4 Report Generator (Academic Audit Report)
 * Generates valid, multi-page, styled PDF reports with headers, tables, vector
 * macronutrient bar charts, wrapped text, and exact byte-accurate xref tables.
 *
 * Strictly uses actual product data and analysis results; never fabricates missing fields.
 */

const PAGE_W = 595.28; // A4 width (pt)
const PAGE_H = 841.89; // A4 height (pt)
const MARGIN_X = 42;
const CONTENT_W = PAGE_W - MARGIN_X * 2;
const TOP_Y = PAGE_H - 48;
const BOTTOM_Y = 52;

/**
 * Normalizes text to safe ASCII/WinAnsi characters for Helvetica PDF Type1 fonts.
 */
function pdfSafe(input) {
  if (input === null || input === undefined) return "";
  return String(input)
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\u2022/g, "*")
    .replace(/\u00D7/g, "x")
    .replace(/\u2264/g, "<=")
    .replace(/\u2265/g, ">=")
    .replace(/\u00B5/g, "u")
    .replace(/\u00A7/g, "Sec.")
    .replace(/\u00A0/g, " ")
    .replace(/[^\x20-\x7E]/g, " ")
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
}

function wrapText(text, maxChars) {
  const clean = String(text || "").replace(/\s+/g, " ").trim();
  if (!clean) return [];
  const words = clean.split(" ");
  const lines = [];
  let current = "";

  for (const word of words) {
    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= maxChars) {
      current += ` ${word}`;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

class PdfDocBuilder {
  constructor(title = "NutriVision Food Label Audit Report") {
    this.title = title;
    this.pages = [];
    this.y = TOP_Y;
    this.newPage();
  }

  newPage() {
    this.currentOps = [];
    this.pages.push(this.currentOps);
    this.y = TOP_Y;

    // Subtle top accent bar
    this.rect(0, PAGE_H - 12, PAGE_W, 12, [0.06, 0.09, 0.16]);
  }

  ensureSpace(heightNeeded) {
    if (this.y - heightNeeded < BOTTOM_Y) {
      this.newPage();
    }
  }

  rect(x, y, w, h, rgb) {
    this.currentOps.push(`${rgb[0].toFixed(2)} ${rgb[1].toFixed(2)} ${rgb[2].toFixed(2)} rg ${x.toFixed(1)} ${y.toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)} re f`);
  }

  line(x1, y1, x2, y2, rgb = [0.85, 0.88, 0.91], width = 0.6) {
    this.currentOps.push(`${width.toFixed(2)} w ${rgb[0].toFixed(2)} ${rgb[1].toFixed(2)} ${rgb[2].toFixed(2)} RG ${x1.toFixed(1)} ${y1.toFixed(1)} m ${x2.toFixed(1)} ${y2.toFixed(1)} l S`);
  }

  text(x, y, str, { size = 9, bold = false, color = [0.09, 0.12, 0.18] } = {}) {
    const font = bold ? "/F2" : "/F1";
    this.currentOps.push(
      `BT ${color[0].toFixed(2)} ${color[1].toFixed(2)} ${color[2].toFixed(2)} rg ${font} ${size} Tf ${x.toFixed(1)} ${y.toFixed(1)} Td (${pdfSafe(str)}) Tj ET`
    );
  }

  sectionHeading(num, title) {
    this.ensureSpace(34);
    this.y -= 10;
    this.text(MARGIN_X, this.y, `${num}. ${title.toUpperCase()}`, {
      size: 9.5,
      bold: true,
      color: [0.06, 0.09, 0.16],
    });
    this.y -= 5;
    this.line(MARGIN_X, this.y, PAGE_W - MARGIN_X, this.y, [0.06, 0.09, 0.16], 0.9);
    this.y -= 12;
  }

  paragraph(str, { size = 8.6, color = [0.22, 0.27, 0.34], indent = 0, maxChars = 104, lineHeight = 12 } = {}) {
    const lines = wrapText(str, maxChars);
    for (const line of lines) {
      this.ensureSpace(lineHeight + 2);
      this.text(MARGIN_X + indent, this.y, line, { size, color });
      this.y -= lineHeight;
    }
    this.y -= 2;
  }

  kvRow(label, value) {
    const displayVal =
      value === null || value === undefined || value === "" ? "Not provided" : String(value);
    const valLines = wrapText(displayVal, 76);
    const needed = Math.max(13, valLines.length * 11.5);
    this.ensureSpace(needed + 2);
    this.text(MARGIN_X, this.y, `${label}:`, { size: 8.5, bold: true, color: [0.15, 0.2, 0.28] });
    for (let i = 0; i < valLines.length; i += 1) {
      this.text(MARGIN_X + 140, this.y - i * 11, valLines[i], {
        size: 8.5,
        color: [0.25, 0.31, 0.39],
      });
    }
    this.y -= needed;
  }

  tableHeader(cols) {
    this.ensureSpace(22);
    this.rect(MARGIN_X, this.y - 4, CONTENT_W, 17, [0.94, 0.96, 0.98]);
    let x = MARGIN_X + 6;
    for (const c of cols) {
      this.text(x, this.y + 1, c.label, { size: 7.8, bold: true, color: [0.15, 0.2, 0.28] });
      x += c.width;
    }
    this.y -= 17;
  }

  tableRow(cols, values) {
    this.ensureSpace(16);
    let x = MARGIN_X + 6;
    for (let i = 0; i < cols.length; i += 1) {
      const text = String(values[i] ?? "-").slice(0, Math.floor(cols[i].width / 4.2));
      this.text(x, this.y, text, { size: 8, color: [0.22, 0.27, 0.34] });
      x += cols[i].width;
    }
    this.y -= 4;
    this.line(MARGIN_X, this.y, PAGE_W - MARGIN_X, this.y, [0.91, 0.93, 0.95], 0.4);
    this.y -= 10;
  }

  barChart(rows) {
    const valid = rows.filter((r) => typeof r.value === "number");
    if (valid.length === 0) return;
    const maxVal = Math.max(...valid.map((r) => r.value), 1);
    const barMaxW = 240;

    for (const row of valid) {
      this.ensureSpace(18);
      this.text(MARGIN_X, this.y, row.label, { size: 8, bold: true, color: [0.15, 0.2, 0.28] });
      this.rect(MARGIN_X + 105, this.y - 1, barMaxW, 8, [0.92, 0.94, 0.96]);
      const fillW = Math.max(2, (row.value / maxVal) * barMaxW);
      this.rect(MARGIN_X + 105, this.y - 1, fillW, 8, row.color || [0.02, 0.59, 0.41]);
      this.text(MARGIN_X + 105 + barMaxW + 10, this.y, `${row.value} ${row.unit}`, {
        size: 8,
        color: [0.22, 0.27, 0.34],
      });
      this.y -= 15;
    }
    this.y -= 4;
  }

  buildBuffer() {
    // Stamp page numbers / footer on every page
    const total = this.pages.length;
    for (let i = 0; i < total; i += 1) {
      const ops = this.pages[i];
      ops.push(
        `0.60 w 0.85 0.88 0.91 RG ${MARGIN_X.toFixed(1)} 36.0 m ${(PAGE_W - MARGIN_X).toFixed(1)} 36.0 l S`
      );
      ops.push(
        `BT 0.45 0.50 0.58 rg /F1 7.5 Tf ${MARGIN_X.toFixed(1)} 24.0 Td (${pdfSafe(
          "NutriVision - Packaged Food Label Analysis Report (Declared Label Data Only)"
        )}) Tj ET`
      );
      ops.push(
        `BT 0.45 0.50 0.58 rg /F1 7.5 Tf ${(PAGE_W - MARGIN_X - 52).toFixed(1)} 24.0 Td (${pdfSafe(
          `Page ${i + 1} of ${total}`
        )}) Tj ET`
      );
    }

    const objects = [];
    const addObj = (content) => {
      objects.push(content);
      return objects.length;
    };

    const catalogId = addObj("");
    const pagesId = addObj("");
    const f1Id = addObj("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
    const f2Id = addObj("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>");

    const pageIds = [];
    for (const ops of this.pages) {
      const stream = ops.join("\n");
      const contentId = addObj(
        `<< /Length ${Buffer.byteLength(stream, "latin1")} >>\nstream\n${stream}\nendstream`
      );
      const pageId = addObj(
        `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${PAGE_W.toFixed(2)} ${PAGE_H.toFixed(2)}] /Resources << /Font << /F1 ${f1Id} 0 R /F2 ${f2Id} 0 R >> >> /Contents ${contentId} 0 R >>`
      );
      pageIds.push(pageId);
    }

    objects[pagesId - 1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageIds.length} >>`;
    objects[catalogId - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;

    let pdf = "%PDF-1.4\n";
    const offsets = [0];

    for (let i = 0; i < objects.length; i += 1) {
      offsets.push(Buffer.byteLength(pdf, "latin1"));
      pdf += `${i + 1} 0 obj\n${objects[i]}\nendobj\n`;
    }

    const xrefStart = Buffer.byteLength(pdf, "latin1");
    pdf += `xref\n0 ${objects.length + 1}\n`;
    pdf += "0000000000 65535 f \n";
    for (let i = 1; i <= objects.length; i += 1) {
      pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
    }

    pdf += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
    return Buffer.from(pdf, "latin1");
  }
}

/**
 * Generates a downloadable PDF audit report containing all 14 required sections.
 * Never fabricates missing information.
 */
function generateAuditReportPdf({ product = {}, analysis = {} } = {}) {
  const doc = new PdfDocBuilder("NutriVision Audit Report");
  const generatedAt = new Date().toISOString();

  // Header Banner
  doc.rect(MARGIN_X, doc.y - 46, CONTENT_W, 54, [0.96, 0.97, 0.99]);
  doc.text(MARGIN_X + 12, doc.y - 6, "NUTRIVISION", { size: 8, bold: true, color: [0.02, 0.59, 0.41] });
  doc.text(MARGIN_X + 12, doc.y - 23, "Food Label Analysis & Regulatory Audit Report", {
    size: 16,
    bold: true,
    color: [0.06, 0.09, 0.16],
  });
  doc.text(MARGIN_X + 12, doc.y - 38, `Generated: ${generatedAt}  |  Basis: Declared Packaged Food Label Data`, {
    size: 7.8,
    color: [0.39, 0.45, 0.53],
  });
  doc.y -= 62;

  const verification = analysis.verification || product.verification || {};
  const nutritionAnalysis = analysis.nutritionAnalysis || {};
  const intel = analysis.ingredientIntelligence || {};
  const euCompliance = analysis.euCompliance || {};

  // 1. Product Information
  doc.sectionHeading("1", "Product Information");
  doc.kvRow("Product Name", product.productName || product.identity?.name || "Not provided");
  doc.kvRow("Serving Size", product.servingSize || nutritionAnalysis.servingSize || "Not provided");
  doc.kvRow("Country of Origin", product.countryOfOrigin || "Not provided");
  doc.kvRow("Nutrition Basis", nutritionAnalysis.basis || product.nutrition?.basis || "Unspecified");

  // 2. Barcode & Brand
  doc.sectionHeading("2", "Barcode & Brand");
  doc.kvRow("Brand", product.brand || product.identity?.brand || "Not provided");
  doc.kvRow("Barcode (EAN/UPC)", product.barcode || product.identity?.barcode || "Not provided");

  // 3. Information Source
  doc.sectionHeading("3", "Information Source");
  doc.kvRow("Primary Source", product.source || verification.source || "manual");

  // 4. OCR & Verification Status
  doc.sectionHeading("4", "OCR & Verification Status");
  doc.kvRow("Verification Status", verification.status || "manual_input");
  doc.kvRow("User Confirmed", verification.verified ? "Yes (reviewed by user)" : "No (unverified)");
  if (typeof verification.confidence === "number") {
    doc.kvRow("OCR Confidence", `${verification.confidence}% (${verification.confidenceLevel || "N/A"})`);
  }

  // 5. Extracted Ingredient Declaration
  doc.sectionHeading("5", "Extracted Ingredient Declaration");
  const rawIng = product.ingredients?.rawText || analysis.rawText || "";
  if (rawIng.trim()) {
    doc.paragraph(rawIng);
    if (intel.parsedLabel?.ingredientCount) {
      doc.paragraph(
        `Parsed count: ${intel.parsedLabel.ingredientCount} items. Order reflects packaging sequence only; quantities are not inferred.`,
        { size: 7.8, color: [0.42, 0.48, 0.56] }
      );
    }
  } else {
    doc.paragraph("No ingredient declaration provided.");
  }

  // 6. Declared Nutritional Information
  doc.sectionHeading("6", "Declared Nutritional Information");
  const breakdown = Array.isArray(nutritionAnalysis.breakdown) ? nutritionAnalysis.breakdown : [];
  if (breakdown.length > 0) {
    const cols = [
      { label: "Nutrient", width: 150 },
      { label: `Per ${nutritionAnalysis.basis || "base"}`, width: 110 },
      { label: "Per Serving", width: 110 },
      { label: "% FSSAI RDA", width: 130 },
    ];
    doc.tableHeader(cols);
    for (const row of breakdown) {
      const baseStr = row.value !== null && row.value !== undefined ? `${row.value} ${row.unit}` : "Not declared";
      const srvStr = row.perServing !== null && row.perServing !== undefined ? `${row.perServing} ${row.perServingUnit}` : "N/A";
      const rdaStr = row.drvPercent !== null && row.drvPercent !== undefined ? `${row.drvPercent}%` : "-";
      doc.tableRow(cols, [row.label, baseStr, srvStr, rdaStr]);
    }
  } else {
    doc.paragraph("No declared nutrition facts were provided or verified. Missing fields are never assumed to be zero.");
  }

  // 7. Nutrition Analysis (Chart + Reference Standard)
  doc.sectionHeading("7", "Nutrition Analysis");
  if (nutritionAnalysis.available) {
    doc.paragraph(
      `Reference Standard: ${nutritionAnalysis.referenceStandard?.standard || "India FSSAI 2020"}.`
    );
    const macroRows = breakdown
      .filter((r) => ["carbohydrates", "totalFat", "saturatedFat", "totalSugars", "protein"].includes(r.key))
      .map((r) => ({
        label: r.label,
        value: typeof r.value === "number" ? r.value : null,
        unit: r.unit,
        color:
          r.key === "protein"
            ? [0.02, 0.59, 0.41]
            : r.key === "saturatedFat"
            ? [0.88, 0.11, 0.28]
            : [0.85, 0.47, 0.02],
      }));
    doc.barChart(macroRows);
    if (nutritionAnalysis.highlights?.length > 0) {
      doc.paragraph(`Highlights: ${nutritionAnalysis.highlights.join("; ")}.`);
    }
  } else {
    doc.paragraph("Nutrition analysis unavailable because no nutrition facts were declared.");
  }

  // 8. Detected Additives
  doc.sectionHeading("8", "Detected Additives");
  const additives = analysis.flaggedAdditives || [];
  if (additives.length > 0) {
    const cols = [
      { label: "Code", width: 95 },
      { label: "Additive Name", width: 175 },
      { label: "Category / Purpose", width: 165 },
      { label: "Risk", width: 70 },
    ];
    doc.tableHeader(cols);
    for (const a of additives) {
      doc.tableRow(cols, [a.code, a.name, a.category, a.riskLevel || "-"]);
    }
  } else {
    doc.paragraph("No flagged additives detected against the curated ruleset.");
  }

  // 9. Declared Allergens
  doc.sectionHeading("9", "Declared Allergens");
  const allergens = intel.allergens || {};
  if (allergens.declared?.length > 0) {
    doc.paragraph(
      `Explicitly declared: ${allergens.declared.map((a) => `${a.name} ("${a.matchedTerm}")`).join(", ")}.`
    );
  } else {
    doc.paragraph("Explicitly declared: None matched in text.");
  }
  if (allergens.possibleIngredientMatches?.length > 0) {
    doc.paragraph(
      `Possible ingredient matches: ${allergens.possibleIngredientMatches
        .map((a) => `${a.name} ("${a.matchedTerm}")`)
        .join(", ")}.`
    );
  }
  doc.paragraph(
    "Caution: Non-detection of an allergen does NOT guarantee a product is allergen-free. Always verify the physical pack.",
    { size: 7.8, color: [0.57, 0.25, 0.05] }
  );

  // 10. Hidden Sugar Findings
  doc.sectionHeading("10", "Hidden Sugar Findings");
  const sugars = intel.sugarSources || analysis.hiddenSugars || {};
  if (sugars.detectedSugars?.length > 0) {
    for (const s of sugars.detectedSugars) {
      doc.paragraph(
        `* ${s.canonicalName} (matched: "${s.matchedAlias}") - ${s.whyCategorized || s.risk}`,
        { size: 8.2 }
      );
    }
  } else {
    doc.paragraph("No caloric sugar sources or hidden sugar aliases detected in declared text.");
  }
  doc.paragraph(
    "Note: Ingredient presence does not reveal exact sugar quantities. Check Total and Added Sugars in Nutrition Facts.",
    { size: 7.8, color: [0.42, 0.48, 0.56] }
  );

  // 11. Processing Indicators
  doc.sectionHeading("11", "Processing Indicators");
  const proc = intel.processingIndicator || analysis.novaGroup || {};
  doc.kvRow("Automated Indication", proc.title || "Unavailable");
  doc.kvRow(
    "Evidence Strength",
    proc.evidenceStrength ? `${proc.evidenceStrength}${proc.isProvisional ? " (Provisional)" : ""}` : "Not assessed"
  );
  if (proc.novaTriggers?.length > 0) {
    doc.paragraph(`Supporting markers: ${proc.novaTriggers.join(", ")}.`);
  }
  if (proc.reliabilityNotes?.length > 0) {
    for (const note of proc.reliabilityNotes) {
      doc.paragraph(`* ${note}`, { size: 7.8, color: [0.57, 0.25, 0.05] });
    }
  }

  // 12. Regulatory Findings
  doc.sectionHeading("12", "Regulatory Findings");
  doc.kvRow("Overall Status Label", euCompliance.statusLabel || "Insufficient information to determine status");
  doc.kvRow("Summary", euCompliance.summary || "No findings recorded.");
  const findings = euCompliance.regulatoryFindings || [];
  if (findings.length > 0) {
    for (const f of findings.slice(0, 24)) {
      doc.ensureSpace(26);
      doc.paragraph(
        `[${f.jurisdiction}] ${f.ruleName} (${f.ruleCode}) - ${f.statusLabel}. Ref: ${f.regulationReference || "Requires verification"}.${
          f.maxPermittedLevel ? ` Limit: ${f.maxPermittedLevel}.` : ""
        }`,
        { size: 7.9 }
      );
    }
    if (findings.length > 24) {
      doc.paragraph(`(${findings.length - 24} additional jurisdiction finding(s) omitted for brevity.)`, {
        size: 7.6,
        color: [0.42, 0.48, 0.56],
      });
    }
  }

  // 13. Relevant References & Source URLs
  doc.sectionHeading("13", "Relevant References & Source URLs");
  const refs = new Map();
  for (const f of findings) {
    if (f.regulationReference || f.officialUrl) {
      const key = `${f.jurisdiction}|${f.regulationReference}`;
      if (!refs.has(key)) {
        refs.set(key, {
          jurisdiction: f.jurisdiction,
          citation: f.regulationReference || "Citation pending verification",
          url: f.officialUrl || "URL not recorded",
          unverified: f.requiresManualVerification,
        });
      }
    }
  }
  if (refs.size > 0) {
    for (const r of refs.values()) {
      doc.paragraph(
        `* ${r.jurisdiction}: ${r.citation} (${r.url})${r.unverified ? " [Requires manual verification]" : ""}`,
        { size: 7.8 }
      );
    }
  } else {
    doc.paragraph("No regulatory references were triggered by the declared ingredient text.");
  }

  // 14. Limitations & Disclaimers
  doc.sectionHeading("14", "Limitations & Disclaimers");
  doc.paragraph(
    "This report evaluates declared packaged-food label information only. It does NOT verify actual chemical composition, additive concentrations (mg/kg), laboratory pesticide/heavy-metal thresholds, or undeclared cross-contact allergens. An ingredient declaration alone cannot establish complete legal compliance, and regulatory entries marked [Requires manual verification] must be checked against the latest official FSSAI, EUR-Lex/EFSA, or US FDA gazettes. This output does not constitute legal or medical advice."
  );

  return doc.buildBuffer();
}

module.exports = {
  generateAuditReportPdf,
};
