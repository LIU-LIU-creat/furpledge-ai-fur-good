"""Create local-only parity samples from a few starter photos (stored under data/, never shipped)."""
import json, sys
from pathlib import Path
import numpy as np, pandas as pd, onnxruntime as ort
from PIL import Image, ImageOps
root = Path(__file__).resolve().parent.parent
src = (root / "modeling/furpledge_pipeline.py").read_text()
a = src.index("CANON = 128"); b = src.index("def _lap")
ns = {"np": np, "Image": Image, "ImageOps": ImageOps}; exec(src[a:b], ns)
out = root / "data/parity"; out.mkdir(exist_ok=True)
paw = pd.read_csv(root / "data/petfinder-pawpularity-score/train.csv")
sess = ort.InferenceSession(str(root / "modeling/exports/photo_model.onnx"), providers=["CPUExecutionProvider"])
def hx(bits): return "".join(f"{int(''.join('1' if v else '0' for v in bits[i:i+4]), 2):x}" for i in range(0, len(bits), 4))
res = []
for k, i in enumerate(paw.Id.sample(6, random_state=1)):
    p = root / f"data/petfinder-pawpularity-score/train/{i}.jpg"
    im = ns["load_rgb"](p)
    Image.fromarray(im).save(out / f"p{k}.png")
    x = ns["box_resize"](im, 160, 160).transpose(2, 0, 1)[None].astype(np.float32)
    res.append({"png": str(out / f"p{k}.png"), "jpg": str(p), "out": sess.run(None, {"image": x})[0][0].tolist(),
                "hashes": [hx(h) for h in ns["hashes"](im)], "cropHashes": [hx(h) for h in ns["hashes"](ns["center_crop"](im, 0.15))]})
json.dump(res, open(out / "photos.json", "w"))
