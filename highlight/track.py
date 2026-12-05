#!/usr/bin/env python3
"""
Follow one player through a short stretch of a clip (OpenCV CSRT, run forwards and backwards
from a hand-checked starting box), so an arrow can be drawn over his head.

tasks JSON (list):
  {"clip": 6, "ranges": [[3804, 3890]], "init": 3858, "box": [x, y, w, h]}
  ranges: source frame ranges (inclusive) the arrow covers; frames removed from the edit are left
          out, so two ranges on either side of a removed pause are tracked as one continuous shot.
  init:   frame the box belongs to (source pixels).

writes tracks JSON: {"6": {"frames": [...], "cx": [...], "top": [...], "h": [...], "raw": [[x,y,w,h], ...]}}
and, with --sheet, contact sheets of zoomed crops with the tracked box drawn, to check by eye.

usage: track.py src.mp4 tasks.json tracks.json [--fps 60] [--sheet prefix] [--only 3,6]
"""
import argparse
import json
import subprocess

import cv2
import numpy as np


def probe_size(src):
    out = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries",
                          "stream=width,height", "-of", "csv=p=0", src],
                         capture_output=True, text=True, check=True).stdout
    w, h = out.strip().split(",")[:2]
    return int(w), int(h)


def read_range(src, a, b, fps, W, H):
    """Frames a..b (inclusive) as BGR arrays; accurate seek, first frame is the one with pts >= a/fps."""
    n = b - a + 1
    raw = subprocess.run(["ffmpeg", "-v", "error", "-ss", f"{a / fps - 1e-4:.6f}", "-i", src,
                          "-frames:v", str(n), "-f", "rawvideo", "-pix_fmt", "bgr24", "-"],
                         capture_output=True, check=True).stdout
    frames = np.frombuffer(raw, np.uint8).reshape(-1, H, W, 3)
    assert len(frames) == n, (a, b, len(frames))
    return list(frames)


def run_csrt(frames, i0, box, scale):
    def prep(f):
        return cv2.resize(f, None, fx=scale, fy=scale, interpolation=cv2.INTER_CUBIC) if scale != 1 else f

    out = [None] * len(frames)
    out[i0] = list(map(float, box))
    for step in (1, -1):
        tr = cv2.TrackerCSRT_create()
        tr.init(prep(frames[i0]), tuple(int(round(v * scale)) for v in box))
        i = i0 + step
        while 0 <= i < len(frames):
            ok, b = tr.update(prep(frames[i]))
            out[i] = [v / scale for v in b] if ok else None
            i += step
    return out


def smooth(v, win):
    v = np.asarray(v, float)
    if len(v) < 3:
        return v
    win = max(1, min(win, len(v) // 2 * 2 - 1))
    k = np.ones(win) / win
    pad = win // 2
    vp = np.pad(v, pad, mode="edge")
    return np.convolve(vp, k, mode="valid")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("src")
    ap.add_argument("tasks")
    ap.add_argument("out")
    ap.add_argument("--fps", type=float, default=60)
    ap.add_argument("--sheet")
    ap.add_argument("--only")
    ap.add_argument("--smooth", type=int, default=9)
    a = ap.parse_args()

    W, H = probe_size(a.src)
    tasks = json.load(open(a.tasks))
    only = {int(c) for c in a.only.split(",")} if a.only else None
    try:
        result = json.load(open(a.out))
    except (FileNotFoundError, json.JSONDecodeError):
        result = {}
    rows = []
    for t in tasks:
        if only and t["clip"] not in only:
            continue
        frames, ids = [], []
        for ra, rb in t["ranges"]:
            frames += read_range(a.src, ra, rb, a.fps, W, H)
            ids += list(range(ra, rb + 1))
        i0 = ids.index(t["init"])
        box = t["box"]
        scale = 2.0 if box[3] < 70 else 1.0
        raw = run_csrt(frames, i0, box, scale)
        # fill lost frames by holding the nearest good box
        good = [i for i, b in enumerate(raw) if b is not None]
        for i in range(len(raw)):
            if raw[i] is None:
                raw[i] = raw[min(good, key=lambda g: abs(g - i))]
        rb = np.array(raw)
        cx = smooth(rb[:, 0] + rb[:, 2] / 2, a.smooth)
        top = smooth(rb[:, 1], a.smooth)
        hh = smooth(rb[:, 3], 31)
        result[str(t["clip"])] = {"frames": ids, "cx": cx.round(2).tolist(), "top": top.round(2).tolist(),
                                  "h": hh.round(2).tolist(), "raw": rb.round(1).tolist()}
        lost = len(raw) - len(good)
        print(f"clip {t['clip']:2d}: {len(ids)} frames, init {t['init']}, scale {scale}, lost {lost}, "
              f"cx {cx[0]:.0f}->{cx[-1]:.0f}, top {top[0]:.0f}->{top[-1]:.0f}, h {hh.mean():.0f}")
        if a.sheet:
            picks = sorted(set(np.linspace(0, len(ids) - 1, 6).round().astype(int).tolist() + [i0]))[:7]
            tiles = []
            for i in picks:
                x, y, w, h = rb[i]
                s = max(h, 40) * 2.2
                c = (cx[i], top[i] + h / 2)
                x0, y0 = int(max(0, c[0] - s * 0.75)), int(max(0, c[1] - s / 2))
                x1, y1 = int(min(W, c[0] + s * 0.75)), int(min(H, c[1] + s / 2))
                crop = frames[i].copy()
                cv2.rectangle(crop, (int(x), int(y)), (int(x + w), int(y + h)), (0, 255, 255), 1)
                cv2.circle(crop, (int(cx[i]), int(top[i]) - 4), 2, (60, 255, 60), -1)
                crop = crop[y0:y1, x0:x1]
                k = 220 / crop.shape[0]
                crop = cv2.resize(crop, None, fx=k, fy=k, interpolation=cv2.INTER_CUBIC)
                cv2.putText(crop, f"{ids[i]}{'*' if i == i0 else ''}", (4, 16), cv2.FONT_HERSHEY_SIMPLEX,
                            0.5, (0, 255, 255), 1, cv2.LINE_AA)
                tiles.append(crop)
            tw = 330
            row = np.zeros((220, tw * len(tiles) + 4 * (len(tiles) - 1) + 60, 3), np.uint8)
            cv2.putText(row, f"c{t['clip']}", (4, 110), cv2.FONT_HERSHEY_SIMPLEX, 0.8, (255, 255, 255), 2)
            x = 60
            for tile in tiles:
                tile = tile[:, :tw]
                row[:, x:x + tile.shape[1]] = tile
                x += tw + 4
            rows.append(row)
    json.dump(result, open(a.out, "w"))
    if a.sheet and rows:
        wmax = max(r.shape[1] for r in rows)
        sheet = np.zeros((len(rows) * 224, wmax, 3), np.uint8)
        for i, r in enumerate(rows):
            sheet[i * 224:i * 224 + 220, :r.shape[1]] = r
        cv2.imwrite(a.sheet, sheet)
        print("sheet", a.sheet, sheet.shape[1], "x", sheet.shape[0])


if __name__ == "__main__":
    main()
