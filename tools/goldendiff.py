#!/usr/bin/env python3
# Golden-image pixel regression. Two same-size PNGs (already clipped to a panel
# box by the CDP harness), one tolerance. Prints a JSON verdict on stdout.
#   python3 tools/goldendiff.py <current.png> <golden.png> <tolerance>
# meanDiff = mean over all pixels and channels of |a-b| (0..255). ok = meanDiff <= tolerance.
import sys, json
from PIL import Image, ImageChops

def main():
    if len(sys.argv) != 4:
        print(json.dumps({"ok": False, "error": "usage: goldendiff.py current golden tolerance"}))
        return 2
    cur, gold, tol = sys.argv[1], sys.argv[2], float(sys.argv[3])
    a = Image.open(cur).convert("RGB")
    b = Image.open(gold).convert("RGB")
    if a.size != b.size:
        print(json.dumps({"ok": False, "error": f"size mismatch {a.size} vs {b.size}"}))
        return 2
    d = ImageChops.difference(a, b)
    # mean absolute difference across every channel
    hist = d.histogram()  # 3 lists of 256
    total_px = a.size[0] * a.size[1]
    s = 0.0
    for ch in range(3):
        for i, n in enumerate(hist[ch * 256:(ch + 1) * 256]):
            s += i * n
    meanDiff = s / (total_px * 3.0)
    print(json.dumps({"ok": meanDiff <= tol, "meanDiff": round(meanDiff, 3),
                      "size": [a.size[0], a.size[1]], "tolerance": tol}))
    return 0

if __name__ == "__main__":
    sys.exit(main())
