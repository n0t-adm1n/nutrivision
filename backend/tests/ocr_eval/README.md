# Real-Image OCR Evaluation Dataset (Instructions)

This directory holds the manual ground-truth benchmark for evaluating Tesseract.js OCR and label parsing on **30–50 real packaged food label images**.

No images are committed yet, so no real-image OCR accuracy figures are claimed until this dataset is collected and evaluated.

## How to Run
1. Place JPEG/PNG/WebP photos of real packaged food labels inside `backend/tests/ocr_eval/images/`.
2. Create `backend/tests/ocr_eval/manifest.json` using the schema below:

```json
[
  {
    "imageFile": "sample_chips_01.jpg",
    "groundTruth": {
      "ingredientsText": "Potatoes, Edible Vegetable Oil (Palmolein), Iodized Salt, Antioxidant (INS 319)",
      "servingSize": "30 g",
      "nutrition": {
        "energy": { "value": 554, "unit": "kcal" },
        "totalFat": { "value": 35.5, "unit": "g" },
        "saturatedFat": { "value": 14, "unit": "g" },
        "transFat": { "value": 0.1, "unit": "g" },
        "carbohydrates": { "value": 51.7, "unit": "g" },
        "totalSugars": { "value": 2.6, "unit": "g" },
        "addedSugars": { "value": 0.5, "unit": "g" },
        "protein": { "value": 7, "unit": "g" },
        "sodium": { "value": 204, "unit": "mg" }
      }
    }
  }
]
```

3. Run:
```bash
node backend/tests/ocrEvaluationHarness.js
```

Note: Leave any undeclared field omitted (or omit `addedSugars` if not printed on the pack) so it is not penalized as zero.
