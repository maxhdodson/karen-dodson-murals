"""look.py <out.npz>   Looks at every photo once with two open image models and measures light, sharpness and grain.
Recognizes nobody: a photo only gets a score for "people are visible". Runs on GitHub's free runner."""
import io, json, sys
import numpy as np, torch
from PIL import Image, ImageOps
from transformers import AutoModel, AutoProcessor

MODELS = {"siglip2": "google/siglip2-base-patch16-256", "clip": "openai/clip-vit-large-patch14", "dino": "facebook/dinov2-base"}   # Apache 2.0, MIT, Apache 2.0
read = lambda n: json.load(open(f"content/{n}.json", encoding="utf-8"))
prompts = json.load(open("tools/helper/prompts.json", encoding="utf-8"))
texts = [t for group in prompts.values() for ts in group.values() for t in ts]
images = list(dict.fromkeys([m["image"] for m in read("murals")["murals"]] + [r["image"] for r in read("removed")["photos"]]
                            + [i for p in read("inbox")["posts"] for i in p["photos"]]))

def measure(im):
    w, h = im.size
    g = im.convert("L"); g.thumbnail((1024, 1024), Image.LANCZOS)
    a = np.asarray(g, np.float32); rgb = im.copy(); rgb.thumbnail((512, 512)); c = np.asarray(rgb.convert("RGB"), np.float32)
    lap = np.abs(4 * a[1:-1, 1:-1] - a[:-2, 1:-1] - a[2:, 1:-1] - a[1:-1, :-2] - a[1:-1, 2:])
    gx, gy = a[1:-1, 2:] - a[1:-1, :-2], a[2:, 1:-1] - a[:-2, 1:-1]
    grad = np.hypot(gx, gy)
    T = 64
    tiles = [(lap[y:y+T, x:x+T], grad[y:y+T, x:x+T], a[y+1:y+T+1, x+1:x+T+1]) for y in range(0, lap.shape[0]-T+1, T) for x in range(0, lap.shape[1]-T+1, T)]
    sharp = np.array([np.percentile(t[1], 99) for t in tiles]); edge = np.array([np.percentile(t[0], 99.5) for t in tiles])
    flat = sorted((float(t[1].mean()), float(np.median(t[0])), float(t[2].mean())) for t in tiles if 25 < t[2].mean() < 235)[: max(3, len(tiles) // 10)] or [(0, 0, 0)]
    full = np.asarray(im.convert("L").crop((w//4, h//4, w*3//4, h*3//4)), np.float32)
    fl = np.abs(4 * full[1:-1, 1:-1] - full[:-2, 1:-1] - full[2:, 1:-1] - full[1:-1, :-2] - full[1:-1, 2:])
    blown = (c.min(2) > 250)
    return [w, h, a.mean(), *np.percentile(a, [1, 5, 25, 50, 75, 95, 99]), np.percentile(sharp, 90), np.percentile(sharp, 50), np.percentile(edge, 90), np.percentile(edge, 50),
            np.median([f[1] for f in flat]), np.median([f[0] for f in flat]), np.percentile(fl, 99.5), np.median(fl), blown.mean(), (c.max(2) - c.min(2)).mean(), c[..., 0].mean(), c[..., 2].mean()]
NAMES = "w h mean p1 p5 p25 p50 p75 p95 p99 sharp90 sharp50 edge90 edge50 grain flatgrad fulledge fullmed blown colour red blue".split()

load = lambda i: ImageOps.exif_transpose(Image.open(i)).convert("RGB")
out = {"images": np.array(images), "texts": np.array(texts), "measures": np.array([measure(load(i)) for i in images], np.float32), "names": np.array(NAMES)}
print(len(images), "photos measured", flush=True)
unit = lambda v: torch.nn.functional.normalize((v if torch.is_tensor(v) else v.pooler_output).float(), dim=-1).numpy()
with torch.inference_mode():
    for name, repo in MODELS.items():
        model, proc = AutoModel.from_pretrained(repo).eval(), AutoProcessor.from_pretrained(repo)
        rows = []
        for k in range(0, len(images), 16):
            px = proc(images=[load(i) for i in images[k:k+16]], return_tensors="pt")
            rows.append(unit(model(**px) if name == "dino" else model.get_image_features(**px)))
        out[name] = np.concatenate(rows).astype(np.float16)
        if name != "dino":
            tx = proc(text=texts, return_tensors="pt", padding="max_length" if name == "siglip2" else True, truncation=True, **({"max_length": 64} if name == "siglip2" else {}))
            out[name + "_text"] = unit(model.get_text_features(**tx)).astype(np.float32)
        print(name, "done", flush=True); del model
np.savez_compressed(sys.argv[1], **out)
