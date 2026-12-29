# FurPledge · 毛孩守护约定

**Daily pet photo challenges, funded by brand sponsors, allocated by an explainable care-burden score, and recorded on a hash-chained public ledger.**

FurPledge is a competition prototype for Kaggle [PetFinder.my - AI Fur Good](https://www.kaggle.com/competitions/petfinder-ai-fur-good). It is **not an official PetFinder.my service**.

> **Synthetic Demo Data / Simulated Transactions.** Every pet, rescuer, shelter, sponsor, donor and payment in this demo is fictional and was created for the prototype. No real shelter, donation or transaction is represented.

## What the prototype does

| Page | What a judge can try |
|---|---|
| **Daily Challenge** | Pick one of four challenge themes, upload any photo or click one of five CC0 sample photos. The browser runs the trained ONNX photo model, computes a dHash and a 256-bit block hash, and measures sharpness, exposure and contrast, then shows a score per item and a decision. Duplicates (including mirrored, resized, recompressed and cropped copies), low-quality or tiny images, poor challenge fit, the daily cap and an exhausted budget are blocked and written to the anti-abuse log. An approved check-in unlocks a simulated brand contribution (default RM 2.50), updates the streak and guardian points, and produces a downloadable share card plus share text. |
| **Care Burden** | Eight synthetic pets waiting for adoption, ranked by an explainable Care Burden Score with each feature's point contribution. Shows how the next RM 10 of the pool would be split. Judges can add a new pet and optionally upload its photo; the trained long-stay model updates its risk, score, expected wait and recommended goal live, and it joins the allocation pool. Directed micro-donations (1 week of food RM 25, basic vaccination RM 45, sterilization RM 120, etc.) are simulated. |
| **Public Ledger** | Every sponsor contribution, burden-weighted allocation and directed micro-donation is appended to a SHA-256 hash chain in `localStorage`. Includes one-click chain verification, a tamper demo, ledger JSON export, reset, and the money flow from sponsor or donor to rule to pet and care item to remaining gap. |
| **Rescuer Toolkit** | Photo diagnosis for any uploaded listing photo, with the trained model's Pawpularity prediction and all 12 composition labels, plus shooting advice. Generates a fundraising story, a WhatsApp message and a social post in English, Bahasa Melayu and 中文 from the pet profile, each with one-click copy. |
| **Sponsor & Costs** | Premium-style brand portal: budget cap, contribution per verified check-in, daily cap, minimum quality and duplicate threshold; verification funnel, cost per approved check-in, beneficiary count; ESG report export as JSON or Markdown. Unit-economics calculator for 1,000 / 10,000 / 50,000 MAU comparing hosting plus inference cost with simulated funds raised and net retention. |

## Architecture

- **Frontend:** Vite + React + TypeScript + Tailwind CSS. The production build is static files only (`app/dist`).
- **No backend, no paid APIs.** The only runtime requests fetch the app's own static model files. Photos are analysed in the browser and never uploaded.
- **State:** `localStorage` key `furpledge.v2.state` (pets, ledger, check log, approved hashes, sponsor settings, streak).
- **Routing:** hash routes (`#/challenge`, `#/allocation`, `#/ledger`, `#/toolkit`, `#/sponsor`), so no server rewrite rules are needed.
- **Relative asset base** (`base: './'`), so the same build works at a domain root (Cloudflare Pages) or under a sub-path (GitHub Pages project site).
- **Models:** the long-stay trees are bundled as JSON; the photo ONNX model and onnxruntime-web are loaded lazily on the first photo.

```
notebooks/furpledge_modeling.ipynb   executed, self-contained Kaggle notebook
modeling/
  furpledge_pipeline.py              same code as the notebook
  build_notebook.py                  rebuilds (and with --run executes) the notebook
  metrics_summary.json, MODEL_REPORT.md, figures/, exports/
app/
  public/models/photo_model.onnx     photo model weights
  public/samples/                    CC0 demo photos + CREDITS.md
  src/
    data/longstay_model.json         long-stay trees
    data/model_metrics.json          validation metrics and calibrated thresholds
    data/seed.ts                     synthetic pets, needs, default sponsor settings
    lib/longstay.ts                  long-stay inference
    lib/photoModel.ts                ONNX photo inference
    lib/pixels.ts                    deterministic resize and hashes (matches Python)
    lib/vision.ts                    pixel metrics and challenge scoring
    lib/burden.ts                    Care Burden Score and allocation
    lib/ledger.ts, store.ts, copy.ts, card.ts, samples.ts
    components/ModelCard.tsx         model provenance and metrics in the UI
    pages/                           the five pages
```

## Models

Full results: [modeling/MODEL_REPORT.md](modeling/MODEL_REPORT.md).

| Component | Validation | Result |
|---|---|---|
| Long-stay risk (LightGBM, AdoptionSpeed = 4) | 5-fold GroupKFold by RescuerID, 14993 listings | ROC-AUC 0.747, PR-AUC 0.530, Brier 0.1697, top-20% lift 2.03× |
| Photo appeal + 12 composition labels (MobileNetV3-Small + linear heads) | 5-fold CV, 9912 photos | RMSE 19.28, Spearman 0.298 (v1 heuristic 20.57 / -0.041); mean label AUC 0.845 |
| Duplicate filter | Held-out 400 photos, 79800 negative pairs | Mean TPR 99.9% at FPR 0.006% |

To reproduce, open `notebooks/furpledge_modeling.ipynb` on Kaggle with the competition data attached, or locally with the data unzipped into `data/`. Copy `modeling/exports/longstay_model.json` and `model_metrics.json` to `app/src/data/` and `photo_model.onnx` to `app/public/models/`.

### Care Burden Score

Additive and capped at 100: long-stay risk (max 30) + health (18) + age vulnerability (12) + unfunded medical cost (16) + sterilization gap (8) + vaccination/deworming gap (6) + photo visibility penalty (10). The long-stay term scales with the percentile of the trained model's risk. **The other weights are care-cost design assumptions, not fitted coefficients.** Pool funds are split in proportion to burden^1.35, and money a fully funded pet cannot absorb is redistributed. Within a pet, funds fill medical, food, vaccine, deworming and sterilization needs in that order.

### Anti-abuse rules

1. Duplicate (calibrated on real photos): dHash distance ≤ 8; or block-hash distance ≤ 24 with dHash distance ≤ 16; or the crop branch with dHash ≤ 15 and block hash ≤ 48. Mirrored copies are compared too.
2. Low quality: shorter side < 200 px, or overall quality below the minimum (default 55). Overall quality blends measured sharpness, exposure and contrast with the model's appeal and composition predictions.
3. Challenge fit below 35.
4. Daily cap of approved check-ins per device (default 3).
5. Campaign budget exhausted.

These are client-side demo controls. A production system would also need server-side rate limits and a review queue.

## Run locally

Requires Node.js 20.19+ or 22+ (built with Node 24).

```bash
cd app
npm install
npm run dev        # http://localhost:5173
npm run build      # type-check + production build into app/dist
npm run preview    # serve app/dist locally
```

## Deploy (static, free tier)

- **Cloudflare Pages:** build command `npm run build`, output directory `dist`, root directory `app`. Security, CORS, content-type and caching headers are defined in `app/public/_headers` and copied into the build.
- **GitHub Pages:** in the repository settings, set **Pages → Build and deployment → Source** to **GitHub Actions**. The workflow `.github/workflows/deploy-pages.yml` builds and publishes `app/dist` on every push to `main`, and can also be run manually. Relative paths work under `/<repo>/`.

## Compliance

- PetFinder.my's live website, app and APIs were **not** scraped, crawled or queried. No live listing data is included.
- All demo pets, rescuers, sponsors and transactions are synthetic and labelled **Synthetic Demo Data / Simulated Transactions**. Demo photos are CC0 images (see `app/public/samples/CREDITS.md`). Raw starter data stays in the git-ignored `data/` folder; only trained weights and aggregate metrics ship with the app.
- Runtime dependencies: React, React DOM and onnxruntime-web (MIT). Photo backbone: `timm/mobilenetv3_small_100.lamb_in1k` (Apache-2.0; originally trained on ImageNet-1k). Build tooling: Vite, Tailwind CSS, TypeScript (MIT / Apache-2.0). No paid API is called.
- Code is MIT licensed (see `LICENSE`). Documentation is intended to be released under CC BY 4.0.

## Next steps

1. Deploy `app/dist` and publish the repository and notebook.
2. Write the ≤1,500-word writeup and record the ≤3-minute demo video.
