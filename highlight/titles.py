#!/usr/bin/env python3
"""
Intro card for the highlight video (1920x1080, drawn frame by frame): a dark green / black
background with slowly drifting light streaks, the player cut-out with a green rim light, and his
name and details revealed one after another (smooth wipes, no pulsing), easing into the first
clip with a slow push-in.

Player details come from a JSON file kept outside the repository:
  {"first": "...", "last": "...", "positions": ["ST", "CF"], "height_cm": 180,
   "weight_kg": 70, "club": "...", "cutout": "/path/to/cutout.png",
   "logo": "/path/to/club_logo.png"}            (logo optional: RGBA, shown top right)

The reveals are timed on the music's beats: `bar_seconds` is 4 beats, `first_beat` the time of the
music's first beat in the video, and the slow push-in into the cut starts at beat `push_beat`.

usage (stills to check the look):  titles.py player.json --bar 1.707 [--first-beat 0.24] --stills out_dir
"""
import argparse
import json
import math
import os

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
ANTON = os.path.join(HERE, "fonts", "Anton-Regular.woff")
BEBAS = os.path.join(HERE, "fonts", "BebasNeue-Regular.woff")
W, H = 1920, 1080
GREEN = np.array([57, 255, 20], np.float32) / 255
WHITE = np.array([246, 248, 246], np.float32) / 255
LABEL = np.array([130, 205, 150], np.float32) / 255
INK = np.array([4, 14, 7], np.float32) / 255


def clamp01(x):
    return min(max(x, 0.0), 1.0)


def ease_out(x):
    x = clamp01(x)
    return 1 - (1 - x) ** 3


def smooth(x):
    x = clamp01(x)
    return x * x * (3 - 2 * x)


def feet_inches(cm):
    inches = cm / 2.54
    ft, i = int(inches // 12), int(round(inches - 12 * (inches // 12)))
    if i == 12:
        ft, i = ft + 1, 0
    return f"{ft}'{i}\""


def lbs(kg):
    return int(round(kg * 2.20462))


# ----------------------------------------------------------------- drawing helpers
def text_mask(text, font_path, size, tracking=0.0, stroke=0):
    """Grayscale mask of `text` (cropped to the ink) with extra letter spacing."""
    font = ImageFont.truetype(font_path, size)
    asc, desc = font.getmetrics()
    adv = [font.getlength(ch) for ch in text]
    w = int(math.ceil(sum(adv) + tracking * (len(text) - 1))) + 8 + 2 * stroke
    h = asc + desc + 8 + 2 * stroke
    img = Image.new("L", (w, h), 0)
    d = ImageDraw.Draw(img)
    x = 4 + stroke
    for ch, a in zip(text, adv):
        d.text((x, 4 + stroke), ch, font=font, fill=255, stroke_width=stroke, stroke_fill=255)
        x += a + tracking
    m = np.asarray(img, np.float32) / 255
    return m


def crop_ink(*masks):
    m = masks[0]
    ys, xs = np.where(m.max(1) > 0)[0], np.where(m.max(0) > 0)[0]
    sl = (slice(ys[0], ys[-1] + 1), slice(xs[0], xs[-1] + 1))
    return [mm[sl] for mm in masks]


def solid(mask, color):
    """premultiplied RGBA layer from a mask and a color"""
    return np.dstack([mask[..., None] * color[None, None, :], mask]).astype(np.float32)


def text_layer(text, font, size, color, tracking=0.0):
    (m,) = crop_ink(text_mask(text, font, size, tracking))
    return solid(m, color)


def outline_layer(text, font, size, color, width, tracking=0.0):
    full = text_mask(text, font, size, tracking, stroke=width)
    inner = text_mask(text, font, size, tracking, stroke=0)
    # inner was drawn `width` px closer to the corner: shift it into place
    pad = np.zeros_like(full)
    pad[width:width + inner.shape[0], width:width + inner.shape[1]] = inner[: full.shape[0] - width,
                                                                            : full.shape[1] - width]
    ring, = crop_ink(np.clip(full - pad, 0, 1))
    return solid(ring, color)


def pill_layer(text, size, pad_x=26, height=72, radius=14):
    (m,) = crop_ink(text_mask(text, BEBAS, size, tracking=3))
    w = m.shape[1] + 2 * pad_x
    S = 4
    big = Image.new("L", (w * S, height * S), 0)
    ImageDraw.Draw(big).rounded_rectangle([0, 0, w * S - 1, height * S - 1], radius * S, fill=255)
    box = np.asarray(big.resize((w, height), Image.LANCZOS), np.float32) / 255
    rgb = box[..., None] * GREEN[None, None, :]
    y0 = (height - m.shape[0]) // 2
    tm = np.zeros_like(box)
    tm[y0:y0 + m.shape[0], pad_x:pad_x + m.shape[1]] = m
    rgb = rgb * (1 - tm[..., None]) + tm[..., None] * INK[None, None, :] * box[..., None]
    return np.dstack([rgb, box]).astype(np.float32)


def blit(canvas, layer, x, y, opacity=1.0, wipe=None, soft=24.0):
    """Composite a premultiplied RGBA layer at (x, y). `wipe` in 0..1 reveals it left to right."""
    if opacity <= 0.002:
        return
    lh, lw = layer.shape[:2]
    x, y = int(round(x)), int(round(y))
    x0, y0, x1, y1 = max(0, x), max(0, y), min(W, x + lw), min(H, y + lh)
    if x0 >= x1 or y0 >= y1:
        return
    L = layer[y0 - y:y1 - y, x0 - x:x1 - x]
    a = L[..., 3:4] * opacity
    rgb = L[..., :3] * opacity
    if wipe is not None:
        if wipe <= 0:
            return
        cols = np.arange(x0 - x, x1 - x, dtype=np.float32)
        edge = wipe * (lw + soft) - soft
        m = np.clip((edge + soft - cols) / soft, 0, 1)[None, :, None]
        a, rgb = a * m, rgb * m
    dst = canvas[y0:y1, x0:x1]
    dst *= 1 - a
    dst += rgb


# ----------------------------------------------------------------- the cards
class Titles:
    RIM = 0.2

    LOGO_H, LOGO_TOP, LOGO_RIGHT = 214, 56, 72      # club logo: height, top margin, right margin (px)

    def __init__(self, player, bar_seconds, fps=60, seed=7, first_beat=0.0, push_beat=20):
        self.p = player
        self.fps = fps
        self.bar = bar_seconds * fps                  # frames per bar (4 beats)
        self.beat = self.bar / 4
        self.first_beat = first_beat * fps            # frame of the music's first beat
        self.push_beat = push_beat
        rng = np.random.default_rng(seed)
        yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)

        # background: gradient + green glow behind the player + vignette
        grad = (1 - yy / H)[..., None] * np.array([0.010, 0.024, 0.015], np.float32) + \
            np.array([0.005, 0.010, 0.007], np.float32)
        g = np.exp(-(((xx - 1390) / 500) ** 2 + ((yy - 520) / 430) ** 2) / 2)
        self.base = grad + g[..., None] * np.array([0.018, 0.150, 0.060], np.float32)
        self.glow = g[..., None] * np.array([0.012, 0.110, 0.042], np.float32)
        r2 = ((xx - W / 2) / (W * 0.62)) ** 2 + ((yy - H / 2) / (H * 0.62)) ** 2
        self.vig = np.clip(1 - 0.5 * r2, 0.25, 1)[..., None].astype(np.float32)

        # light streaks: a 1-D profile swept along a slanted axis
        th = math.radians(-28)
        self.u = (xx * math.cos(th) + yy * math.sin(th)).astype(np.float32)
        self.u -= self.u.min()
        Lp = 2600
        prof = np.zeros(Lp, np.float32)
        ax = np.arange(Lp, dtype=np.float32)
        for _ in range(9):
            c, wdt, amp = rng.uniform(0, Lp), rng.uniform(6, 70), rng.uniform(0.25, 1.0)
            d = np.minimum(np.abs(ax - c), Lp - np.abs(ax - c))
            prof += amp * np.exp(-(d / wdt) ** 2 / 2)
        self.prof = prof / prof.max()
        self.Lp = Lp
        self.streak_mask = np.clip(0.35 + 0.65 * (1 - yy / H), 0, 1).astype(np.float32)
        self.grain = [cv2.resize(rng.normal(0, 1, (H // 2, W // 2)).astype(np.float32), (W, H))[..., None] * 0.012
                      for _ in range(6)]

        # player cut-out, its rim light and its glow
        img = cv2.imread(player["cutout"], cv2.IMREAD_UNCHANGED)
        rgba = cv2.cvtColor(img, cv2.COLOR_BGRA2RGBA).astype(np.float32) / 255
        rows = np.where(rgba[..., 3].max(1) > 0.5)[0]
        cols = np.where(rgba[..., 3].max(0) > 0.5)[0]
        top, bottom = rows[0], rgba.shape[0]
        s = (H - 115) / (bottom - top)                 # hair top at y=115, photo bottom on the frame edge
        rgba = cv2.resize(rgba, None, fx=s, fy=s, interpolation=cv2.INTER_AREA)
        a = np.clip(rgba[..., 3], 0, 1)
        rgb = rgba[..., :3]
        # grade: a touch more contrast, shadows pulled slightly green, darker towards the bottom
        rgb = np.clip((rgb - 0.5) * 1.06 + 0.5, 0, 1)
        rgb = rgb * np.array([0.97, 1.0, 0.97], np.float32)
        hh = rgb.shape[0]
        fade = 1 - 0.55 * smoothstep_arr(np.linspace(0, 1, hh, dtype=np.float32), 0.72, 1.0)
        rgb = rgb * fade[:, None, None]
        # faint green edge light (kept subtle so it does not read as an outline around the hair)
        er = cv2.erode(a, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5)))
        rim = cv2.GaussianBlur(np.clip(a - er, 0, 1), (0, 0), 1.5) * a
        rim *= (1 - 0.6 * smoothstep_arr(np.linspace(0, 1, hh, dtype=np.float32), 0.55, 0.95))[:, None]
        rgb = 1 - (1 - rgb) * (1 - rim[..., None] * GREEN[None, None, :] * self.RIM)
        self.player = np.dstack([rgb * a[..., None], a]).astype(np.float32)
        outer = np.clip(cv2.GaussianBlur(a, (0, 0), 40) * 1.2 - a * 0.6, 0, 1)
        self.player_glow = np.dstack([outer[..., None] * GREEN[None, None, :] * 0.30, outer * 0.0]).astype(np.float32)
        cx = (cols[0] + cols[-1]) / 2 * s
        self.player_anchor = (1395 - cx, 115 - top * s)       # where the layer's top-left goes

        # text
        P = player
        self.t_label = text_layer("PLAYER HIGHLIGHTS", BEBAS, 44, LABEL, tracking=7)
        self.t_first = text_layer(P["first"].upper(), ANTON, 138, WHITE, tracking=4)
        self.t_last = text_layer(P["last"].upper(), ANTON, 262, GREEN, tracking=4)
        self.t_big = outline_layer(P["last"].upper(), ANTON, 470, GREEN, 3, tracking=10)
        self.l_pos = text_layer("POSITION", BEBAS, 32, LABEL, tracking=5)
        self.l_height = text_layer("HEIGHT", BEBAS, 32, LABEL, tracking=5)
        self.l_weight = text_layer("WEIGHT", BEBAS, 32, LABEL, tracking=5)
        self.l_club = text_layer("CLUB", BEBAS, 32, LABEL, tracking=5)
        self.pill = pill_layer("   |   ".join(p.upper() for p in P["positions"]), 62)
        hcm = P["height_cm"]
        self.v_height = text_layer(f"{hcm} CM  |  {feet_inches(hcm)}", BEBAS, 66, WHITE, tracking=2)
        self.v_weight = text_layer(f"{P['weight_kg']} KG  |  {lbs(P['weight_kg'])} LBS", BEBAS, 66, WHITE, tracking=2)
        self.v_club = text_layer(P["club"].upper(), BEBAS, 66, WHITE, tracking=2)
        self.bar_mark = solid(np.ones((6, 64), np.float32), GREEN)
        self.accent = solid(np.ones((150, 6), np.float32), GREEN)

        # club logo (optional) with a soft shadow so it separates from the background
        self.logo = None
        if player.get("logo"):
            img = cv2.imread(player["logo"], cv2.IMREAD_UNCHANGED)
            if img.ndim == 2:
                img = cv2.cvtColor(img, cv2.COLOR_GRAY2BGRA)
            elif img.shape[2] == 3:
                img = cv2.cvtColor(img, cv2.COLOR_BGR2BGRA)
            rgba = cv2.cvtColor(img, cv2.COLOR_BGRA2RGBA).astype(np.float32) / 255
            a = rgba[..., 3]
            ys, xs = np.where(a.max(1) > 0.02)[0], np.where(a.max(0) > 0.02)[0]
            rgba = rgba[ys[0]:ys[-1] + 1, xs[0]:xs[-1] + 1]
            s = self.LOGO_H / rgba.shape[0]
            # resize premultiplied so edges do not pick up the transparent pixels' colour
            pm = np.dstack([rgba[..., :3] * rgba[..., 3:4], rgba[..., 3:4]])
            pm = cv2.resize(pm, None, fx=s, fy=s, interpolation=cv2.INTER_AREA)
            self.logo = np.clip(pm, 0, 1).astype(np.float32)
            pad = 40
            sh = np.pad(self.logo[..., 3], pad)
            sh = cv2.GaussianBlur(sh, (0, 0), 9) * 0.55
            self.logo_shadow = (np.dstack([np.zeros(sh.shape + (3,), np.float32), sh]), pad)
            self.logo_xy = (W - self.LOGO_RIGHT - self.logo.shape[1], self.LOGO_TOP)

    # -------------------------------------------------- shared pieces
    def background(self, i, speed=1.0, glow=0.0, shift=0.0):
        c = self.base + self.glow * glow
        idx = ((self.u + shift) % self.Lp).astype(np.int32)
        st = self.prof[idx] * self.streak_mask
        c = c + st[..., None] * np.array([0.035, 0.15, 0.05], np.float32) * (0.55 + 0.3 * glow)
        return c * self.vig

    def finish(self, c, i, zoom=1.0):
        if abs(zoom - 1) > 1e-4:
            M = cv2.getRotationMatrix2D((W * 0.5, H * 0.45), 0, zoom)
            c = cv2.warpAffine(c, M, (W, H), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)
        c = c + self.grain[i % len(self.grain)]
        return np.clip(c * 255 + 0.5, 0, 255).astype(np.uint8)

    def draw_player(self, c, dx=0.0, opacity=1.0, scale=1.0):
        if opacity <= 0.002:
            return
        ax, ay = self.player_anchor
        M = np.array([[scale, 0, ax + dx], [0, scale, ay]], np.float32)
        # scale about the player's feet / centre so the push-in stays framed
        cxp = self.player.shape[1] / 2
        M[0, 2] += (1 - scale) * cxp
        M[1, 2] += (1 - scale) * self.player.shape[0]
        g = cv2.warpAffine(self.player_glow, M, (W, H), flags=cv2.INTER_LINEAR)
        c += g[..., :3] * opacity
        L = cv2.warpAffine(self.player, M, (W, H), flags=cv2.INTER_LINEAR)
        c *= 1 - L[..., 3:4] * opacity
        c += L[..., :3] * opacity

    def name_block(self, c, f_first, f_last, i, gleam=True):
        X = 132
        # first name: wipe + rise
        k = ease_out((i - f_first) / 16)
        blit(c, self.t_first, X, 178 + 26 * (1 - k), opacity=smooth((i - f_first) / 8), wipe=k)
        k2 = ease_out((i - f_last) / 18)
        blit(c, self.t_last, X - 4, 316 + 30 * (1 - k2), opacity=smooth((i - f_last) / 8), wipe=k2)
        # a soft gleam sweeping once across the surname after it lands
        if gleam:
            g = (i - f_last - 22) / 34
            if 0 < g < 1:
                lw = self.t_last.shape[1]
                band = np.clip(1 - np.abs(np.arange(lw) - (g * (lw + 300) - 150)) / 70, 0, 1)
                lay = self.t_last.copy()
                lay[..., :3] = lay[..., 3:4] * band[None, :, None] * 0.75
                lay[..., 3] = lay[..., 3] * band[None, :] * 0.75
                blit(c, lay, X - 4, 316)

    def info_block(self, c, i, f_pos, f_hw, f_club, f_w=None):
        X = 132
        f_w = f_hw if f_w is None else f_w
        k = ease_out((i - f_pos) / 14)
        blit(c, self.l_pos, X, 594, opacity=smooth((i - f_pos) / 10))
        blit(c, self.pill, X, 634 + 14 * (1 - k), opacity=smooth((i - f_pos) / 8), wipe=k)
        for (lab, val, x, f0) in ((self.l_height, self.v_height, X, f_hw), (self.l_weight, self.v_weight, X + 450, f_w)):
            k = ease_out((i - f0) / 14)
            blit(c, lab, x, 742, opacity=smooth((i - f0) / 8))
            blit(c, val, x, 778 + 18 * (1 - k), opacity=smooth((i - f0) / 8), wipe=k)
        k = ease_out((i - f_club) / 16)
        blit(c, self.l_club, X, 864, opacity=smooth((i - f_club) / 8))
        blit(c, self.v_club, X, 900 + 18 * (1 - k), opacity=smooth((i - f_club) / 8), wipe=k)
        # green accent bar down the left edge of the info block, grows with the reveals
        grow = max(ease_out((i - f_pos) / 20) * 0.34, ease_out((i - f_hw) / 20) * 0.66, ease_out((i - f_club) / 20))
        if grow > 0:
            hbar = int(370 * grow)
            blit(c, solid(np.ones((max(1, hbar), 5), np.float32), GREEN), X - 30, 594)

    def draw_logo(self, c, i, f0):
        if self.logo is None:
            return
        op = smooth((i - f0) / 16)
        dy = 14 * (1 - ease_out((i - f0) / 26))
        x, y = self.logo_xy
        sh, pad = self.logo_shadow
        blit(c, sh, x - pad, y - pad + 6 + dy, opacity=op)
        blit(c, self.logo, x, y + dy, opacity=op)

    # -------------------------------------------------- intro
    def intro(self, i, n):
        def at(beats):                                    # frame of the music's beat number `beats`
            return round(self.first_beat + beats * self.beat)
        f_first, f_last = at(4), at(5)
        f_pos, f_h, f_w, f_club = at(8), at(12), at(14), at(16)
        f_push = at(self.push_beat)
        push = smooth((i - f_push) / (n - f_push))        # slow push-in into the cut
        c = self.background(i, glow=0.4, shift=i * 1.1)
        # giant outline surname behind the player, drifting
        blit(c, self.t_big, 760 - i * 0.22, 352, opacity=0.13 * smooth(i / 40))
        kp = ease_out((i - 8) / 52)
        self.draw_player(c, dx=150 * (1 - kp), opacity=smooth((i - 8) / 30), scale=1.0 + 0.03 * (i / n))
        # top label
        k = ease_out((i - 16) / 20)
        blit(c, self.bar_mark, 132, 124, opacity=smooth((i - 14) / 10), wipe=k)
        blit(c, self.t_label, 214, 108, opacity=smooth((i - 18) / 12), wipe=k)
        self.draw_logo(c, i, 18)
        self.name_block(c, f_first, f_last, i)
        self.info_block(c, i, f_pos, f_h, f_club, f_w)
        c = c * smooth(i / 22)                            # fade in from black
        return self.finish(c, i, zoom=1.0 + 0.03 * push ** 2)


def smoothstep_arr(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("player")
    ap.add_argument("--bar", type=float, required=True, help="seconds per bar (4 beats) of the music")
    ap.add_argument("--first-beat", type=float, default=0.0, help="time (s) of the music's first beat")
    ap.add_argument("--push-beat", type=int, default=20, help="beat where the push-in into the cut starts")
    ap.add_argument("--intro-frames", type=int, default=615)
    ap.add_argument("--stills", required=True)
    ap.add_argument("--frames", default="60,140,250,400,450,560,605")
    a = ap.parse_args()
    os.makedirs(a.stills, exist_ok=True)
    T = Titles(json.load(open(a.player)), a.bar, first_beat=a.first_beat, push_beat=a.push_beat)
    for f in [int(v) for v in a.frames.split(",")]:
        cv2.imwrite(os.path.join(a.stills, f"intro_{f:04d}.png"), cv2.cvtColor(T.intro(f, a.intro_frames), cv2.COLOR_RGB2BGR))
    print("stills in", a.stills)
