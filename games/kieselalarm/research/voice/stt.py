import json, sys, base64, urllib.request
from concurrent.futures import ThreadPoolExecutor
def stt(path):
    uri = "data:audio/mpeg;base64," + base64.b64encode(open(path, "rb").read()).decode()
    body = {"audio_url": uri, "language": "de", "task": "transcribe", "chunk_level": "none"}
    req = urllib.request.Request("https://fal.run/fal-ai/whisper", data=json.dumps(body).encode(), headers={"Content-Type": "application/json"})
    try: return path, json.load(urllib.request.urlopen(req, timeout=180)).get("text", "").strip()
    except urllib.error.HTTPError as e: return path, "ERR %s %s" % (e.code, e.read()[:200])
with ThreadPoolExecutor(8) as ex:
    res = dict(ex.map(stt, sys.argv[1:]))
json.dump(res, open("whisper-check.json", "w"), ensure_ascii=False, indent=1)
for k, v in res.items(): print(k.split("/")[-1], "=>", v)
