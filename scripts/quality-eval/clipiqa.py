"""
Al doilea judecător pentru calitate: CLIP (ce rulează deja Cherrypic pe fiecare poză), întrebat
direct „clară sau mișcată?”, „bine luminată sau întunecată?” (metoda CLIP-IQA, fraze opuse;
fără greutăți noi, licența CLIP e MIT). Pe 400 de poze COCO val2017, fiecare stricată controlat
(mișcată, tremurată, întunecată, noapte cu lumini, fundal topit, neagră), comparăm:
  - motorul de acum (măsurătorile din measure.py, judecate în src/core/qualityJudge.ts);
  - CLIP singur;
  - cele două împreună, cu regula asimetrică: respingem doar când AMÂNDOI văd cusurul.
Scrie quality-clip.json (fixture pentru testul TS) și vectorii text aleși (float16, base64).
Rulează doar în CI (scripts/quality-eval/**), nu intră în aplicație.
"""
import base64, io, json, os, random, sys, zipfile, urllib.request
import numpy as np, torch
from PIL import Image
from transformers import CLIPModel, CLIPProcessor, CLIPTokenizer

sys.path.insert(0, os.path.dirname(__file__))
from measure import measure, variants  # aceleași formule ca pe telefon

N = int(os.environ.get("N", "400"))
OUT = os.environ.get("GITHUB_STEP_SUMMARY", "/dev/stdout")
random.seed(7)
torch.set_num_threads(4)

def get(url):
    with urllib.request.urlopen(url, timeout=180) as r: return r.read()

z = zipfile.ZipFile(io.BytesIO(get("http://images.cocodataset.org/annotations/annotations_trainval2017.zip")))
inst = json.loads(z.read("annotations/instances_val2017.json"))
imgs = {i["id"]: i for i in inst["images"]}
people = {a["image_id"] for a in inst["annotations"] if a["category_id"] == 1}
ids = sorted(imgs)
withP = random.sample([i for i in ids if i in people], int(N * 0.6))
noP = random.sample([i for i in ids if i not in people], N - len(withP))
pick = withP + noP

cm = CLIPModel.from_pretrained("openai/clip-vit-base-patch32").eval()
cp = CLIPProcessor.from_pretrained("openai/clip-vit-base-patch32")
tok = CLIPTokenizer.from_pretrained("openai/clip-vit-base-patch32")

def emb_txt(ts):
    with torch.no_grad():
        t = tok(ts, padding=True, return_tensors="pt")
        v = cm.text_projection(cm.text_model(**t).pooler_output)
    v = torch.nn.functional.normalize(v, dim=-1).numpy().mean(0)
    return v / np.linalg.norm(v)

def emb_imgs(pics):
    with torch.no_grad():
        v = cm.visual_projection(cm.vision_model(pixel_values=cp(images=pics, return_tensors="pt")["pixel_values"]).pooler_output)
    return torch.nn.functional.normalize(v, dim=-1).numpy()

# Fraze opuse (mai multe formulări, media lor). Prima = „bine”, a doua = „cusur”.
PAIRS = {
    "sharp": (["a sharp photo", "a sharp, in-focus photo", "a crisp, clear photo", "a photo in focus"],
              ["a blurry photo", "a blurry, out-of-focus photo", "a photo with motion blur", "a shaky, blurred photo"]),
    "light": (["a well-exposed photo", "a bright, well-lit photo", "a photo with good lighting", "a night photo with city lights"],
              ["an underexposed photo", "a very dark photo", "a photo that is too dark to see", "a black photo"]),
    "good": (["a good photo", "a high quality photo", "a nice photo worth keeping"],
             ["a bad photo", "a low quality photo", "an accidental photo taken by mistake"]),
}
V = {k: (emb_txt(p), emb_txt(n)) for k, (p, n) in PAIRS.items()}
# Frazele pe care le folosește aplicația acum (src/core/clip/clipLabels.json → qkeys / q).
lab = json.load(open("src/core/clip/clipLabels.json"))
QK = lab["qkeys"]
Q = np.frombuffer(base64.b64decode(lab["q"]), dtype=np.float16).astype(np.float32).reshape(len(QK) * 2, 512)
def app_parts(e):
    return {f"q_{k}": round(float(1 / (1 + np.exp(-(e @ Q[2 * i] - e @ Q[2 * i + 1]) * 100))), 4) for i, k in enumerate(QK)}

def probs(e):
    out = {}
    for k, (p, n) in V.items():
        a, b = 100 * (e @ p), 100 * (e @ n)
        out[k] = 1 / (1 + np.exp(b - a))
    return out

rows = []
for k in range(0, len(pick), 8):
    batch = pick[k:k + 8]
    pics = [Image.open(io.BytesIO(get(f"http://images.cocodataset.org/val2017/{imgs[i]['file_name']}"))).convert("RGB") for i in batch]
    for iid, img in zip(batch, pics):
        vs = variants(img)
        E = emb_imgs(list(vs.values()))
        for (name, v), e in zip(vs.items(), E):
            m = measure(v)
            q = probs(e)
            rows.append({"id": iid, "people": iid in people, "variant": name, **m,
                         "clipSharp": round(float(q["sharp"]), 4), "clipLight": round(float(q["light"]), 4), "clipGood": round(float(q["good"]), 4), **app_parts(e)})
    print(f"{min(k + 8, len(pick))}/{len(pick)}", flush=True)

json.dump(rows, open("quality-clip.json", "w"))

def auc(pos, neg):
    pos, neg = np.asarray(pos), np.asarray(neg)
    s = np.concatenate([pos, neg]); r = s.argsort().argsort() + 1
    return float((r[:len(pos)].sum() - len(pos) * (len(pos) + 1) / 2) / (len(pos) * len(neg)))

by = {}
for r in rows: by.setdefault(r["variant"], []).append(r)
lines = ["## CLIP ca al doilea judecător de calitate (COCO val2017, %d poze)" % len(pick), "",
         "AUC = cât de bine desparte poza bună de cea stricată (1 = perfect, 0,5 = la întâmplare).", "",
         "| stricăciune | claritate (motorul) | CLIP clară | app: sharp | lumină (expunere) | CLIP lumină | app: exposure | CLIP bună | app: accident |", "|---|---|---|---|---|---|---|---|---|"]
orig = by["original"]
for name, rs in by.items():
    if name == "original": continue
    lines.append(f"| {name} | {auc([o['sharpness'] for o in orig], [x['sharpness'] for x in rs]):.2f} | "
                 f"{auc([o['clipSharp'] for o in orig], [x['clipSharp'] for x in rs]):.2f} | "
                 f"{auc([o['q_sharp'] for o in orig], [x['q_sharp'] for x in rs]):.2f} | "
                 f"{auc([o['exposure'] for o in orig], [x['exposure'] for x in rs]):.2f} | "
                 f"{auc([o['clipLight'] for o in orig], [x['clipLight'] for x in rs]):.2f} | "
                 f"{auc([o['q_exposure'] for o in orig], [x['q_exposure'] for x in rs]):.2f} | "
                 f"{auc([o['clipGood'] for o in orig], [x['clipGood'] for x in rs]):.2f} | "
                 f"{auc([o['q_accident'] for o in orig], [x['q_accident'] for x in rs]):.2f} |")
lines.append("")
for name in ("original", "bokeh", "night", "blur", "shake", "dark", "black"):
    rs = by[name]
    pct = lambda key: " / ".join(f"{np.percentile([x[key] for x in rs], q):.2f}" for q in (5, 25, 50, 75, 95))
    lines.append(f"- {name}: app sharp p5/25/50/75/95 {pct('q_sharp')} · app exposure {pct('q_exposure')} · CLIP clară {pct('clipSharp')} · CLIP lumină {pct('clipLight')}")
def b64(v): return base64.b64encode(v.astype(np.float16).tobytes()).decode()
lines += ["", "```"] + [f"{k.upper()}_POS={b64(p)}\n{k.upper()}_NEG={b64(n)}" for k, (p, n) in V.items()] + ["```"]
txt = "\n".join(lines); print(txt); open(OUT, "a").write(txt + "\n")
json.dump({k: {"pos": b64(p), "neg": b64(n)} for k, (p, n) in V.items()}, open("quality-clip-vectors.json", "w"))
