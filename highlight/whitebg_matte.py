#!/usr/bin/env python3
"""
Turn a background-removed photo that was exported flattened onto white (no transparency) back
into a clean RGBA cut-out, using the original photo it was made from.

The flattened image is   flat = a * photo + (1 - a) * white   with `a` the editor's matte, so
once the original is aligned to it (SIFT + similarity fit) `a` can be solved pixel by pixel and
the editor's outline is kept exactly. The foreground colour is then re-estimated from the
original with that matte (pymatting), so edges carry no white or wall fringe on a dark
background. Optionally a region is retouched first (retouch.py), on the original photo, so the
retouch sees the same surroundings it was tuned on.

The original is converted to sRGB first when it carries an ICC profile (phone photos are often
Display P3), as online editors do on export.

usage: whitebg_matte.py original.jpg flat.png out.png [--scale 0.5]
                        [--retouch x1,y1 x2,y2 ... [--strength 0.6]] [--debug dir]
       the retouch polygon is in original-photo pixels; out.png has the original's framing
       (times --scale), so it lines up with the photo.
"""
import argparse
import io
import os

import cv2
import numpy as np
from PIL import Image, ImageCms, ImageOps

from retouch import retouch


def load_srgb(path):
    im = Image.open(path)
    icc = im.info.get("icc_profile")
    im = ImageOps.exif_transpose(im).convert("RGB")
    if icc:
        src = ImageCms.ImageCmsProfile(io.BytesIO(icc))
        im = ImageCms.profileToProfile(im, src, ImageCms.createProfile("sRGB"),
                                       renderingIntent=ImageCms.Intent.RELATIVE_COLORIMETRIC, outputMode="RGB")
    return np.asarray(im)


def h3(M):
    return np.vstack([M, [0.0, 0.0, 1.0]])


def compose(*Ms):
    """compose(B, A): the 2x3 affine map that applies A first, then B"""
    R = np.eye(3)
    for M in Ms:
        R = R @ h3(M)
    return R[:2]


def resize_map(src_wh, dst_wh):
    """2x3 map from source to destination pixel coordinates for cv2.resize (pixel centres)"""
    fx, fy = dst_wh[0] / src_wh[0], dst_wh[1] / src_wh[1]
    return np.array([[fx, 0, 0.5 * fx - 0.5], [0, fy, 0.5 * fy - 0.5]])


def align(orig, flat):
    """2x3 similarity transform mapping original-photo pixels to flattened-image pixels."""
    k = 1400 / max(flat.shape[:2])
    cs = cv2.resize(flat, None, fx=k, fy=k, interpolation=cv2.INTER_AREA)
    os_ = cv2.resize(orig, (round(orig.shape[1] * k * flat.shape[0] / orig.shape[0]), cs.shape[0]),
                     interpolation=cv2.INTER_AREA)
    cg, og = cv2.cvtColor(cs, cv2.COLOR_RGB2GRAY), cv2.cvtColor(os_, cv2.COLOR_RGB2GRAY)
    mask = cv2.erode((cg < 250).astype(np.uint8), np.ones((9, 9), np.uint8)) * 255   # subject only
    sift = cv2.SIFT_create(6000)
    k1, d1 = sift.detectAndCompute(og, None)
    k2, d2 = sift.detectAndCompute(cg, mask)
    good = [m for m, n in cv2.BFMatcher().knnMatch(d1, d2, k=2) if m.distance < 0.7 * n.distance]
    p1 = np.float32([k1[m.queryIdx].pt for m in good])
    p2 = np.float32([k2[m.trainIdx].pt for m in good])
    M, inl = cv2.estimateAffinePartial2D(p1, p2, method=cv2.RANSAC, ransacReprojThreshold=1.5,
                                         maxIters=20000, confidence=0.999)
    Ro = resize_map(orig.shape[1::-1], og.shape[1::-1])
    Rc = resize_map(flat.shape[1::-1], cg.shape[1::-1])
    A = compose(cv2.invertAffineTransform(Rc), M.astype(np.float64), Ro)
    ok = inl[:, 0] > 0
    res = np.hypot(*((p1[ok] @ M[:, :2].T + M[:, 2]) - p2[ok]).T) / k
    print(f"aligned on {int(ok.sum())}/{len(good)} matches, scale {np.hypot(A[0, 0], A[1, 0]):.5f}, "
          f"rotation {np.degrees(np.arctan2(A[1, 0], A[0, 0])):.3f} deg, offset {A[0, 2]:.2f},{A[1, 2]:.2f}, "
          f"median residual {np.median(res):.2f} px")
    return A


def solve_alpha(flat, orig_on_flat, eps=1e-3):
    """flat = a*orig + (1-a)*white  ->  a, least squares over the three channels.
    Where the photo is itself near white the solve leans to 'opaque' (eps), which is right
    inside the subject (white logos) and is overridden by the exact-white test outside it."""
    C = flat.astype(np.float32) / 255
    S = orig_on_flat.astype(np.float32) / 255
    ones = 1 - S
    t = ((C - S) * ones).sum(2) / ((ones * ones).sum(2) + eps)       # = 1 - a
    a = np.clip(1 - t, 0, 1)
    a[np.all(flat == 255, axis=2)] = 0                                 # the editor's fully clear pixels
    fit = a[..., None] * S + (1 - a[..., None])
    resid = np.abs(fit - C).max(2) * 255
    return a, resid


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("orig")
    ap.add_argument("flat")
    ap.add_argument("out")
    ap.add_argument("--scale", type=float, default=0.5, help="output size relative to the original photo")
    ap.add_argument("--retouch", nargs="+", help="polygon x,y ... (original-photo px) to retouch")
    ap.add_argument("--strength", type=float, default=0.6)
    ap.add_argument("--debug")
    a = ap.parse_args()

    orig = load_srgb(a.orig)
    flat = np.asarray(Image.open(a.flat).convert("RGB"))
    Ho, Wo = orig.shape[:2]
    Hf, Wf = flat.shape[:2]
    A = align(orig, flat)

    # matte, solved on the flattened image's own pixel grid
    orig_on_flat = cv2.warpAffine(orig, A, (Wf, Hf), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
    alpha_f, resid = solve_alpha(flat, orig_on_flat)
    edge = (alpha_f > 0.05) & (alpha_f < 0.95)
    print(f"matte: {edge.sum()} edge px, fit residual on edges median {np.median(resid[edge]):.2f} "
          f"p95 {np.percentile(resid[edge], 95):.2f} (8-bit levels)")

    # retouch on the original photo (real background around the region), full resolution
    if a.retouch:
        pts = [[int(v) for v in p.split(",")] for p in a.retouch]
        bgr, w, _, box = retouch(cv2.cvtColor(orig, cv2.COLOR_RGB2BGR), pts, a.strength)
        orig = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)
        print(f"retouched box {box}, max weight {w.max():.2f}")

    # down to the output grid (original framing * scale), keeping pixel centres registered
    Wout, Hout = round(Wo * a.scale), round(Ho * a.scale)
    k = a.scale / np.hypot(A[0, 0], A[1, 0])                   # flattened px -> output px (approx.)
    pre = cv2.resize(alpha_f, (round(Wf * k), round(Hf * k)), interpolation=cv2.INTER_AREA)
    out_to_pre = compose(resize_map((Wf, Hf), pre.shape[1::-1]), A,
                         cv2.invertAffineTransform(resize_map((Wo, Ho), (Wout, Hout))))
    alpha = np.clip(cv2.warpAffine(pre, out_to_pre, (Wout, Hout), flags=cv2.INTER_LINEAR | cv2.WARP_INVERSE_MAP,
                                   borderValue=0), 0, 1)
    # the solve is noisy by a level or two where flat ~= photo: snap that to clean 0 / 1, and make
    # everything well inside the outline opaque (white logos on a shirt solve poorly)
    alpha = np.clip((alpha - 0.004) / (0.985 - 0.004), 0, 1)
    clear = (alpha < 0.5).astype(np.uint8)
    depth = cv2.distanceTransform(1 - clear, cv2.DIST_L2, 5)
    alpha = np.maximum(alpha, np.clip((depth - 4) / 12, 0, 1)).astype(np.float32)
    img = cv2.resize(orig, (Wout, Hout), interpolation=cv2.INTER_AREA).astype(np.float64) / 255

    from pymatting import estimate_foreground_ml
    F = estimate_foreground_ml(img, alpha.astype(np.float64))
    rgba = np.dstack([np.clip(F * 255 + 0.5, 0, 255), alpha * 255 + 0.5]).astype(np.uint8)
    Image.fromarray(rgba, "RGBA").save(a.out)
    print(f"wrote {a.out} {Wout}x{Hout}")

    if a.debug:
        os.makedirs(a.debug, exist_ok=True)
        cv2.imwrite(os.path.join(a.debug, "alpha.png"), (alpha * 255).astype(np.uint8))
        bg = np.array([10, 40, 22], np.float64) / 255
        comp = F * alpha[..., None] + bg * (1 - alpha[..., None])
        cv2.imwrite(os.path.join(a.debug, "on_dark.png"),
                    cv2.cvtColor((comp * 255).astype(np.uint8), cv2.COLOR_RGB2BGR))
        cv2.imwrite(os.path.join(a.debug, "resid.png"), np.clip(resid * 10, 0, 255).astype(np.uint8))


if __name__ == "__main__":
    main()
