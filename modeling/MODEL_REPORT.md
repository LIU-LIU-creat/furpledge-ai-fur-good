# FurPledge model report

Generated from `modeling/metrics_summary.json` (output of `notebooks/furpledge_modeling.ipynb`, seed 42).

## Data
- adoption_train_rows: 14993
- adoption_test_rows: 3972
- adoption_rescuers: 5595
- adoption_train_images: 58311
- adoption_train_sentiment: 14442
- pawpularity_train_rows: 9912
- pawpularity_train_images: 9912
- pawpularity_test_rows: 8

## A. Long-stay risk (AdoptionSpeed == 4)
GroupKFold(5) by RescuerID; n = 14993; base rate 28.0%.

| Model | ROC-AUC | PR-AUC | Brier | Top-20% rate | Top-20% lift |
|---|---:|---:|---:|---:|---:|
| prior | 0.462 | 0.264 | 0.2020 | 25.2% | 0.90× |
| L2 logistic (structured) | 0.727 | 0.506 | 0.1748 | 54.8% | 1.96× |
| LightGBM (structured) | 0.737 | 0.510 | 0.1725 | 55.8% | 1.99× |
| LightGBM (structured + photo count + text) | 0.747 | 0.532 | 0.1696 | 56.2% | 2.01× |
| LightGBM (+ Google sentiment) | 0.748 | 0.533 | 0.1695 | 57.0% | 2.04× |
| L2 logistic (deploy features) | 0.732 | 0.507 | 0.1740 | 55.3% | 1.98× |
| LightGBM compact (deploy features) | 0.747 | 0.530 | 0.1697 | 56.8% | 2.03× |

Deployed: LightGBM compact on 19 form-enterable features. Nested Platt scaling gave Brier 0.1698 and was not applied.
Per-fold AUC: 0.769, 0.727, 0.752, 0.752, 0.747.
Expected wait (compact multiclass model): MAE 37.1 days vs 41.0 for the mean; Spearman 0.380.

Feature importance (gain share): Age 28.2%, PhotoAmt 12.9%, BreedCode 11.6%, Sterilized 8.7%, CommonBreed 8.7%, Quantity 7.9%, LogAge 4.5%, MaturitySize 3.6%.

| Subgroup | n | Observed | Predicted | AUC |
|---|---:|---:|---:|---:|
| Dog | 8132 | 29.7% | 29.8% | 0.752 |
| Cat | 6861 | 26.0% | 26.1% | 0.739 |
| Age <= 4 mo | 9061 | 20.1% | 20.5% | 0.720 |
| Age 5-24 mo | 4391 | 41.1% | 40.8% | 0.690 |
| Age > 24 mo | 1541 | 37.4% | 36.4% | 0.743 |
| Injured/sick | 515 | 35.9% | 33.6% | 0.729 |
| Common breed | 11115 | 30.3% | 30.2% | 0.750 |
| Other breed | 3878 | 21.3% | 22.0% | 0.715 |
| <=1 photo | 3416 | 35.8% | 35.2% | 0.726 |
| >1 photo | 11577 | 25.7% | 26.0% | 0.748 |

## B. Photo appeal and composition
KFold(5, shuffle, seed 42); n = 9912. Backbone timm/mobilenetv3_small_100.lamb_in1k (Apache-2.0), input 160×160.

| Model | RMSE | MAE | Spearman |
|---|---:|---:|---:|
| mean baseline | 20.59 | 15.43 | -0.013 |
| v1 heuristic (calibrated) | 20.57 | 15.42 | 0.039 |
| handcrafted GBDT | 20.57 | 15.42 | 0.069 |
| MobileNetV3 ridge | 19.28 | 14.38 | 0.298 |
| MobileNetV3 + handcrafted ridge | 19.28 | 14.37 | 0.298 |

Raw v1 heuristic Spearman: -0.041. RMSE improvement over the calibrated heuristic, 95% bootstrap CI: 1.12–1.48.

| Label | Prevalence | AUC (MobileNetV3) | AP | AUC (handcrafted) |
|---|---:|---:|---:|---:|
| Subject Focus | 2.8% | 0.865 | 0.195 | 0.792 |
| Eyes | 77.3% | 0.731 | 0.891 | 0.609 |
| Face | 90.4% | 0.788 | 0.970 | 0.603 |
| Near | 86.2% | 0.921 | 0.984 | 0.782 |
| Action | 1.0% | 0.654 | 0.017 | 0.560 |
| Accessory | 6.8% | 0.803 | 0.340 | 0.709 |
| Group | 12.9% | 0.865 | 0.558 | 0.710 |
| Collage | 5.0% | 0.972 | 0.841 | 0.979 |
| Human | 16.6% | 0.927 | 0.799 | 0.796 |
| Occlusion | 17.2% | 0.909 | 0.722 | 0.782 |
| Info | 6.1% | 0.931 | 0.674 | 0.866 |
| Blur | 7.0% | 0.778 | 0.249 | 0.694 |

Mean label AUC 0.845 (handcrafted 0.740).

## C. Duplicate detection
800 photos; thresholds calibrated on 400 and tested on the other 400 (79800 negative pairs). Per-pair FPR cap 0.0002.
Deployed config: `{"dhash":8,"bhash":24,"gate":16,"cropDhash":15,"cropBhash":48,"cropPct":15}`.

| Attack | v1 (6/12/20) | calibrated | calibrated + crop-aware |
|---|---:|---:|---:|
| exact copy | 100.0% | 100.0% | 100.0% |
| horizontal mirror | 100.0% | 100.0% | 100.0% |
| center crop 10% | 13.5% | 97.8% | 99.8% |
| center crop 15% | 2.8% | 69.0% | 100.0% |
| center crop 20% | 0.3% | 29.8% | 99.5% |
| resize 320px | 100.0% | 100.0% | 100.0% |
| resize 512px | 100.0% | 100.0% | 100.0% |
| JPEG q60 | 100.0% | 100.0% | 100.0% |
| JPEG q40 | 100.0% | 100.0% | 100.0% |
| brightness +10% | 99.8% | 99.8% | 100.0% |
| brightness -10% | 100.0% | 100.0% | 100.0% |
| mean TPR | 74.2% | 90.6% | 99.9% |
| FPR | 0.000% | 0.024% | 0.006% |

The crop branch compares against a 15% centre crop, so the 15% crop attack matches it exactly; the 10% and 20% crops are the less favourable checks.
