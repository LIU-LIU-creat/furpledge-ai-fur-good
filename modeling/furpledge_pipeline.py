# %% [markdown]
# # FurPledge: models behind a low-cost pet-fundraising app
#
# This notebook trains and validates the three data-science components that run **inside the visitor's browser** in the FurPledge demo:
#
# | Component | Data | Role in the product |
# |---|---|---|
# | A. Long-stay risk | PetFinder Adoption Prediction (14,993 listings) | Drives the Care Burden Score that splits the sponsor pool |
# | B. Photo appeal & composition | PetFinder Pawpularity (9,912 photos) | Scores check-in photos and gives rescuers listing-photo feedback |
# | C. Duplicate-photo detection | Pawpularity photos + synthetic attack variants | Calibrates the anti-abuse duplicate filter |
#
# Everything is seeded. No data is scraped from PetFinder.my. Only trained weights and aggregate metrics are exported.

# %%
import os, io, json, glob, time, math, random, warnings, re
from pathlib import Path
from multiprocessing import get_context
import numpy as np
import pandas as pd
import matplotlib
import matplotlib.pyplot as plt
from PIL import Image, ImageOps, ImageEnhance
import lightgbm as lgb
import sklearn
from sklearn.model_selection import GroupKFold, KFold
from sklearn.linear_model import LogisticRegression, Ridge, LinearRegression
from sklearn.preprocessing import StandardScaler, OneHotEncoder
from sklearn.compose import ColumnTransformer
from sklearn.pipeline import make_pipeline
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.decomposition import TruncatedSVD
from sklearn.metrics import roc_auc_score, average_precision_score, brier_score_loss, roc_curve, log_loss
from sklearn.calibration import calibration_curve
from scipy.stats import spearmanr, wilcoxon

warnings.filterwarnings("ignore", category=FutureWarning)
warnings.filterwarnings("ignore", category=UserWarning)
SEED = 42
random.seed(SEED); np.random.seed(SEED)
N_JOBS = min(6, os.cpu_count() or 2)

def find_data_root():
    cands = [os.environ.get("FURPLEDGE_DATA", ""), "/kaggle/input/petfinder-ai-fur-good",
             "/kaggle/input/competitions/petfinder-ai-fur-good",
             "/workspace/bounty-kaggle-petfinder/data", "../data", "data"]
    cands += glob.glob("/kaggle/input/*") + glob.glob("/kaggle/input/*/*")
    for c in cands:
        if c and os.path.isdir(os.path.join(c, "petfinder-adoption-prediction")) and os.path.isdir(os.path.join(c, "petfinder-pawpularity-score")):
            return Path(c)
    raise FileNotFoundError("Attach the petfinder-ai-fur-good competition data.")

DATA = find_data_root()
ADP = DATA / "petfinder-adoption-prediction"
PAW = DATA / "petfinder-pawpularity-score"
LOCAL = Path("/workspace/bounty-kaggle-petfinder")
OUT = LOCAL / "modeling" if LOCAL.exists() and not os.path.exists("/kaggle/working") else Path("/kaggle/working/furpledge_out") if os.path.exists("/kaggle/working") else Path("furpledge_out")
FIG = OUT / "figures"; EXP = OUT / "exports"
FIG.mkdir(parents=True, exist_ok=True); EXP.mkdir(parents=True, exist_ok=True)

def savefig(name):
    plt.tight_layout(); plt.savefig(FIG / f"{name}.png", dpi=110); plt.show(); plt.close("all")

def logreg(C=1.0, **kw):
    return LogisticRegression(C=C, max_iter=2000, **kw)

print("data:", DATA, "| out:", OUT)
print("sklearn", sklearn.__version__, "lightgbm", lgb.__version__, "numpy", np.__version__)
SUMMARY = {"seed": SEED}

# %% [markdown]
# ## 0. Data inventory

# %%
adopt = pd.read_csv(ADP / "train" / "train.csv")
paw = pd.read_csv(PAW / "train.csv")
breeds = pd.read_csv(ADP / "breed_labels.csv")
colors = pd.read_csv(ADP / "color_labels.csv")
states = pd.read_csv(ADP / "state_labels.csv")
inv = {
    "adoption_train_rows": len(adopt),
    "adoption_test_rows": len(pd.read_csv(ADP / "test" / "test.csv")),
    "adoption_rescuers": int(adopt.RescuerID.nunique()),
    "adoption_train_images": len(os.listdir(ADP / "train_images")),
    "adoption_train_sentiment": len(os.listdir(ADP / "train_sentiment")),
    "pawpularity_train_rows": len(paw),
    "pawpularity_train_images": len(os.listdir(PAW / "train")),
    "pawpularity_test_rows": len(pd.read_csv(PAW / "test.csv")),
}
SUMMARY["inventory"] = inv
print(json.dumps(inv, indent=1))
print(adopt.AdoptionSpeed.value_counts().sort_index().rename("listings").to_frame().assign(share=lambda d: (d.listings / d.listings.sum()).round(3)))

# %% [markdown]
# ## A. Long-stay risk model
#
# Target: **AdoptionSpeed == 4** (still not adopted after 100 days).
# Validation: **5-fold GroupKFold on RescuerID**, so listings from one rescuer never appear on both sides of a split.
# RescuerID itself is never used as a feature.

# %%
y = (adopt.AdoptionSpeed == 4).astype(int).values
groups = adopt.RescuerID.values
folds = list(GroupKFold(n_splits=5).split(adopt, y, groups))
for tr, va in folds:
    assert not set(groups[tr]) & set(groups[va])
print("positive rate", round(y.mean(), 4), "fold sizes", [len(v) for _, v in folds])

breed_name = dict(zip(breeds.BreedID, breeds.BreedName))
COMMON = {307, 264, 265, 266}  # Mixed Breed and the three Domestic cats

def norm_breed(s):
    return re.sub(r"[^a-z]", "", str(s).lower())

# Compact breed vocabulary: the 15 most frequent breeds per species (label table, no listing rows).
breed_vocab = {}
for t in (1, 2):
    top = adopt.loc[adopt.Type == t, "Breed1"].value_counts().index[:15]
    for b in top:
        if b in breed_name and b not in breed_vocab:
            breed_vocab[int(b)] = len(breed_vocab) + 1

def base_features(df):
    X = pd.DataFrame(index=df.index)
    X["Type"] = df.Type
    X["Age"] = df.Age.clip(0, 255)
    X["LogAge"] = np.log1p(X.Age)
    X["BreedCode"] = df.Breed1.map(breed_vocab).fillna(0)
    X["CommonBreed"] = df.Breed1.isin(COMMON).astype(int)
    for c in ["Gender", "Color1", "MaturitySize", "FurLength", "Vaccinated", "Dewormed", "Sterilized", "Health", "Quantity"]:
        X[c] = df[c]
    X["Fee"] = df.Fee
    X["LogFee"] = np.log1p(df.Fee)
    X["CareCount"] = (df.Vaccinated == 1).astype(int) + (df.Dewormed == 1).astype(int) + (df.Sterilized == 1).astype(int)
    nm = df.Name.fillna("").astype(str).str.strip().str.lower()
    X["HasName"] = ((nm.str.len() > 0) & ~nm.isin(["no name", "no name yet", "unnamed", "unknown", "none"])).astype(int)
    return X.astype(float)

Xb = base_features(adopt)
Xs = Xb.copy()  # full structured table
for c in ["Breed2", "Color2", "Color3", "State", "VideoAmt"]:
    Xs[c] = adopt[c].astype(float)
Xs["PureBreed"] = (adopt.Breed2 == 0).astype(float)

desc = adopt.Description.fillna("").astype(str)
dl = desc.str.lower()
KW = {"kw_sick": r"sick|injur|ill|wound|treat|vet|surgery|parvo|disease",
      "kw_urgent": r"urgent|asap|please help|help|sos",
      "kw_friendly": r"friendly|playful|loving|affectionate|gentle|sweet",
      "kw_malay": r"\b(saya|dan|yang|untuk|kucing|anjing|ini)\b"}
Xt = pd.DataFrame(index=adopt.index)
Xt["PhotoAmt"] = adopt.PhotoAmt.fillna(0).astype(float)
Xt["DescLen"] = desc.str.len().astype(float)
Xt["DescWords"] = desc.str.split().str.len().astype(float)
for k, pat in KW.items():
    Xt[k] = dl.str.contains(pat, regex=True).astype(float)

def read_sent(pid):
    p = ADP / "train_sentiment" / f"{pid}.json"
    if not p.exists():
        return (np.nan, np.nan)
    d = json.load(open(p)).get("documentSentiment", {})
    return (d.get("score", np.nan), d.get("magnitude", np.nan))
sent = np.array([read_sent(p) for p in adopt.PetID], dtype=float)
Xg = pd.DataFrame(sent, columns=["SentScore", "SentMag"], index=adopt.index)

# Deployed feature set: only fields a user can type into the demo form.
Xd = Xb.copy(); Xd["PhotoAmt"] = Xt.PhotoAmt
DEPLOY = list(Xd.columns)
print(len(DEPLOY), "deployed features:", DEPLOY)

# %%
def metrics(yt, p):
    k = int(round(0.2 * len(yt)))
    top = np.argsort(-p, kind="stable")[:k]
    return {"roc_auc": float(roc_auc_score(yt, p)), "pr_auc": float(average_precision_score(yt, p)),
            "brier": float(brier_score_loss(yt, p)), "top20_rate": float(yt[top].mean()),
            "top20_lift": float(yt[top].mean() / yt.mean())}

LGB = dict(n_estimators=300, learning_rate=0.03, num_leaves=15, min_child_samples=80, subsample=0.8,
           subsample_freq=1, colsample_bytree=0.7, reg_lambda=5.0, random_state=SEED, n_jobs=N_JOBS, verbose=-1,
           deterministic=True, force_row_wise=True)
LGB_SMALL = dict(LGB, n_estimators=200, learning_rate=0.04, num_leaves=8, min_child_samples=100)

def oof_lgb(X, params=LGB, text_svd=False):
    oof = np.zeros(len(y))
    for tr, va in folds:
        A, B = X.iloc[tr].values, X.iloc[va].values
        if text_svd:
            tv = TfidfVectorizer(max_features=5000, min_df=5, ngram_range=(1, 2), sublinear_tf=True)
            Ta = tv.fit_transform(desc.iloc[tr]); Tb = tv.transform(desc.iloc[va])
            sv = TruncatedSVD(16, random_state=SEED)
            A = np.hstack([A, sv.fit_transform(Ta)]); B = np.hstack([B, sv.transform(Tb)])
        m = lgb.LGBMClassifier(**params).fit(A, y[tr])
        oof[va] = m.predict_proba(B)[:, 1]
    return oof

def oof_lr(X):
    cat = [c for c in ["Type", "BreedCode", "Gender", "Color1", "MaturitySize", "FurLength", "Vaccinated", "Dewormed", "Sterilized", "Health", "State"] if c in X]
    num = [c for c in X.columns if c not in cat]
    oof = np.zeros(len(y))
    for tr, va in folds:
        ct = ColumnTransformer([("c", OneHotEncoder(handle_unknown="ignore"), cat), ("n", StandardScaler(), num)])
        m = make_pipeline(ct, logreg(0.3)).fit(X.iloc[tr], y[tr])
        oof[va] = m.predict_proba(X.iloc[va])[:, 1]
    return oof

prior = np.zeros(len(y))
for tr, va in folds: prior[va] = y[tr].mean()
Xfull = pd.concat([Xs, Xt], axis=1)
OOF = {
    "prior": prior,
    "L2 logistic (structured)": oof_lr(Xs),
    "LightGBM (structured)": oof_lgb(Xs),
    "LightGBM (structured + photo count + text)": oof_lgb(Xfull, text_svd=True),
    "LightGBM (+ Google sentiment)": oof_lgb(pd.concat([Xfull, Xg], axis=1), text_svd=True),
    "L2 logistic (deploy features)": oof_lr(Xd),
    "LightGBM compact (deploy features)": oof_lgb(Xd, LGB_SMALL),
}
tabA = pd.DataFrame({k: metrics(y, v) for k, v in OOF.items()}).T
# (The constant prior's pooled AUC is below 0.5 only because each fold's prior is the complement of its own base rate.)
print(tabA.round(4).to_string())

# %% [markdown]
# ### Probability calibration
# The deployed model is the compact LightGBM on the deploy feature set: every input is a form field, so no paid API is needed.
# Platt scaling is fitted **inside** each outer training fold (inner 3-fold GroupKFold), so the calibrated OOF scores stay honest.

# %%
def logit(p):
    p = np.clip(p, 1e-6, 1 - 1e-6); return np.log(p / (1 - p))

def fit_platt(p, t):
    lr = logreg(1e4).fit(logit(p)[:, None], t)
    return float(lr.coef_[0, 0]), float(lr.intercept_[0])

def apply_platt(p, ab):
    return 1 / (1 + np.exp(-(ab[0] * logit(p) + ab[1])))

Xdv = Xd.values
cal = np.zeros(len(y))
for tr, va in folds:
    inner = np.zeros(len(tr))
    for itr, iva in GroupKFold(3).split(tr, y[tr], groups[tr]):
        m = lgb.LGBMClassifier(**LGB_SMALL).fit(Xdv[tr[itr]], y[tr[itr]])
        inner[iva] = m.predict_proba(Xdv[tr[iva]])[:, 1]
    ab = fit_platt(inner, y[tr])
    cal[va] = apply_platt(OOF["LightGBM compact (deploy features)"][va], ab)
raw = OOF["LightGBM compact (deploy features)"]
use_platt = brier_score_loss(y, cal) < brier_score_loss(y, raw)
dep = cal if use_platt else raw
print("raw", metrics(y, raw)); print("platt", metrics(y, cal)); print("use Platt:", use_platt)
fold_auc = [float(roc_auc_score(y[va], dep[va])) for _, va in folds]
print("per-fold AUC", np.round(fold_auc, 4))

# Expected wait: a compact multiclass model over the five AdoptionSpeed buckets.
# Bucket midpoints in days; bucket 4 is right-censored (>100 days) and is represented by 120.
MID = np.array([0.5, 4.0, 19.0, 60.0, 120.0])
ys = adopt.AdoptionSpeed.values
MC = dict(LGB_SMALL, n_estimators=100, learning_rate=0.05)
oof_mc = np.zeros((len(y), 5))
for tr, va in folds:
    oof_mc[va] = lgb.LGBMClassifier(**MC).fit(Xdv[tr], ys[tr]).predict_proba(Xdv[va])
wait_true = MID[ys]; wait_pred = oof_mc @ MID
wait_base = np.zeros(len(y))
for tr, va in folds: wait_base[va] = wait_true[tr].mean()
wait_m = {"mae_days": float(np.abs(wait_pred - wait_true).mean()), "baseline_mae_days": float(np.abs(wait_base - wait_true).mean()),
          "spearman": float(spearmanr(wait_pred, ys)[0]), "multiclass_logloss": float(log_loss(ys, oof_mc))}
print("expected wait", wait_m)

# %%
fig, ax = plt.subplots(1, 3, figsize=(15, 4.2))
for k in ["L2 logistic (structured)", "LightGBM (structured + photo count + text)", "LightGBM compact (deploy features)"]:
    f_, t_, _ = roc_curve(y, OOF[k]); ax[0].plot(f_, t_, label=f"{k} ({roc_auc_score(y, OOF[k]):.3f})")
ax[0].plot([0, 1], [0, 1], "k:"); ax[0].set(title="Long-stay ROC (grouped OOF)", xlabel="FPR", ylabel="TPR"); ax[0].legend(fontsize=7)
fr, mp = calibration_curve(y, dep, n_bins=10, strategy="quantile")
ax[1].plot(mp, fr, "o-"); ax[1].plot([0, .8], [0, .8], "k:"); ax[1].set(title="Calibration (deployed model)", xlabel="predicted", ylabel="observed")
dec = pd.qcut(dep, 10, labels=False, duplicates="drop")
ax[2].bar(range(dec.max() + 1), [y[dec == i].mean() for i in range(dec.max() + 1)]); ax[2].axhline(y.mean(), color="r", ls="--")
ax[2].set(title="Observed long-stay rate by risk decile", xlabel="decile")
savefig("a_longstay_validation")

# %%
final_a = lgb.LGBMClassifier(**LGB_SMALL).fit(Xdv, y)
platt_final = fit_platt(raw, y) if use_platt else (1.0, 0.0)
final_mc = lgb.LGBMClassifier(**MC).fit(Xdv, ys)
imp = pd.Series(final_a.booster_.feature_importance("gain"), index=DEPLOY).sort_values(ascending=False)
imp = imp / imp.sum()
print(imp.round(4).to_string())
plt.figure(figsize=(7, 5)); imp[::-1].plot.barh(); plt.title("Long-stay model feature importance (gain share)"); savefig("a_feature_importance")

sub = {"Dog": adopt.Type == 1, "Cat": adopt.Type == 2, "Age <= 4 mo": adopt.Age <= 4, "Age 5-24 mo": (adopt.Age > 4) & (adopt.Age <= 24),
       "Age > 24 mo": adopt.Age > 24, "Injured/sick": adopt.Health > 1, "Common breed": adopt.Breed1.isin(COMMON),
       "Other breed": ~adopt.Breed1.isin(COMMON), "<=1 photo": adopt.PhotoAmt <= 1, ">1 photo": adopt.PhotoAmt > 1}
subtab = []
for k, m_ in sub.items():
    m_ = np.asarray(m_)
    subtab.append({"group": k, "n": int(m_.sum()), "observed": float(y[m_].mean()), "predicted": float(dep[m_].mean()),
                   "auc": float(roc_auc_score(y[m_], dep[m_]))})
print(pd.DataFrame(subtab).round(3).to_string(index=False))

# %% [markdown]
# ### Export to a dependency-free JSON tree ensemble

# %%
def export_tree(node):
    f, t, l, r, v = [], [], [], [], []
    def walk(n):
        i = len(f); f.append(-1); t.append(0.0); l.append(-1); r.append(-1); v.append(0.0)
        if "leaf_value" in n:
            v[i] = float(n["leaf_value"]); return i
        assert n["decision_type"] == "<="
        f[i] = int(n["split_feature"]); t[i] = float(n["threshold"])
        l[i] = walk(n["left_child"]); r[i] = walk(n["right_child"])
        return i
    walk(node)
    return {"f": f, "t": t, "l": l, "r": r, "v": v}

def export_lgb(model):
    d = model.booster_.dump_model()
    return [export_tree(ti["tree_structure"]) for ti in d["tree_info"]]

def tree_eval(trees, x):
    s = 0.0
    for T in trees:
        i = 0
        while T["f"][i] >= 0:
            i = T["l"][i] if x[T["f"][i]] <= T["t"][i] else T["r"][i]
        s += T["v"][i]
    return s

trees_a = export_lgb(final_a)
trees_mc = export_lgb(final_mc)
mc_by_class = [trees_mc[k::5] for k in range(5)]
chk = Xdv[:300]
pa = np.array([1 / (1 + math.exp(-tree_eval(trees_a, x))) for x in chk])
err_a = float(np.abs(pa - final_a.predict_proba(chk)[:, 1]).max())
def mc_eval(x):
    z = np.array([tree_eval(c, x) for c in mc_by_class]); e = np.exp(z - z.max()); return e / e.sum()
err_mc = float(np.abs(np.array([mc_eval(x) for x in chk[:100]]) - final_mc.predict_proba(chk[:100])).max())
print("JSON export max abs error", err_a, err_mc); assert err_a < 1e-8 and err_mc < 1e-8

risk_q = [float(q) for q in np.quantile(dep, np.linspace(0, 1, 21))]
breed_table = [{"id": b, "code": c, "type": int(breeds.set_index("BreedID").loc[b, "Type"]), "name": breed_name[b], "key": norm_breed(breed_name[b])} for b, c in breed_vocab.items()]
model_a = {"kind": "lgbm-binary", "features": DEPLOY, "trees": trees_a, "platt": list(platt_final),
           "wait": {"classes": mc_by_class, "midpoints": MID.tolist()},
           "breeds": breed_table, "commonBreeds": sorted(COMMON),
           "colors": [{"id": int(a), "name": b} for a, b in zip(colors.ColorID, colors.ColorName)],
           "riskQuantiles": risk_q, "baseRate": float(y.mean())}
json.dump(model_a, open(EXP / "longstay_model.json", "w"), separators=(",", ":"))
SUMMARY["longstay"] = {"target": "AdoptionSpeed == 4", "cv": "GroupKFold(5) by RescuerID", "n": len(y), "base_rate": float(y.mean()),
    "models": {k: metrics(y, v) for k, v in OOF.items()}, "deployed": metrics(y, dep), "platt_used": bool(use_platt),
    "platt_metrics": metrics(y, cal), "fold_auc": fold_auc, "feature_importance": {k: float(v) for k, v in imp.items()},
    "subgroups": subtab, "expected_wait": wait_m, "export_bytes": os.path.getsize(EXP / "longstay_model.json"), "export_max_err": err_a}
print("longstay_model.json bytes", SUMMARY["longstay"]["export_bytes"])

# %% [markdown]
# ## B. Photo appeal and composition model
#
# **Preprocessing parity.** Every image is reduced with an integer area-average resize that the browser re-implements exactly
# (app/src/lib/pixels.ts), instead of relying on Canvas scaling, which differs between browsers and Pillow.
#
# **Backbone.** A frozen MobileNetV3-Small (timm/mobilenetv3_small_100.lamb_in1k), published under **Apache-2.0**.
# These weights were originally trained on ImageNet-1k; we use the released Apache-2.0 checkpoint as a fixed feature extractor
# and fit only linear heads on Pawpularity. A from-scratch handcrafted-feature GBDT is reported for comparison.

# %%
CANON = 128


def load_rgb(path):
    im = Image.open(path)
    im = ImageOps.exif_transpose(im)
    return np.asarray(im.convert("RGB"), dtype=np.uint8)


def box_resize(img, oh, ow):
    """Integer area-average resize. Each output cell averages a block of source pixels."""
    H, W = img.shape[:2]
    y0 = (np.arange(oh) * H) // oh
    y1 = np.maximum(y0 + 1, (np.arange(1, oh + 1) * H) // oh)
    x0 = (np.arange(ow) * W) // ow
    x1 = np.maximum(x0 + 1, (np.arange(1, ow + 1) * W) // ow)
    n = ((y1 - y0)[:, None] * (x1 - x0)[None, :]).astype(np.int64)[:, :, None]
    if H >= oh and W >= ow:
        a = img.astype(np.int64 if n.max() * 255 >= 2**31 else np.int32)
        s = np.add.reduceat(np.add.reduceat(a, y0, axis=0), x0, axis=1).astype(np.int64)
    else:
        ii = np.zeros((H + 1, W + 1, 3), dtype=np.int64)
        ii[1:, 1:] = img.astype(np.int64).cumsum(0).cumsum(1)
        s = ii[y1][:, x1] - ii[y0][:, x1] - ii[y1][:, x0] + ii[y0][:, x0]
    return (2 * s + n) // (2 * n)


def gray_int(rgb):
    return 299 * rgb[..., 0] + 587 * rgb[..., 1] + 114 * rgb[..., 2]


def dhash_bits(rgb):
    g = gray_int(box_resize(rgb, 8, 9))
    return (g[:, :-1] > g[:, 1:]).reshape(-1)


def bhash_bits(rgb):
    g = gray_int(box_resize(rgb, 16, 16)).reshape(-1)
    med = np.sort(g)[128]
    return g > med


def hashes(rgb):
    """dHash/bHash of the image and of its horizontal mirror (mirror taken on the downsampled grid)."""
    g = gray_int(box_resize(rgb, 8, 9))
    gm = g[:, ::-1]
    b = gray_int(box_resize(rgb, 16, 16))
    bm = b[:, ::-1].reshape(-1)
    b = b.reshape(-1)
    med = np.sort(b)[128]
    return ((g[:, :-1] > g[:, 1:]).reshape(-1), (gm[:, :-1] > gm[:, 1:]).reshape(-1), b > med, bm > med)


def center_crop(rgb, frac):
    """Remove frac of the width/height in total, centred (integer arithmetic)."""
    H, W = rgb.shape[:2]
    pct = int(round(frac * 100))
    dy = (H * pct) // 200
    dx = (W * pct) // 200
    return rgb[dy:H - dy, dx:W - dx]


def _lap(g):
    return g[1:-1, :-2] + g[1:-1, 2:] + g[:-2, 1:-1] + g[2:, 1:-1] - 4 * g[1:-1, 1:-1]


def _half(g):
    h, w = g.shape
    return g.reshape(h // 2, 2, w // 2, 2).mean(axis=(1, 3))


def image_features(rgb):
    """Return (names, values) for a uint8 HxWx3 image."""
    H, W = rgb.shape[:2]
    c = box_resize(rgb, CANON, CANON).astype(np.float64)
    R, G, B = c[..., 0], c[..., 1], c[..., 2]
    Y = 0.299 * R + 0.587 * G + 0.114 * B
    mx = c.max(axis=2)
    mn = c.min(axis=2)
    d = mx - mn
    S = np.where(mx > 0, d / np.maximum(mx, 1), 0.0)
    V = mx / 255.0
    dd = np.maximum(d, 1)
    hue = np.where(mx == R, ((G - B) / dd) % 6, np.where(mx == G, (B - R) / dd + 2, (R - G) / dd + 4))
    hue = np.where(d > 0, hue, 0.0)

    f = {}
    f["aspect"] = W / H
    f["log_pixels"] = float(np.log(W * H))
    for nm, ch in (("r", R), ("g", G), ("b", B)):
        f[nm + "_mean"] = ch.mean()
        f[nm + "_std"] = ch.std()
    f["y_mean"] = Y.mean()
    f["y_std"] = Y.std()
    f["sat_mean"] = S.mean()
    f["sat_std"] = S.std()
    f["val_mean"] = V.mean()
    rg = R - G
    yb = 0.5 * (R + G) - B
    f["colorfulness"] = np.sqrt(rg.std() ** 2 + yb.std() ** 2) + 0.3 * np.sqrt(rg.mean() ** 2 + yb.mean() ** 2)
    f["dark_frac"] = (Y < 20).mean()
    f["bright_frac"] = (Y > 235).mean()
    f["gray_frac"] = (S < 0.1).mean()
    skin = (R > 95) & (G > 40) & (B > 20) & (d > 15) & (np.abs(R - G) > 15) & (R > G) & (R > B)
    f["skin_frac"] = skin.mean()
    f["green_frac"] = ((G > R + 10) & (G > B + 10)).mean()
    f["blue_frac"] = ((B > R + 10) & (B > G)).mean()

    for i in range(8):
        f[f"yhist{i}"] = ((Y >= i * 32) & (Y < (i + 1) * 32 + (1 if i == 7 else 0))).mean()
    for i in range(4):
        f[f"shist{i}"] = ((S >= i * 0.25) & (S < (i + 1) * 0.25 + (1 if i == 3 else 0))).mean()
    chroma = S > 0.2
    for i in range(6):
        f[f"hhist{i}"] = (chroma & (hue >= i) & (hue < i + 1)).mean()

    # multi-scale Laplacian pyramid
    g = Y
    for lvl in range(3):
        L = _lap(g)
        f[f"lap_logvar{lvl}"] = np.log1p(L.var())
        f[f"lap_abs{lvl}"] = np.abs(L).mean()
        g = _half(g)

    gx = Y[1:-1, 2:] - Y[1:-1, :-2]
    gy = Y[2:, 1:-1] - Y[:-2, 1:-1]
    mag = np.sqrt(gx * gx + gy * gy)
    f["edge_mean"] = mag.mean()
    f["edge_density"] = (mag > 40).mean()
    f["edge_strong"] = (mag > 100).mean()
    f["edge_hv_ratio"] = np.abs(gx).mean() / (np.abs(gy).mean() + 1e-6)

    E = np.zeros_like(Y)
    E[1:-1, 1:-1] = mag
    tot = E.sum() + 1e-6
    cen = E[32:96, 32:96]
    f["center_energy"] = cen.sum() / tot
    idx = np.arange(CANON) / (CANON - 1)
    cy = (E.sum(axis=1) * idx).sum() / tot
    cx = (E.sum(axis=0) * idx).sum() / tot
    f["centroid_x"] = cx
    f["centroid_y"] = cy
    f["centroid_off"] = np.sqrt((cx - 0.5) ** 2 + (cy - 0.5) ** 2)

    border = np.ones((CANON, CANON), dtype=bool)
    border[16:112, 16:112] = False
    inner = np.zeros((CANON, CANON), dtype=bool)
    inner[32:96, 32:96] = True
    f["center_y"] = Y[inner].mean()
    f["border_y"] = Y[border].mean()
    f["center_border_y"] = f["center_y"] - f["border_y"]
    f["center_ystd"] = Y[inner].std()
    f["border_ystd"] = Y[border].std()
    f["center_sat"] = S[inner].mean()
    f["border_sat"] = S[border].mean()
    f["border_edge"] = E[border].mean()
    f["center_edge"] = E[inner].mean()
    bcol = c[border].mean(axis=0)
    dist = np.sqrt(((c - bcol) ** 2).sum(axis=2))
    f["fg_frac"] = (dist > 60).mean()
    f["fg_center"] = (dist[inner] > 60).mean()
    f["border_uniform"] = (dist[border] < 25).mean()
    f["skin_center"] = skin[inner].mean()
    f["skin_border"] = skin[border].mean()

    f["sym_h"] = np.abs(Y - Y[:, ::-1]).mean()
    f["sym_v"] = np.abs(Y - Y[::-1, :]).mean()

    # collage / text-overlay cues: long straight seams
    rowd = np.abs(np.diff(Y, axis=0))
    cold = np.abs(np.diff(Y, axis=1))
    f["seam_row"] = (rowd > 30).mean(axis=1).max()
    f["seam_col"] = (cold > 30).mean(axis=0).max()
    f["flat_frac"] = (mag < 2).mean()
    f["white_frac"] = (mn > 240).mean()
    f["black_frac"] = (mx < 15).mean()
    f["top_edge"] = E[1:24].mean()
    f["bottom_edge"] = E[104:127].mean()

    # coarse spatial layout
    for i in range(3):
        for j in range(3):
            a0, a1 = (i * CANON) // 3, ((i + 1) * CANON) // 3
            b0, b1 = (j * CANON) // 3, ((j + 1) * CANON) // 3
            f[f"gy{i}{j}"] = Y[a0:a1, b0:b1].mean()
            f[f"gs{i}{j}"] = S[a0:a1, b0:b1].mean()
            f[f"ge{i}{j}"] = E[a0:a1, b0:b1].mean()

    # local contrast / sharpness spread over 8x8 blocks
    blk = E.reshape(8, 16, 8, 16).mean(axis=(1, 3)).reshape(-1)
    f["blk_edge_std"] = blk.std()
    f["blk_edge_max"] = blk.max()
    f["blk_edge_ratio"] = blk.max() / (np.median(blk) + 1e-6)

    names = list(f.keys())
    return names, np.array([float(f[k]) for k in names], dtype=np.float64)


def heuristic_v1(rgb):
    """Re-implementation of the v1 toolkit heuristic score (used only as a baseline)."""
    H, W = rgb.shape[:2]
    scale = 256 / max(W, H)
    k = min(1, scale) * (min(scale, 2) if scale > 1 else 1)
    w = max(8, int(np.floor(W * k + 0.5)))
    h = max(8, int(np.floor(H * k + 0.5)))
    c = box_resize(rgb, h, w).astype(np.float64)
    g = 0.299 * c[..., 0] + 0.587 * c[..., 1] + 0.114 * c[..., 2]
    br = g.mean()
    clip = (g < 16).mean() + (g > 240).mean()
    L = _lap(g)
    lv = L.var()
    E = np.zeros_like(g)
    E[1:-1, 1:-1] = np.abs(L)
    yy, xx = np.mgrid[0:h, 0:w]
    m = (xx >= w * 0.2) & (xx <= w * 0.8) & (yy >= h * 0.2) & (yy <= h * 0.8)
    ce = E[m].sum() / E.sum() if E.sum() > 0 else 0
    band = max(2, int(np.floor(min(w, h) * 0.08 + 0.5)))
    bm = (xx < band) | (yy < band) | (xx >= w - band) | (yy >= h - band)
    bvals = g[bm]
    med = np.sort(bvals)[len(bvals) // 2]
    bu = (np.abs(bvals - med) < 14).mean()
    rg = c[..., 0] - c[..., 1]
    yb = 0.5 * (c[..., 0] + c[..., 1]) - c[..., 2]
    col = np.sqrt(rg.std() ** 2 + yb.std() ** 2) + 0.3 * np.sqrt(rg.mean() ** 2 + yb.mean() ** 2)
    cl = lambda v: min(1.0, max(0.0, v))
    rnd = lambda v: np.floor(v + 0.5)
    sharp = rnd(cl((np.log10(max(1, lv)) - 1) / 2.2) * 100)
    bok = rnd(cl(1 - abs(br - 130) / 120 - clip) * 100)
    cen = rnd(cl((ce - 0.3) / 0.45) * 100)
    bg = rnd(bu * 100)
    co = rnd(min(1, col / 60) * 100)
    res = rnd(cl((min(W, H) - 200) / 800) * 100)
    return float(rnd(0.3 * sharp + 0.2 * bok + 0.2 * cen + 0.1 * bg + 0.1 * co + 0.1 * res))

# %%
IMG = 160
LABELS = ["Subject Focus", "Eyes", "Face", "Near", "Action", "Accessory", "Group", "Collage", "Human", "Occlusion", "Info", "Blur"]
paw_paths = [str(PAW / "train" / f"{i}.jpg") for i in paw.Id]

def prep_one(path):
    im = load_rgb(path)
    _, fv = image_features(im)
    return box_resize(im, IMG, IMG).astype(np.uint8), fv, heuristic_v1(im)

def pmap(fn, items, chunk=32):
    with get_context("fork").Pool(N_JOBS) as pool:
        return pool.map(fn, items, chunksize=chunk)

t0 = time.time()
pre = pmap(prep_one, paw_paths)
IMGS = np.stack([p[0] for p in pre]); HF = np.stack([p[1] for p in pre]); HEUR = np.array([p[2] for p in pre])
del pre
HF_NAMES = image_features(IMGS[0])[0]
print(f"preprocessed {len(IMGS)} photos in {time.time() - t0:.0f}s; {HF.shape[1]} handcrafted features")

# %%
import torch, timm, onnx, onnxruntime as ort
torch.manual_seed(SEED); torch.set_num_threads(N_JOBS)
BACKBONE = "mobilenetv3_small_100.lamb_in1k"
net = timm.create_model(BACKBONE, pretrained=True).eval()
MEAN = torch.tensor([0.485, 0.456, 0.406]).view(1, 3, 1, 1)
STD = torch.tensor([0.229, 0.224, 0.225]).view(1, 3, 1, 1)
PET_IDX = list(range(151, 269)) + list(range(281, 286))  # ImageNet dog breeds + domestic cats

class Embed(torch.nn.Module):
    def __init__(self, net):
        super().__init__(); self.net = net
        self.register_buffer("mean", MEAN.clone()); self.register_buffer("std", STD.clone())
    def forward(self, x):
        x = (x / 255.0 - self.mean) / self.std
        return self.net.forward_head(self.net.forward_features(x), pre_logits=True)

emb = Embed(net).eval()
E, PETP = [], []
t0 = time.time()
with torch.no_grad():
    for i in range(0, len(IMGS), 64):
        x = torch.from_numpy(IMGS[i:i + 64]).permute(0, 3, 1, 2).float()
        e = emb(x); E.append(e.numpy())
        PETP.append(torch.softmax(net.classifier(e), 1)[:, PET_IDX].sum(1).numpy())
E = np.concatenate(E).astype(np.float64); PETP = np.concatenate(PETP)
print(f"embeddings {E.shape} in {time.time() - t0:.0f}s")

# %%
yp = paw.Pawpularity.values.astype(float) / 100.0
L12 = paw[LABELS].values.astype(int)
kfold = list(KFold(5, shuffle=True, random_state=SEED).split(E))

def reg_metrics(t, p):
    e = (p - t) * 100
    return {"rmse": float(np.sqrt((e ** 2).mean())), "mae": float(np.abs(e).mean()), "spearman": float(spearmanr(t, p)[0])}

ALPHAS = [1000, 3000, 6000, 12000]
def pick_alpha(F, t):
    idx = np.random.RandomState(SEED).permutation(len(t)); cut = int(0.8 * len(t))
    a_, b_ = idx[:cut], idx[cut:]
    sc = StandardScaler().fit(F[a_]); Fa, Fb = sc.transform(F[a_]), sc.transform(F[b_])
    errs = [((Ridge(alpha=al).fit(Fa, t[a_]).predict(Fb) - t[b_]) ** 2).mean() for al in ALPHAS]
    return ALPHAS[int(np.argmin(errs))]

def ridge_oof(F):
    o = np.zeros(len(yp))
    for tr, va in kfold:
        al = pick_alpha(F[tr], yp[tr]); sc = StandardScaler().fit(F[tr])
        o[va] = Ridge(alpha=al).fit(sc.transform(F[tr]), yp[tr]).predict(sc.transform(F[va]))
    return o

GB = dict(n_estimators=250, learning_rate=0.03, num_leaves=15, min_child_samples=80, subsample=0.8, subsample_freq=1,
          colsample_bytree=0.6, reg_lambda=5.0, random_state=SEED, n_jobs=N_JOBS, verbose=-1, deterministic=True, force_row_wise=True)
PB = {k: np.zeros(len(yp)) for k in ["mean baseline", "v1 heuristic (calibrated)", "handcrafted GBDT", "MobileNetV3 ridge", "MobileNetV3 + handcrafted ridge"]}
for tr, va in kfold:
    PB["mean baseline"][va] = yp[tr].mean()
    PB["v1 heuristic (calibrated)"][va] = LinearRegression().fit(HEUR[tr, None], yp[tr]).predict(HEUR[va, None])
    PB["handcrafted GBDT"][va] = lgb.LGBMRegressor(**GB).fit(HF[tr], yp[tr]).predict(HF[va])
PB["MobileNetV3 ridge"] = ridge_oof(E)
PB["MobileNetV3 + handcrafted ridge"] = ridge_oof(np.hstack([E, HF]))
tabB = pd.DataFrame({k: reg_metrics(yp, v) for k, v in PB.items()}).T
print(tabB.round(4).to_string())
print("raw v1 heuristic Spearman:", round(float(spearmanr(HEUR, yp)[0]), 4))
deployB = "MobileNetV3 ridge"  # single ONNX graph, no extra feature code in the browser
se_new = (PB[deployB] - yp) ** 2; se_old = (PB["v1 heuristic (calibrated)"] - yp) ** 2
wil = wilcoxon(se_new, se_old)
rng = np.random.RandomState(SEED); diffs = []
for _ in range(500):
    ii = rng.randint(0, len(yp), len(yp)); diffs.append(100 * (np.sqrt(se_old[ii].mean()) - np.sqrt(se_new[ii].mean())))
gain_ci = [float(np.percentile(diffs, 2.5)), float(np.percentile(diffs, 97.5))]
print("RMSE gain vs heuristic 95% bootstrap CI", gain_ci, "wilcoxon p", wil.pvalue)

# %%
# 12 composition-label heads
LC = 0.003
lab_oof = np.zeros(L12.shape); lab_hf = np.zeros(L12.shape)
GC = dict(GB, n_estimators=120, learning_rate=0.05, num_leaves=8, min_child_samples=40)
for tr, va in kfold:
    sc = StandardScaler().fit(E[tr]); A_, B_ = sc.transform(E[tr]), sc.transform(E[va])
    for j in range(12):
        lab_oof[va, j] = logreg(LC).fit(A_, L12[tr, j]).predict_proba(B_)[:, 1]
        lab_hf[va, j] = lgb.LGBMClassifier(**GC).fit(HF[tr], L12[tr, j]).predict_proba(HF[va])[:, 1]
lab_tab = pd.DataFrame({"label": LABELS, "prevalence": L12.mean(0),
                        "auc_mobilenet": [roc_auc_score(L12[:, j], lab_oof[:, j]) for j in range(12)],
                        "ap_mobilenet": [average_precision_score(L12[:, j], lab_oof[:, j]) for j in range(12)],
                        "auc_handcrafted": [roc_auc_score(L12[:, j], lab_hf[:, j]) for j in range(12)],
                        "pawpularity_delta": [100 * (yp[L12[:, j] == 1].mean() - yp[L12[:, j] == 0].mean()) for j in range(12)]})
print(lab_tab.round(3).to_string(index=False))

# %%
pb = PB[deployB]
err_rows = []
for j, nm in enumerate(LABELS):
    m_ = L12[:, j] == 1
    err_rows.append({"label": nm, "n": int(m_.sum()), "rmse": float(100 * np.sqrt(((pb[m_] - yp[m_]) ** 2).mean())), "bias": float(100 * (pb[m_] - yp[m_]).mean())})
print(pd.DataFrame(err_rows).round(2).to_string(index=False))
bins = pd.cut(yp * 100, [0, 20, 40, 60, 80, 100])
print(pd.DataFrame({"bin": bins, "true": yp * 100, "pred": pb * 100}).groupby("bin", observed=True).mean().round(1))

fig, ax = plt.subplots(1, 3, figsize=(15, 4.2))
ax[0].hexbin(yp * 100, pb * 100, gridsize=35, cmap="viridis", mincnt=1); ax[0].set(title="Pawpularity OOF", xlabel="true", ylabel="predicted")
o_ = np.argsort(lab_tab.auc_mobilenet.values)
ax[1].barh(np.arange(12) - 0.2, lab_tab.auc_mobilenet.values[o_], 0.4, label="MobileNetV3")
ax[1].barh(np.arange(12) + 0.2, lab_tab.auc_handcrafted.values[o_], 0.4, label="handcrafted")
ax[1].set_yticks(range(12)); ax[1].set_yticklabels(np.array(LABELS)[o_]); ax[1].set_xlim(0.5, 1); ax[1].legend(); ax[1].set_title("Composition label AUC")
ax[2].barh(list(tabB.index), tabB.rmse); ax[2].set_xlim(18.5, 21); ax[2].set_title("5-fold RMSE (0-100 scale)")
savefig("b_photo_validation")

# %% [markdown]
# ### Export one ONNX graph
# Input: float32 [1, 3, 160, 160] RGB in 0..255. Output: 14 values = [normalised Pawpularity, 12 label probabilities, ImageNet dog/cat probability].
# Weights are stored as float16 and computed in float32.

# %%
sc = StandardScaler().fit(E); Es = sc.transform(E)
alpha_f = pick_alpha(E, yp)
rg_ = Ridge(alpha=alpha_f).fit(Es, yp)
W_ = [rg_.coef_ / sc.scale_]; b_ = [rg_.intercept_ - (rg_.coef_ / sc.scale_) @ sc.mean_]
for j in range(12):
    lr = logreg(LC).fit(Es, L12[:, j]); w = lr.coef_[0] / sc.scale_
    W_.append(w); b_.append(lr.intercept_[0] - w @ sc.mean_)
W_ = np.array(W_); b_ = np.array(b_)

class PhotoNet(torch.nn.Module):
    def __init__(self):
        super().__init__(); self.emb = emb
        self.head = torch.nn.Linear(E.shape[1], 13)
        self.head.weight.data = torch.tensor(W_, dtype=torch.float32); self.head.bias.data = torch.tensor(b_, dtype=torch.float32)
        mask = torch.zeros(1000); mask[PET_IDX] = 1; self.register_buffer("mask", mask)
    def forward(self, x):
        e = self.emb(x); h = self.head(e)
        pet = (torch.softmax(self.emb.net.classifier(e), 1) * self.mask).sum(1, keepdim=True)
        return torch.cat([h[:, :1], torch.sigmoid(h[:, 1:]), pet], 1)

pn = PhotoNet().eval()
fp32 = EXP / "photo_fp32.onnx"
dummy = torch.from_numpy(IMGS[:1]).permute(0, 3, 1, 2).float()
import inspect
kw = {"dynamo": False} if "dynamo" in inspect.signature(torch.onnx.export).parameters else {}
torch.onnx.export(pn, (dummy,), str(fp32), input_names=["image"], output_names=["out"], opset_version=17, **kw)

def to_fp16_storage(path_in, path_out):
    m = onnx.load(str(path_in)); g = m.graph
    new_nodes = []
    for init in list(g.initializer):
        if init.data_type == onnx.TensorProto.FLOAT and np.prod(init.dims) >= 256:
            arr = onnx.numpy_helper.to_array(init)
            h = onnx.numpy_helper.from_array(arr.astype(np.float16), init.name + "_fp16")
            new_nodes.append(onnx.helper.make_node("Cast", [h.name], [init.name], to=onnx.TensorProto.FLOAT))
            g.initializer.remove(init); g.initializer.append(h)
    nodes = new_nodes + list(g.node); del g.node[:]; g.node.extend(nodes)
    onnx.save(m, str(path_out))
ONNX_PATH = EXP / "photo_model.onnx"
to_fp16_storage(fp32, ONNX_PATH); fp32.unlink()
sess = ort.InferenceSession(str(ONNX_PATH), providers=["CPUExecutionProvider"])
def onnx_run(img):
    return sess.run(None, {"image": img.transpose(2, 0, 1)[None].astype(np.float32)})[0][0]
with torch.no_grad():
    ref = pn(torch.from_numpy(IMGS[:64]).permute(0, 3, 1, 2).float()).numpy()
got = np.stack([onnx_run(IMGS[i]) for i in range(64)])
onnx_err = float(np.abs(ref - got).max())
print("ONNX bytes", os.path.getsize(ONNX_PATH), "max |fp16-storage - torch fp32|", onnx_err)

photo_q = [float(q) for q in np.quantile(pb, np.linspace(0, 1, 21))]
lab_q = {nm: [float(q) for q in np.quantile(lab_oof[:, j], [0.1, 0.25, 0.5, 0.75, 0.9])] for j, nm in enumerate(LABELS)}
pet_stats = {"median": float(np.median(PETP)), "share_above_0.1": float((PETP > 0.1).mean()), "share_above_0.5": float((PETP > 0.5).mean())}
print("ImageNet dog/cat probability on Pawpularity photos:", pet_stats)
SUMMARY["photo"] = {"cv": "KFold(5, shuffle, seed 42)", "n": len(yp), "backbone": "timm/" + BACKBONE, "backbone_license": "Apache-2.0",
    "input_size": IMG, "models": {k: reg_metrics(yp, v) for k, v in PB.items()}, "deployed_name": deployB, "deployed": reg_metrics(yp, pb),
    "heuristic_raw_spearman": float(spearmanr(HEUR, yp)[0]), "rmse_gain_vs_heuristic_ci95": gain_ci, "wilcoxon_p": float(wil.pvalue),
    "labels": lab_tab.to_dict("records"), "mean_label_auc": float(lab_tab.auc_mobilenet.mean()),
    "mean_label_auc_handcrafted": float(lab_tab.auc_handcrafted.mean()), "error_by_label": err_rows,
    "ridge_alpha": alpha_f, "export_bytes": os.path.getsize(ONNX_PATH), "fp16_max_err": onnx_err, "pet_probability": pet_stats,
    "score_quantiles": photo_q, "label_quantiles": lab_q}

# %% [markdown]
# ## C. Duplicate-photo robustness benchmark
#
# 800 real Pawpularity photos are attacked with common evasion transforms. The detector is the app's
# 64-bit dHash + 256-bit block hash, each compared against the query and its mirror.
# Thresholds are calibrated on one half of the photos and reported on the held-out half.

# %%
N_FRAUD = 800
fr_rng = np.random.RandomState(SEED)
fr_idx = fr_rng.choice(len(paw_paths), N_FRAUD, replace=False)

def jpeg(rgb, q):
    buf = io.BytesIO(); Image.fromarray(rgb).save(buf, "JPEG", quality=q); buf.seek(0)
    return np.asarray(Image.open(buf).convert("RGB"))

def resize_long(rgb, s):
    H, W = rgb.shape[:2]; k = s / max(H, W)
    return np.asarray(Image.fromarray(rgb).resize((max(1, round(W * k)), max(1, round(H * k))), Image.BILINEAR))

def bright(rgb, f):
    return np.asarray(ImageEnhance.Brightness(Image.fromarray(rgb)).enhance(f))

ATTACKS = {
    "exact copy": lambda a: a,
    "horizontal mirror": lambda a: a[:, ::-1].copy(),
    "center crop 10%": lambda a: center_crop(a, 0.10),
    "center crop 15%": lambda a: center_crop(a, 0.15),
    "center crop 20%": lambda a: center_crop(a, 0.20),
    "resize 320px": lambda a: resize_long(a, 320),
    "resize 512px": lambda a: resize_long(a, 512),
    "JPEG q60": lambda a: jpeg(a, 60),
    "JPEG q40": lambda a: jpeg(a, 40),
    "brightness +10%": lambda a: bright(a, 1.10),
    "brightness -10%": lambda a: bright(a, 0.90),
}
CROP_REF = 0.15

def sig(a):
    d, dm, b, bm = hashes(a)
    cd, cdm, cb, cbm = hashes(center_crop(a, CROP_REF))
    return np.concatenate([d, dm, cd, cdm]), np.concatenate([b, bm, cb, cbm])

def fraud_one(i):
    a = load_rgb(paw_paths[i])
    return [sig(fn(a)) for fn in ATTACKS.values()]

t0 = time.time()
FR = pmap(fraud_one, list(fr_idx), chunk=8)
D_ = np.array([[s[0] for s in r] for r in FR]).reshape(N_FRAUD, len(ATTACKS), 4, 64)
B_ = np.array([[s[1] for s in r] for r in FR]).reshape(N_FRAUD, len(ATTACKS), 4, 256)
print(f"hashed {N_FRAUD} x {len(ATTACKS)} images in {time.time() - t0:.0f}s")

def dist(ref, q, H):
    # ref: stored full hash (slot 0); q: query full (0) or mirrored (1)
    return np.minimum((H[ref, 0, 0] != q[:, 0]).sum(-1), (H[ref, 0, 0] != q[:, 1]).sum(-1))

def cdist(ref, q, H):
    # crop-aware: stored centre-crop hash vs query full, or stored full vs query centre-crop
    a1 = np.minimum((H[ref, 0, 2] != q[:, 0]).sum(-1), (H[ref, 0, 2] != q[:, 1]).sum(-1))
    a2 = np.minimum((H[ref, 0, 0] != q[:, 2]).sum(-1), (H[ref, 0, 0] != q[:, 3]).sum(-1))
    return np.minimum(a1, a2)

def pair_feats(ref, qidx, att):
    qd, qb = D_[qidx, att], B_[qidx, att]
    return np.stack([dist(ref, qd, D_), dist(ref, qb, B_), cdist(ref, qd, D_), cdist(ref, qb, B_)], 1)

half = N_FRAUD // 2
def build(lo, hi):
    ids = np.arange(lo, hi)
    pos = np.stack([pair_feats(ids, ids, np.full(len(ids), k)) for k in range(len(ATTACKS))], 1)
    u, v = np.triu_indices(len(ids), 1)  # every pair of distinct photos in this half
    neg = pair_feats(ids[u], ids[v], np.zeros(len(u), int))
    return pos, neg

posC, negC = build(0, half)
posT, negT = build(half, N_FRAUD)

def rule(F, td, tb, gate, tc=None, tcb=None):
    hit = (F[..., 0] <= td) | ((F[..., 1] <= tb) & (F[..., 0] <= gate))
    if tc is not None:
        hit = hit | ((F[..., 2] <= tc) & (F[..., 3] <= tcb))
    return hit

# Each upload is compared with every stored hash, so the per-pair false-positive rate must be tiny.
FPR_CAP = 0.0002
def search(crop):
    best = None
    base_grid = [(td, tb, g) for td in range(0, 17) for tb in range(0, 81, 2) for g in (10, 12, 14, 16, 18, 20, 24)]
    for td, tb, g in base_grid:
        fpr = rule(negC, td, tb, g).mean()
        if fpr > FPR_CAP: continue
        tpr = rule(posC, td, tb, g).mean()
        key = (tpr, -fpr, -td, -tb, -g)
        if best is None or key > best[0]: best = (key, (td, tb, g, None, None))
    if not crop: return best[1]
    # Joint search: try several conservative bases together with the crop-aware branch.
    bases = sorted({best[1][:3], (8, 24, 16), (10, 30, 16), (10, 36, 14), (12, 40, 16), (8, 30, 14)})
    b2 = best
    for td, tb, g in bases:
        bn, bp = rule(negC, td, tb, g), rule(posC, td, tb, g)
        for tc in range(0, 17):
            for tcb in range(0, 81, 2):
                fpr = (bn | ((negC[:, 2] <= tc) & (negC[:, 3] <= tcb))).mean()
                if fpr > FPR_CAP: continue
                tpr = (bp | ((posC[..., 2] <= tc) & (posC[..., 3] <= tcb))).mean()
                key = (tpr, -fpr, -tc, -tcb, -td)
                if key > b2[0]: b2 = (key, (td, tb, g, tc, tcb))
    return b2[1]

R_v1 = (6, 12, 20, None, None)
R_cal = search(False)
R_crop = search(True)
print("calibrated", R_cal, "crop-aware", R_crop)

def report(R, pos, neg):
    h = rule(pos, *R)
    return {**{a: float(h[:, k].mean()) for k, a in enumerate(ATTACKS)}, "mean TPR": float(h.mean()), "FPR": float(rule(neg, *R).mean())}
tabC = pd.DataFrame({"v1 (6/12/20)": report(R_v1, posT, negT), "calibrated": report(R_cal, posT, negT), "calibrated + crop-aware": report(R_crop, posT, negT)})
print(f"Held-out half ({N_FRAUD - half} photos, {len(negT)} negative pairs)")
print(tabC.round(4).to_string())
R_dep = R_crop if report(R_crop, posC, negC)["mean TPR"] > report(R_cal, posC, negC)["mean TPR"] + 0.01 else R_cal

# %%
def score(F):
    return -(F[..., 0] / 64 + F[..., 1] / 256)
def cscore(F):
    return -np.minimum(F[..., 0] / 64 + F[..., 1] / 256, F[..., 2] / 64 + F[..., 3] / 256)
plt.figure(figsize=(7, 5)); aucC = {}
for k, a in enumerate(ATTACKS):
    s_ = np.concatenate([cscore(posT[:, k]), cscore(negT)]); t_ = np.r_[np.ones(len(posT)), np.zeros(len(negT))]
    f_, tp_, _ = roc_curve(t_, s_); aucC[a] = {"auc_plain": float(roc_auc_score(t_, np.concatenate([score(posT[:, k]), score(negT)]))), "auc_crop_aware": float(roc_auc_score(t_, s_))}
    plt.plot(f_, tp_, label=f"{a} ({aucC[a]['auc_crop_aware']:.4f})")
plt.xscale("symlog", linthresh=1e-3); plt.xlabel("FPR"); plt.ylabel("TPR"); plt.title("Duplicate detection ROC (held-out)"); plt.legend(fontsize=7)
savefig("c_duplicate_roc")
tabC.drop(["FPR"]).plot.barh(figsize=(8, 6)); plt.xlim(0, 1.05); plt.title("Duplicate TPR by attack (held-out)"); savefig("c_duplicate_tpr")
print(pd.DataFrame(aucC).T.round(4))

fraud_cfg = {"dhash": R_dep[0], "bhash": R_dep[1], "gate": R_dep[2], "cropDhash": R_dep[3], "cropBhash": R_dep[4], "cropPct": int(CROP_REF * 100)}
SUMMARY["duplicate"] = {"n_photos": N_FRAUD, "calibration_photos": half, "test_photos": N_FRAUD - half, "negative_pairs_calibration": len(negC),
    "negative_pairs_test": len(negT), "fpr_cap": FPR_CAP, "config": fraud_cfg,
    "heldout": {c: {k: float(v) for k, v in tabC[c].items()} for c in tabC}, "calibration": report(R_dep, posC, negC), "roc_auc": aucC}
print("deployed duplicate config", fraud_cfg)

# %% [markdown]
# ## D. Summary and deployment
#
# * **Long-stay risk** ships as a JSON tree ensemble evaluated by plain TypeScript (no runtime, no server).
# * **Photo model** ships as one ONNX graph run by onnxruntime-web (MIT), loaded lazily on the first photo.
# * **Duplicate filter** thresholds are written into the app configuration.
#
# Limitations: the long-stay model is trained on historical Malaysian listings and is not a causal model;
# Pawpularity is a noisy crowd signal, so predictions regress toward the mean; the duplicate benchmark covers
# the listed transforms only (rotations, screenshots and off-centre crops are not covered).
# The dog/cat probability comes from the ImageNet head and has no labelled negative benchmark here, so the app shows it only as a hint.

# %%
# Parity fixtures for the browser check: synthetic inputs only (no dataset rows or photos).
pr = np.random.RandomState(7)
fx = []
for _ in range(20):
    row = dict(Type=int(pr.randint(1, 3)), Age=int(pr.randint(0, 150)), Breed1=int(pr.choice(list(breed_vocab) + [0])),
               Gender=int(pr.randint(1, 3)), Color1=int(pr.randint(1, 8)), MaturitySize=int(pr.randint(1, 5)), FurLength=int(pr.randint(1, 4)),
               Vaccinated=int(pr.randint(1, 4)), Dewormed=int(pr.randint(1, 4)), Sterilized=int(pr.randint(1, 4)), Health=int(pr.randint(1, 4)),
               Quantity=int(pr.randint(1, 5)), Fee=int(pr.choice([0, 50, 100, 300])), Name="Fixture", PhotoAmt=float(pr.randint(0, 8)))
    X_ = base_features(pd.DataFrame([row])); X_["PhotoAmt"] = row["PhotoAmt"]; xv = X_[DEPLOY].values
    p_ = float(apply_platt(final_a.predict_proba(xv)[:, 1], platt_final)[0])
    w_ = float((final_mc.predict_proba(xv) @ MID)[0])
    fx.append({"input": row, "features": xv[0].tolist(), "risk": p_, "wait": w_})

yy, xx = np.mgrid[0:240, 0:320]
synth = np.stack([(xx * 255 // 319), (yy * 255 // 239), ((xx // 16 + yy // 16) % 2) * 200], -1).astype(np.uint8)
synth[60:180, 90:230] = [180, 90, 40]
Image.fromarray(synth).save(EXP / "parity_synth.png")
def hx(bits):
    return "".join(f"{int(''.join('1' if v else '0' for v in bits[i:i + 4]), 2):x}" for i in range(0, len(bits), 4))
hs = hashes(synth); hc = hashes(center_crop(synth, CROP_REF))
parity = {"longstay": fx, "photo": {"out": [float(v) for v in onnx_run(box_resize(synth, IMG, IMG).astype(np.uint8))],
          "hashes": [hx(h) for h in hs], "cropHashes": [hx(h) for h in hc]}}
json.dump(parity, open(EXP / "parity.json", "w"))

app_metrics = {
    "longstay": {**SUMMARY["longstay"]["deployed"], "baseline_auc": SUMMARY["longstay"]["models"]["L2 logistic (structured)"]["roc_auc"],
                 "n": len(y), "baseRate": float(y.mean()), "foldAuc": fold_auc, "wait": wait_m,
                 "topFeatures": [[k, round(float(v), 4)] for k, v in imp.head(6).items()]},
    "photo": {**SUMMARY["photo"]["deployed"], "heuristic": SUMMARY["photo"]["models"]["v1 heuristic (calibrated)"],
              "heuristicRawSpearman": SUMMARY["photo"]["heuristic_raw_spearman"], "n": len(yp), "inputSize": IMG,
              "backbone": "MobileNetV3-Small (timm, Apache-2.0)", "scoreQuantiles": photo_q,
              "labels": [{"name": r_["label"], "auc": r_["auc_mobilenet"], "prevalence": r_["prevalence"], "delta": r_["pawpularity_delta"],
                          "q": lab_q[r_["label"]]} for r_ in SUMMARY["photo"]["labels"]]},
    "duplicate": {"config": fraud_cfg, "heldout": report(R_dep, posT, negT), "v1": report(R_v1, posT, negT),
                  "testPhotos": N_FRAUD - half, "negativePairs": len(negT)},
}
json.dump(app_metrics, open(EXP / "model_metrics.json", "w"), separators=(",", ":"))
json.dump(SUMMARY, open(OUT / "metrics_summary.json", "w"), indent=1)
for f_ in sorted(EXP.iterdir()): print(f_.name, f_.stat().st_size)
print("DONE")
