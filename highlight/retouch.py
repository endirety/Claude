#!/usr/bin/env python3
"""
Subtle blemish/redness reduction inside one region of a photo (frequency separation):
spots are found as local redness above the surrounding skin tone, and only their
low-frequency color is pulled part of the way back to the skin around them.
Texture (pores, hair) is kept, so the result does not look smoothed.

usage: retouch.py in.jpg out.jpg --poly x1,y1 x2,y2 ... [--strength 0.6] [--debug dir]
"""
import argparse
import os

import cv2
import numpy as np
from scipy import ndimage


def retouch(img, pts, strength=0.6, lf_sigma=4.0, threshold=0.8):
    """Reduce redness spots inside polygon `pts` of a BGR uint8 image.
    Returns (new image, weight map, feathered region, (x0, y0, x1, y1) of the changed box)."""
    H, W = img.shape[:2]
    pts = np.asarray(pts, np.int32)
    x0, y0, bw, bh = cv2.boundingRect(pts)
    m = 80
    x0, y0 = max(0, x0 - m), max(0, y0 - m)
    x1, y1 = min(W, x0 + bw + 2 * m), min(H, y0 + bh + 2 * m)
    crop = img[y0:y1, x0:x1].astype(np.float32) / 255.0

    region = np.zeros(crop.shape[:2], np.float32)
    cv2.fillPoly(region, [pts - [x0, y0]], 1.0)
    region = cv2.GaussianBlur(region, (0, 0), 18)                # feathered edge

    lab = cv2.cvtColor(crop, cv2.COLOR_BGR2LAB)                 # L 0..100, a/b ~ -127..127
    lf = cv2.GaussianBlur(lab, (0, 0), lf_sigma)                # low-frequency layer (color/tone)
    hf = lab - lf                                               # texture layer, kept untouched

    # "typical skin" baseline: a low percentile of redness / a mid percentile of brightness
    # over a ~100px neighbourhood, so small red marks do not pull the baseline up
    def pfilt(ch, q):
        sm = cv2.resize(ch, None, fx=0.25, fy=0.25, interpolation=cv2.INTER_AREA)
        b = ndimage.percentile_filter(sm, q, size=25)
        b = cv2.resize(b, (ch.shape[1], ch.shape[0]), interpolation=cv2.INTER_CUBIC)
        return cv2.GaussianBlur(b, (0, 0), 10)
    base_a = pfilt(lf[..., 1], 40)
    base_b = pfilt(lf[..., 2], 50)
    base_L = pfilt(lf[..., 0], 60)

    red = lf[..., 1] - base_a                                   # extra redness (a*)
    dark = base_L - lf[..., 0]                                  # darker than typical skin nearby
    t = np.clip((red - threshold) / 2.5, 0, 1)
    spot = t * t * (3 - 2 * t)                                  # smoothstep
    spot = cv2.GaussianBlur(spot, (0, 0), 3)
    w = np.clip(spot * strength, 0, 1) * region

    new_lf = lf.copy()
    new_lf[..., 1] = lf[..., 1] - w * np.maximum(red, 0)                       # less red
    new_lf[..., 2] = lf[..., 2] - w * (lf[..., 2] - base_b) * 0.5              # match skin yellow
    new_lf[..., 0] = lf[..., 0] + w * np.maximum(dark, 0) * 0.7                # lift darker marks
    out = cv2.cvtColor(new_lf + hf, cv2.COLOR_LAB2BGR)
    out = np.clip(out * 255.0 + 0.5, 0, 255).astype(np.uint8)

    res = img.copy()
    res[y0:y1, x0:x1] = out
    return res, w, region, (x0, y0, x1, y1)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("src")
    ap.add_argument("dst")
    ap.add_argument("--poly", nargs="+", required=True, help="region polygon points x,y (full-res px)")
    ap.add_argument("--strength", type=float, default=0.6)
    ap.add_argument("--lf-sigma", type=float, default=4.0)
    ap.add_argument("--threshold", type=float, default=0.8)
    ap.add_argument("--debug")
    a = ap.parse_args()

    img = cv2.imread(a.src, cv2.IMREAD_COLOR)
    pts = [[int(v) for v in p.split(",")] for p in a.poly]
    res, w, region, (x0, y0, x1, y1) = retouch(img, pts, a.strength, a.lf_sigma, a.threshold)
    cv2.imwrite(a.dst, res, [cv2.IMWRITE_JPEG_QUALITY, 97])
    if a.debug:
        os.makedirs(a.debug, exist_ok=True)
        cv2.imwrite(os.path.join(a.debug, "weight.png"), (w / max(w.max(), 1e-6) * 255).astype(np.uint8))
        cv2.imwrite(os.path.join(a.debug, "region.png"), (region * 255).astype(np.uint8))
    print(f"retouched box x{x0}-{x1} y{y0}-{y1}, max weight {w.max():.2f}, mean in region {w[region > 0.5].mean():.3f}")


if __name__ == "__main__":
    main()
