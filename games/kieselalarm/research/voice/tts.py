"""Usage: tts.py MODEL OUT.mp3 'JSON'  -> calls fal.run, downloads audio, logs call."""
import json, sys, urllib.request, time
model, out, payload = sys.argv[1], sys.argv[2], json.loads(sys.argv[3])
req = urllib.request.Request("https://fal.run/" + model, data=json.dumps(payload).encode(),
                             headers={"Content-Type": "application/json"})
t = time.time()
try:
    resp = json.load(urllib.request.urlopen(req, timeout=180))
except urllib.error.HTTPError as e:
    print("HTTP", e.code, e.read()[:500].decode(errors="replace")); sys.exit(1)
url = resp["audio"]["url"]
urllib.request.urlretrieve(url, out)
with open("fal-calls.jsonl", "a") as f:
    f.write(json.dumps({"model": model, "out": out, "payload": payload, "secs": round(time.time()-t, 1)}, ensure_ascii=False) + "\n")
print("ok", out, round(time.time()-t, 1), "s", {k: v for k, v in resp.items() if k != "audio"} if len(str(resp)) < 400 else "")
