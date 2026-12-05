#!/usr/bin/env python3
"""
Video-game style "this is him" marker: a neon green downward triangle with soft rounded
corners, a dark rim (so it reads on green grass) and a glow; pops in, bobs, then fades out.

Used by render.py; the sprite is drawn once per size and composited per frame.
"""
import functools
import math

import cv2
import numpy as np

NEON = np.array([57, 255, 20], np.float32) / 255.0      # #39FF14
LIGHT = np.array([190, 255, 160], np.float32) / 255.0   # top of the fill gradient
RIM = np.array([0, 28, 4], np.float32) / 255.0


@functools.lru_cache(maxsize=64)
def sprite(width):
    """RGBA (float32, premultiplied by nothing) layers for an arrow `width` px wide.
    Returns (glow_rgba, body_rgba, tip_xy) with the tip (point of the triangle) at tip_xy."""
    S = 4                                    # supersampling
    w = width * S
    h = int(round(width * 0.86)) * S
    pad = int(width * 1.1) * S
    Wc, Hc = w + 2 * pad, h + 2 * pad
    r = max(1, int(w * 0.10))               # corner rounding radius
    # triangle inset by r, then grown by a disk of radius r -> rounded corners
    tri = np.array([[pad + r * 1.7, pad + r], [pad + w - r * 1.7, pad + r], [pad + w / 2, pad + h - r * 2.0]],
                   np.float32)
    m = np.zeros((Hc, Wc), np.uint8)
    cv2.fillPoly(m, [np.round(tri).astype(np.int32)], 255, lineType=cv2.LINE_AA)
    k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1))
    fill = cv2.dilate(m, k).astype(np.float32) / 255.0
    rimw = max(2 * S, int(w * 0.07))
    k2 = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * rimw + 1, 2 * rimw + 1))
    rim = cv2.dilate((fill * 255).astype(np.uint8), k2).astype(np.float32) / 255.0

    def down(a):
        return cv2.resize(a, (Wc // S, Hc // S), interpolation=cv2.INTER_AREA)

    fill, rim = down(fill), down(rim)
    H, W = fill.shape
    yy = np.linspace(0, 1, H, dtype=np.float32)[:, None]
    t = np.clip((yy - pad / S / H) / (h / S / H), 0, 1)                    # 0 at the top edge, 1 at the tip
    col = LIGHT[None, None, :] * (1 - t[..., None] ** 0.7) + NEON[None, None, :] * (t[..., None] ** 0.7)
    col = np.broadcast_to(col, (H, W, 3))
    # thin bright line just inside the top edge (the "shine" game markers have)
    shine = np.clip(1 - np.abs(t - 0.10) / 0.06, 0, 1) * 0.55          # (H, 1)
    body_rgb = col * (1 - shine[..., None]) + shine[..., None]
    body_rgb = body_rgb * fill[..., None] + RIM[None, None, :] * (1 - fill[..., None])
    body_a = np.clip(fill + (rim - fill) * 0.85, 0, 1)
    body = np.dstack([body_rgb, body_a]).astype(np.float32)

    g1 = cv2.GaussianBlur(fill, (0, 0), width * 0.20)
    g2 = cv2.GaussianBlur(fill, (0, 0), width * 0.55)
    ga = np.clip(g1 * 1.25 + g2 * 0.8, 0, 1)
    glow = np.dstack([np.broadcast_to(NEON, (H, W, 3)), ga]).astype(np.float32)
    tip = (W / 2.0, (pad + h) / S)
    return glow, body, tip


def ease_out_back(x, s=2.2):
    x = min(max(x, 0.0), 1.0) - 1
    return 1 + (s + 1) * x ** 3 + s * x ** 2


def anim(t, dur):
    """scale, alpha, y-offset (in arrow heights, up is negative) at time t (s) of a `dur`-long showing."""
    pop, out = 0.22, 0.22
    if t < pop:
        sc = ease_out_back(t / pop)
        al = min(1.0, t / (pop * 0.6))
    elif t > dur - out:
        u = (t - (dur - out)) / out
        sc = 1 - 0.25 * u
        al = 1 - u
    else:
        sc, al = 1.0, 1.0
    bob = -0.16 * (0.5 - 0.5 * math.cos(2 * math.pi * max(0.0, t - pop) / 0.62))
    return max(sc, 0.0), max(min(al, 1.0), 0.0), bob


def composite(frame, x, y, width, t, dur):
    """Draw the arrow with its tip at (x, y) (output px) on an RGB uint8 frame, in place."""
    sc, al, bob = anim(t, dur)
    if sc <= 0.02 or al <= 0.01:
        return
    glow, body, (tx, ty) = sprite(int(round(width)))
    if abs(sc - 1) > 1e-3:
        glow = cv2.resize(glow, None, fx=sc, fy=sc, interpolation=cv2.INTER_LINEAR)
        body = cv2.resize(body, None, fx=sc, fy=sc, interpolation=cv2.INTER_LINEAR)
        tx, ty = tx * sc, ty * sc
    y = y + bob * width * 0.86
    H, W = frame.shape[:2]
    h, w = body.shape[:2]
    x0, y0 = int(round(x - tx)), int(round(y - ty))
    fx0, fy0, fx1, fy1 = max(0, x0), max(0, y0), min(W, x0 + w), min(H, y0 + h)
    if fx0 >= fx1 or fy0 >= fy1:
        return
    sx0, sy0 = fx0 - x0, fy0 - y0
    sx1, sy1 = sx0 + (fx1 - fx0), sy0 + (fy1 - fy0)
    reg = frame[fy0:fy1, fx0:fx1].astype(np.float32) / 255.0
    g = glow[sy0:sy1, sx0:sx1]
    b = body[sy0:sy1, sx0:sx1]
    ga = g[..., 3:] * al
    reg = 1 - (1 - reg) * (1 - g[..., :3] * ga)                 # screen-blend glow
    ba = b[..., 3:] * al
    reg = reg * (1 - ba) + b[..., :3] * ba
    frame[fy0:fy1, fx0:fx1] = np.clip(reg * 255 + 0.5, 0, 255).astype(np.uint8)


def arrow_width(player_h_out):
    """Arrow width (output px) for a player `player_h_out` px tall in the output frame."""
    return float(np.clip(player_h_out * 0.5, 40, 66))
