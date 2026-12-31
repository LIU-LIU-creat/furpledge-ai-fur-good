"""Python reference for the Commercial-Clean photo model: features + 13 outputs on the parity images."""
import json
from pathlib import Path
import numpy as np
from PIL import Image, ImageOps
root = Path(__file__).resolve().parent.parent
nb = json.loads((root / "notebooks/furpledge_modeling.ipynb").read_text())
src14 = "".join(nb["cells"][14]["source"])
ns = {"np": np, "Image": Image, "ImageOps": ImageOps}
exec(src14, ns)
model = json.loads((root / "modeling/exports/photo_handcrafted_model.json").read_text())
W = np.array(model["weights"]); b = np.array(model["bias"])
def run(path):
    im = ns["load_rgb"](path)
    names, fv = ns["image_features"](im)
    assert names == model["features"]
    z = W @ fv + b
    out = [float(z[0])] + [float(1 / (1 + np.exp(-v))) for v in z[1:]]
    return {"names": names, "features": fv.tolist(), "out": out, "size": [im.shape[1], im.shape[0]]}
files = [root / "modeling/exports/parity_synth.png"] + [root / f"data/parity/p{k}.png" for k in range(6)] + [root / "data/parity/crop.png"]
files += sorted((root / "app/public/samples").glob("*.jpg"))
res = {str(f.relative_to(root)): run(f) for f in files}
json.dump(res, open(root / "modeling/exports/handcrafted_parity.json", "w"))
for k, v in res.items():
    print(k, v["size"], np.round(v["out"], 4).tolist())
