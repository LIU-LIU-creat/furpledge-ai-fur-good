# FurPledge: Every Pet Photo Funds a Rescue

FurPledge turns daily pet-photo challenges into brand-funded rescue support. A lone **Donate Now** button gives visitors little reason to give or return. Most rescuers are individuals paying for food and veterinary care themselves, and cloud AI can consume the funds it raises. Here, pet owners participate for free: each approved photo releases a sponsor contribution, trained models direct money toward overlooked animals, and rescuers get fundraising tools. All inference runs in the browser.

FurPledge targets the Main Track and three category awards: streaks, guardian points and share cards encourage repeat use and sharing (**Community Engagement**); brands can optionally subscribe to a premium dashboard (**Premium Feature**); static hosting needs no paid APIs (**Budget Deployment**).

> **Synthetic Demo Data / Simulated Transactions.** All demo pets, rescuers, shelters, sponsors, donors and transactions are fictional.

## Money flow

The proposed production system has three payers:

1. **Brand sponsors** prefund a pool held by PetFinder.my. Each approved check-in releases a fixed contribution (default RM 2.50), within the campaign budget.
2. **Individual donors** may make directed micro-donations to a chosen animal, for example RM 25 for a week of food, RM 45 for basic vaccination or RM 120 for sterilization, using cards, online banking or e-wallets.
3. **Brands opting into Pro** pay PetFinder.my separately for the premium dashboard and ESG reporting. Pro pricing is undecided and excluded below.

PetFinder.my would pay these funds digitally to the shelter or independent rescuer caring for each animal. Within each pet, money fills medical, food, vaccine, deworming and sterilization needs, in that order; excess redistributes to other pets.

In the demo, sponsor prefunding and settlement, allocations, micro-donations, Pro billing and payouts are simulated; itemized entries are stored in the browser.

## Data Science & Modeling (30%)

Models were trained on official PetFinder.my starter data; results are out-of-fold.

**Long-stay risk.** On 14,993 Adoption Prediction listings from 5,595 rescuers, we predict whether a pet remains unadopted after 100 days (AdoptionSpeed = 4; base rate 28.0%). Five-fold GroupKFold by RescuerID prevents leakage across listings from the same rescuer. Fold AUCs range from 0.727 to 0.769. The deployed compact LightGBM uses 19 form-enterable features and exports to 368 KB JSON; a browser prediction takes about 0.01 ms.

| Model | ROC-AUC | PR-AUC | Brier |
|---|---:|---:|---:|
| L2 logistic (structured) | 0.727 | 0.506 | 0.1748 |
| LightGBM, including Google sentiment | 0.748 | 0.533 | 0.1695 |
| **LightGBM compact (deployed, Kaggle V3)** | **0.749** | **0.527** | **0.1697** |

The top 20% of listings have a 56.3% long-stay rate (**2.01× lift** on Kaggle Version 3; 2.03× locally). Mean predictions are close for dogs and cats, but injured or sick pets are under-predicted (33.6% vs. 35.9% observed), and AUC drops to 0.690 for ages 5–24 months. Nested Platt scaling did not improve Brier score and was not applied. A separate waiting-time estimate has MAE 37.1 days versus 41.0 for the mean.

The Care Burden Score combines predicted risk with health, age, unfunded medical costs, missing preventive care and low photo visibility; care weights are design assumptions, not fitted values. The pool is split proportionally to burden^1.35, giving greater weight to animals with higher care burdens.

**Photo appeal and composition.** On 9,912 Pawpularity photos, five-fold cross-validation evaluates a frozen MobileNetV3-Small with ridge regression and linear heads for 12 composition labels. The fp16 ONNX model is 5.15 MB and runs in 10–18 ms per image in the browser.

| Model | RMSE | MAE | Spearman |
|---|---:|---:|---:|
| Mean baseline | 20.59 | 15.43 | -0.013 |
| v1 heuristic (calibrated) | 20.57 | 15.42 | 0.039 |
| Handcrafted-feature GBDT | 20.57 | 15.42 | 0.069 |
| **MobileNetV3 ridge (deployed)** | **19.28** | **14.38** | **0.298** |

The RMSE reduction over the heuristic has a 95% bootstrap interval of 1.12–1.48. Mean AUC over 12 labels is 0.845 versus 0.740 for handcrafted features. Pawpularity is noisy, predictions shrink toward the mean, and the rare Action label is weakest (AUC 0.654), so photo scores serve as guidance. The cat/dog probability is informational only.

**Licensing & Commercial-Clean Mode.** The default backbone (`timm/mobilenetv3_small_100.lamb_in1k`, Apache-2.0) was pretrained on ImageNet-1k (non-commercial research terms). To eliminate any licensing ambiguity, the live app ships an in-UI **Commercial-Clean Mode (Starter Data Only)** toggle backed by a 20 KB browser-reproducible handcrafted model (`photo_handcrafted_model.json`, 105 features, zero external weights, Python-vs-Chrome max diff `6.0e-13`; 5-fold CV RMSE 20.52, MAE 15.38, Spearman 0.075, 12-label mean AUC 0.737). While weaker than MobileNetV3 on Pawpularity RMSE (20.52 vs. 19.28), it gives shelters an instant, 100% competition-data-only commercial option.

Both models reflect historical correlations, not causal effects of funding. The accompanying Kaggle Notebook reproduces training, validation and export with a fixed seed; the same exported weights run in the demo.

## Impact & Viability (30%)

Brands buy verified engagement and traceable impact, gaining exposure and ESG reporting without paying for rejected submissions. Rescuers receive funding without having to organize every appeal themselves. Brands set budget caps, payment per approved check-in and daily limits; blocked submissions release nothing. Their dashboard shows the verification funnel and beneficiaries, and exports JSON or Markdown ESG reports attributing funds to pets and care items.

**Abuse prevention.** Duplicate detection uses 64-bit dHash and 256-bit block hashes, including mirror and 15% centre-crop comparisons. Of 800 real photos, 400 calibrated thresholds and 400 formed the test set (79,800 negative pairs). Held-out mean TPR rose from 74.2% (v1) to **99.9%**, with **FPR 0.006%**. Detection for 10%, 15% and 20% centre crops is 99.8%, 100% and 99.5%; the 15% case matches the comparison crop exactly. Rotations, screenshots and off-centre crops are untested. The app also blocks low-quality or off-challenge photos, caps approved check-ins at three per device daily by default, and stops when budget runs out.

**Transparency.** Contributions, allocations and donations enter a public SHA-256 hash-chain ledger, which supports verification, a tamper demonstration and JSON export.

**Production path.** Current controls are client-side. Production would move shared state, deduplication, budgets and per-account rate limits to Cloudflare Workers and D1, anchoring ledger heads server-side and sending suspicious activity to human review. A payment gateway would collect funds and pay verified recipients. Testing would begin with friends and our own community, followed by a controlled pilot through PetFinder.my.

## Functionality & User Experience (20%)

Judges can test five pages with new inputs:

- **Daily Challenge:** upload any photo or choose a CC0 sample, view scores and download a share card.
- **Care Burden:** inspect each animal's score breakdown, add a new pet for live risk and allocation updates, or make a directed micro-donation.
- **Public Ledger:** trace money from sponsor or donor to a specific pet and care item.
- **Rescuer Toolkit:** upload a listing photo for an appeal prediction, all 12 composition labels and shooting advice. Template-based stories, WhatsApp messages and social posts are generated in English, Bahasa Melayu and Chinese, without paid language-model APIs.
- **Sponsor & Costs:** adjust campaign rules, export reports and change cost assumptions.

Photos are analysed locally and never leave the visitor's device. Uploading an unsupported file shows a readable error. The static build works at a domain root or under a project sub-path.

## Operating Cost & Margin (10%)

Monthly estimates from the app's editable calculator assume 25% of monthly active users (MAU) complete eight approved check-ins each, plus RM 0.40 of micro-donations per MAU. These are planning assumptions, not measured behaviour. Conversion assumes RM 4.40 per USD.

| Scenario | Bandwidth | Hosting + inference | Simulated funds raised | Net retention |
|---|---:|---:|---:|---:|
| **1,000 MAU, free hosting** | 11.2 GB | **$0 + $0** | **RM 5,400** | **100%** |
| **1,000 MAU, paid fallback** | 11.2 GB | **$5 + $0** | **RM 5,400** | **99.59%** |
| 10,000 MAU, paid fallback | 112.3 GB | $5.98 + $0 | RM 54,000 | 99.95% |
| 50,000 MAU, paid fallback | 561.5 GB | $41.92 + $0 | RM 270,000 | 99.93% |

Cloudflare Pages or GitHub Pages hosting is $0 within free-tier limits, and browser inference is $0. Paid fallback assumes $5/month plus $0.08/GB beyond 100 GB. At 1,000 MAU, estimated funds comprise RM 5,000 sponsorship and RM 400 micro-donations; the paid fallback (RM 22) leaves RM 5,378. Bandwidth includes a cached ~10 MB initial model and runtime download.

Excluded: payment processing fees, domain registration, human moderation, and future server costs. Sponsorship is limited by prepaid budgets. Actual participation and donation conversion remain unmeasured. If fewer users participate, sponsorship falls proportionally, while hosting and inference remain free on the default tier.

## Open Source & Compliance

- Code: MIT. Documentation and this writeup: CC BY 4.0. Weights use open JSON and ONNX formats.
- No scraping or querying of PetFinder.my's live website, app or APIs; only official starter data and synthetic data were used. Demo photos are CC0; raw datasets are not distributed.
- This is a competition entry, not an official PetFinder.my service.

**Live Demo:** https://liu-liu-creat.github.io/furpledge-ai-fur-good/  
**GitHub:** https://github.com/LIU-LIU-creat/furpledge-ai-fur-good  
**Public Kaggle Notebook:** https://www.kaggle.com/code/tengjunliu2026/furpledge-low-cost-on-device-ai-fundraising-model  
**YouTube video:** https://youtu.be/f688PP-cl-w
