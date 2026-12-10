"""Lengthen inner pauses of a syllable clip: every inner gap (silencedetect -40dB, >=0.12s) becomes >=0.45s."""
import re, subprocess, sys
src, dst = sys.argv[1], sys.argv[2]
log = subprocess.run(["ffmpeg", "-i", src, "-af", "silencedetect=n=-40dB:d=0.12", "-f", "null", "-"], capture_output=True, text=True).stderr
starts = [float(x) for x in re.findall(r"silence_start: ([\d.]+)", log)]
ends = [float(x) for x in re.findall(r"silence_end: ([\d.]+)", log)]
dur = float(subprocess.check_output(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", src]))
gaps = [(s, e) for s, e in zip(starts, ends) if s > 0.05 and e < dur - 0.05]
cuts, parts, prev = [], [], 0.0
for s, e in gaps:
    mid = (s + e) / 2; extra = max(0.0, 0.45 - (e - s))
    cuts.append((prev, mid, extra)); prev = mid
cuts.append((prev, dur, 0.0))
filt = "".join(f"[0:a]atrim={a}:{b},asetpts=PTS-STARTPTS,apad=pad_dur={x}[p{i}];" for i, (a, b, x) in enumerate(cuts))
filt += "".join(f"[p{i}]" for i in range(len(cuts))) + f"concat=n={len(cuts)}:v=0:a=1[o]"
subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", src, "-filter_complex", filt, "-map", "[o]", "-b:a", "96k", dst], check=True)
print(dst, len(gaps), "gaps")
