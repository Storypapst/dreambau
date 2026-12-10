#!/usr/bin/env python3
"""PROTOTYPE helper: call a fal.ai image model through the session proxy, save images, log to calls.jsonl.
Usage: gen.py <tag> <model> <prompt_file> [json_overrides]
No API key is read or written: the network proxy injects auth for fal.run."""
import json, sys, time, urllib.request, pathlib, os

ROOT = pathlib.Path(__file__).resolve().parent.parent
RAW = ROOT / "raw"; LOG = ROOT / "calls.jsonl"

# Estimated USD per image (from fal model pages, Dec 2026). Token-billed models use usage when returned.
PRICE = {
  "blackforestlabs/flux-3.1/text-to-image": {"1k": 0.015, "2k": 0.04, "4k": 0.11},
  "google/nano-banana-3": None, "google/nano-banana-3/edit": None,
  "google/nano-banana-2.1": 0.04,
  "blackforestlabs/flux-3.1/edit-image": {"1k": 0.03, "2k": 0.06, "4k": 0.28},
  "bytedance/seedream/v5.5/text-to-image": 0.04, "bytedance/seedream/v5.5/edit": 0.04, "google/nano-banana-2.1/edit": 0.04,
}
NB3_IMG_OUT = 35.294e-6; NB3_IN = 1.764e-6; NB3_TXT_OUT = 8.823e-6
NB3_TOKENS = {"1K": 1120, "2K": 1680, "4K": 2520}  # fallback estimate of output image tokens

def est(model, args, data, n):
    u = data.get("usage") or {}
    if model.startswith("google/nano-banana-3"):
        if u:
            cost = (u.get("input_tokens", 0) * NB3_IN + u.get("output_image_tokens", u.get("image_tokens", 0)) * NB3_IMG_OUT
                    + u.get("output_text_tokens", u.get("reasoning_tokens", 0)) * NB3_TXT_OUT)
            if cost > 0: return round(cost, 4), "usage"
        return round(n * NB3_TOKENS.get(args.get("resolution", "1K"), 1120) * NB3_IMG_OUT + 0.01, 4), "estimate"
    p = PRICE.get(model)
    if isinstance(p, dict): return round(n * p[args.get("resolution", "1k")], 4), "list"
    if p: return round(n * p, 4), "list"
    return None, "unknown"

def main():
    tag, model, pfile = sys.argv[1:4]
    over = json.loads(sys.argv[4]) if len(sys.argv) > 4 else {}
    prompt = pathlib.Path(pfile).read_text().strip()
    import base64, mimetypes
    ref_files = over.pop("ref_files", [])
    if ref_files:
        over["image_urls"] = [f"data:{mimetypes.guess_type(f)[0]};base64," + base64.b64encode(pathlib.Path(f).read_bytes()).decode() for f in ref_files]
    args = {"prompt": prompt, **over}
    req = urllib.request.Request(f"https://fal.run/{model}", data=json.dumps(args).encode(),
                                 headers={"Content-Type": "application/json"})
    t = time.time()
    try:
        with urllib.request.urlopen(req, timeout=600) as r: data = json.load(r)
    except urllib.error.HTTPError as e:
        body = e.read().decode()[:800]
        LOG.open("a").write(json.dumps({"ts": time.strftime("%FT%T"), "tag": tag, "model": model, "args": {k: v for k, v in args.items() if k != "prompt"},
                            "prompt_file": str(pfile), "prompt": prompt, "error": f"{e.code} {body}", "cost_usd": 0}) + "\n")
        print("ERROR", e.code, body); sys.exit(1)
    imgs = data.get("images", [])
    files = []
    for i, im in enumerate(imgs):
        ext = (im.get("content_type") or "image/png").split("/")[-1].replace("jpeg", "jpg")
        f = RAW / f"{tag}-{i}.{ext}"
        urllib.request.urlretrieve(im["url"], f); files.append(f.name)
    cost, how = est(model, args, data, len(imgs))
    rec = {"ts": time.strftime("%FT%T"), "tag": tag, "model": model, "args": {k: v for k, v in args.items() if k not in ("prompt", "image_urls")},
           "refs": ref_files, "prompt": prompt, "files": files, "seconds": round(time.time() - t, 1),
           "usage": data.get("usage"), "cost_usd": cost, "cost_basis": how}
    LOG.open("a").write(json.dumps(rec) + "\n")
    print(json.dumps({"files": files, "cost": cost, "basis": how, "usage": data.get("usage"), "s": rec["seconds"]}))

main()
