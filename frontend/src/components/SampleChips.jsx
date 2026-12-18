const DEMO_SAMPLES = [
  {
    id: "drink-mix",
    label: "Instant Drink (E171)",
    text: "Sugar, Acidity Regulators (INS 330), Fruit Powder (1%), Colours (INS 171, INS 110, INS 102), Maltodextrin, Stabilizer (INS 466), Artificial Sweetener (INS 955)",
  },
  {
    id: "cookies",
    label: "Cream Cookies (Shellac)",
    text: "Refined Wheat Flour (Maida), Sugar (34%), Refined Palmolein Oil, Invert Sugar Syrup, Liquid Glucose, Cocoa Solids, Raising Agents, Emulsifiers (INS 322, INS 471), Glazing Agent (INS 904)",
  },
  {
    id: "namkeen",
    label: "Potato Chips (TBHQ)",
    text: "Potatoes (44%), Edible Vegetable Oil (Palmolein), Gram Pulse Flour, Iodised Salt, Spices, Acidity Regulator (INS 330), Antioxidant (INS 319 - TBHQ)",
  },
  {
    id: "bakery-bread",
    label: "Commercial Bread (Bromate)",
    text: "Refined Wheat Flour (Maida), Water, Baker's Yeast, Sugar, Vegetable Fat, Potassium Bromate (INS 924), Dough Conditioner (INS 920 - L-Cysteine), Preservative (INS 282)",
  },
];

export default function SampleChips({ currentText, onSelectSample }) {
  return (
    <div className="presets-inline-bar">
      <span className="preset-bar-label">Try Sample:</span>
      <div className="presets-chip-list">
        {DEMO_SAMPLES.map((sample) => {
          const isActive = currentText.trim() === sample.text.trim();
          return (
            <button
              key={sample.id}
              type="button"
              className={`sample-chip-btn ${isActive ? "active" : ""}`}
              onClick={() => onSelectSample(sample.text)}
            >
              {sample.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
