import {
  ShieldAlert,
  ShieldCheck,
  AlertTriangle,
  LeafIcon,
  FactoryIcon,
  CheckCircle2,
  SugarIcon,
} from "./Icons";

function TriggerChips({ items }) {
  if (!items || items.length === 0) return null;
  return (
    <div className="card-trigger-line">
      <div className="trigger-chips-flex">
        {items.map((item, idx) => (
          <span key={idx} className="trigger-pill">
            {item}
          </span>
        ))}
      </div>
    </div>
  );
}

export default function ConsumerSummary({ analysis }) {
  if (!analysis) return null;

  const {
    flaggedAdditives,
    hiddenSugars,
    vegBlindspots,
    novaGroup,
    novaTriggers = [],
    sugarTriggers = [],
    vegBlindspotTriggers = [],
    restrictedAdditives = [],
  } = analysis;

  const bannedItems = flaggedAdditives.filter(
    (a) => a.euStatus === "BANNED" || a.classification === "EU_BANNED"
  );
  const warningDyes = flaggedAdditives.filter(
    (a) => a.classification === "ANNEX_V_DYE" && a.euWarningRequired
  );

  return (
    <div className="summary-section">
      <div className="bento-grid">
        {/* 1. EU Safety Status */}
        <div className="bento-card">
          <div className="bento-card-header">
            <div className="bento-icon-wrapper">
              {bannedItems.length > 0 ? (
                <ShieldAlert className="bento-icon red" />
              ) : restrictedAdditives.length > 0 ? (
                <AlertTriangle className="bento-icon amber" />
              ) : (
                <ShieldCheck className="bento-icon emerald" />
              )}
            </div>
            <span className="bento-category">EU Market Authorization</span>
            <span className={`bento-status-tag ${bannedItems.length > 0 ? "tag-red" : restrictedAdditives.length > 0 ? "tag-amber" : "tag-emerald"}`}>
              {bannedItems.length > 0 ? "Banned in EU" : restrictedAdditives.length > 0 ? "Category-Restricted" : "EU Approved"}
            </span>
          </div>
          <div className="bento-body">
            {bannedItems.length > 0 ? (
              <p>
                Contains <strong>{bannedItems.map((b) => b.name).join(", ")}</strong>, prohibited in EU foods under Regulation (EU) 2022/63.
              </p>
            ) : restrictedAdditives.length > 0 ? (
              <p>
                Contains <strong>{restrictedAdditives.map((b) => b.name).join(", ")}</strong>, dosage-capped by category under Reg. (EC) 1333/2008.
              </p>
            ) : (
              <p>No EU-banned food additives or whitening pigments detected.</p>
            )}
            <TriggerChips
              items={[...bannedItems, ...restrictedAdditives].map(
                (item) => item.matchedSnippet || item.code
              )}
            />
          </div>
        </div>

        {/* 2. Child Hyperactivity Warnings */}
        <div className="bento-card">
          <div className="bento-card-header">
            <div className="bento-icon-wrapper">
              {warningDyes.length > 0 ? (
                <AlertTriangle className="bento-icon amber" />
              ) : (
                <CheckCircle2 className="bento-icon emerald" />
              )}
            </div>
            <span className="bento-category">Child Attention &amp; Hyperactivity</span>
            <span className={`bento-status-tag ${warningDyes.length > 0 ? "tag-amber" : "tag-emerald"}`}>
              {warningDyes.length > 0 ? "Warning Required" : "No Warning Dyes"}
            </span>
          </div>
          <div className="bento-body">
            {warningDyes.length > 0 ? (
              <p>
                Contains <strong>{warningDyes.map((d) => d.name).join(", ")}</strong> — EU labels require an Annex V child attention warning.
              </p>
            ) : (
              <p>Free of Southampton azo dyes requiring EU child attention warnings.</p>
            )}
            <TriggerChips items={warningDyes.map((d) => d.matchedSnippet || d.code)} />
          </div>
        </div>

        {/* 3. Sugar Splitting & Sweeteners */}
        <div className="bento-card">
          <div className="bento-card-header">
            <div className="bento-icon-wrapper">
              <SugarIcon className={`bento-icon ${hiddenSugars.sugarSplittingDetected ? "amber" : "neutral"}`} />
            </div>
            <span className="bento-category">Sugar Engineering &amp; Sweeteners</span>
            <span className={`bento-status-tag ${hiddenSugars.sugarSplittingDetected ? "tag-amber" : hiddenSugars.detectedCount > 0 ? "tag-neutral" : "tag-emerald"}`}>
              {hiddenSugars.sugarSplittingDetected ? "Sugar Splitting" : hiddenSugars.detectedCount > 0 ? `${hiddenSugars.detectedCount} Sugar Source${hiddenSugars.detectedCount === 1 ? "" : "s"}` : "No Added Sugar"}
            </span>
          </div>
          <div className="bento-body">
            {hiddenSugars.sugarSplittingDetected ? (
              <p>
                Splits sweeteners across <strong>{hiddenSugars.detectedCount} sugar streams</strong>, pushing sugar lower in ingredient rank.
              </p>
            ) : hiddenSugars.detectedCount === 1 ? (
              <p>
                Contains <strong>{hiddenSugars.detectedSugars[0].canonicalName}</strong> as a declared sweetening ingredient.
              </p>
            ) : (
              <p>No added refined sugars or caloric syrup streams detected.</p>
            )}
            <TriggerChips items={sugarTriggers} />
          </div>
        </div>

        {/* 4. Vegetarian Dot Alert */}
        <div className="bento-card">
          <div className="bento-card-header">
            <div className="bento-icon-wrapper">
              <LeafIcon className={`bento-icon ${vegBlindspots.hasBlindspots ? "amber" : "emerald"}`} />
            </div>
            <span className="bento-category">Vegetarian Dot Transparency</span>
            <span className={`bento-status-tag ${vegBlindspots.hasBlindspots ? "tag-amber" : "tag-emerald"}`}>
              {vegBlindspots.hasBlindspots ? "Blindspot Alert" : "Veg Safe"}
            </span>
          </div>
          <div className="bento-body">
            {vegBlindspots.hasBlindspots ? (
              <p>
                Contains <strong>{vegBlindspots.blindspots.map((b) => b.name).join(", ")}</strong>, legally exempt from India&apos;s brown non-veg dot.
              </p>
            ) : (
              <p>No animal- or insect-derived glazes exempt from FSSAI non-veg labelling.</p>
            )}
            <TriggerChips items={vegBlindspotTriggers} />
          </div>
        </div>

        {/* 5. Food Processing Tier */}
        <div className="bento-card full-width">
          <div className="bento-card-header">
            <div className="bento-icon-wrapper">
              <FactoryIcon className={`bento-icon ${novaGroup.group === 4 ? "red" : "emerald"}`} />
            </div>
            <span className="bento-category">NOVA Industrial Processing Tier</span>
            <span className={`bento-status-tag ${novaGroup.group === 4 ? "tag-red" : "tag-emerald"}`}>
              NOVA Group {novaGroup.group} · {novaGroup.group === 4 ? "Ultra-Processed (UPF)" : "Whole / Culinary"}
            </span>
          </div>
          <div className="bento-body">
            <p>
              {novaGroup.group === 4 ? (
                <>Industrial ultra-processed formulation flagged by the following cosmetic/processing markers:</>
              ) : (
                <>Made primarily with whole or simple culinary ingredients without UPF markers.</>
              )}
            </p>
            <TriggerChips items={novaTriggers} />
          </div>
        </div>
      </div>
    </div>
  );
}
