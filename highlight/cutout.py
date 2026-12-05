#!/usr/bin/env python3
"""
Cut a person out of a plain-background photo: GrabCut for the rough mask, then
closed-form alpha matting (pymatting) on a trimap for soft hair edges, then
foreground color estimation so no background color bleeds into the edges.

usage: cutout.py photo.jpg out.png --rect x,y,w,h [--height 1400] [--bg-poly x,y ...]
       (rect / polygons in full-resolution photo pixels)
"""
import argparse

import cv2
import numpy as np
from pymatting import estimate_alpha_cf, estimate_foreground_ml


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("src")
    ap.add_argument("dst")
    ap.add_argument("--rect", required=True)
    ap.add_argument("--height", type=int, default=1400)
    ap.add_argument("--bg-poly", nargs="*", default=[], help="extra definite-background polygon")
    ap.add_argument("--band", type=int, default=10, help="unknown band half-width (working px)")
    ap.add_argument("--debug")
    a = ap.parse_args()

    full = cv2.imread(a.src, cv2.IMREAD_COLOR)
    s = a.height / full.shape[0]
    img = cv2.resize(full, None, fx=s, fy=s, interpolation=cv2.INTER_AREA)
    h, w = img.shape[:2]
    rx, ry, rw, rh = [int(round(int(v) * s)) for v in a.rect.split(",")]

    mask = np.full((h, w), cv2.GC_BGD, np.uint8)
    mask[ry:ry + rh, rx:rx + rw] = cv2.GC_PR_FGD
    if a.bg_poly:
        pts = (np.array([[int(v) for v in p.split(",")] for p in a.bg_poly]) * s).astype(np.int32)
        cv2.fillPoly(mask, [pts], cv2.GC_BGD)
    bgd, fgd = np.zeros((1, 65)), np.zeros((1, 65))
    cv2.grabCut(img, mask, None, bgd, fgd, 6, cv2.GC_INIT_WITH_MASK)
    fg = np.isin(mask, [cv2.GC_FGD, cv2.GC_PR_FGD]).astype(np.uint8)
    # keep the largest connected blob, fill holes
    n, lab, stats, _ = cv2.connectedComponentsWithStats(fg)
    if n > 1:
        fg = (lab == 1 + np.argmax(stats[1:, cv2.CC_STAT_AREA])).astype(np.uint8)
    fg = cv2.morphologyEx(fg, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 9)))

    k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * a.band + 1, 2 * a.band + 1))
    sure_fg = cv2.erode(fg, k)
    sure_bg = 1 - cv2.dilate(fg, k)
    trimap = np.full((h, w), 0.5)
    trimap[sure_fg == 1] = 1.0
    trimap[sure_bg == 1] = 0.0
    # bottom edge of the photo cuts through the body: keep it solid foreground
    trimap[h - 3:, :][fg[h - 3:, :] == 1] = 1.0

    rgb = cv2.cvtColor(img, cv2.COLOR_BGR2RGB).astype(np.float64) / 255.0
    alpha = estimate_alpha_cf(rgb, trimap)
    alpha = np.clip(alpha, 0, 1)
    fgc = estimate_foreground_ml(rgb, alpha)
    out = np.dstack([np.clip(fgc, 0, 1), alpha])
    out = (out * 255 + 0.5).astype(np.uint8)
    cv2.imwrite(a.dst, cv2.cvtColor(out, cv2.COLOR_RGBA2BGRA))
    if a.debug:
        cv2.imwrite(a.debug, (trimap * 255).astype(np.uint8))
    print(f"cutout {w}x{h}, foreground {alpha.mean():.1%} of frame")


if __name__ == "__main__":
    main()
