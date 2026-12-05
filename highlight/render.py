#!/usr/bin/env python3
"""
Build the highlight video in one pass:
  intro card (titles.py)
  -> raw footage with the paused / circled frames cut out, the first clip at normal speed and
     everything after it slowed down (default 0.9x), upscaled to 1920x1080 @ 60 fps, with a neon
     arrow over the player at the start of each clip (arrow.py, positions from track.py)
  -> end card,
  with the beat (beat.py) as the soundtrack, normalized to -14 LUFS.

usage: render.py --src raw.mp4 --player player.json --tracks tracks.json --beat beat.wav
                 --beat-info beat.json --out final.mp4
                 [--intro-frames 615] [--outro-frames 300] [--slow 0.9] [--crf 18] [--preview a:b]
"""
import argparse
import json
import re
import subprocess
import sys
import time

import numpy as np

import arrow
from titles import Titles

FPS = 60
SRC_W, SRC_H = 1080, 608
W, H = 1920, 1080
# Frame ranges (inclusive, 60 fps source frame numbers) removed from raw.mp4:
CUTS = [
    (1413, 1439),    # 23.55s  still hold at the start of the corner-kick clip
    (5321, 5350),    # 88.68s  pause + red circle
    (5948, 6014),    # 99.13s  pause + orange arrow
    (6684, 6740),    # 111.40s pause + red circle
    (7504, 7562),    # 125.07s pause + red circle
    (8457, 8513),    # 140.95s pause + red circle
    (9129, 9187),    # 152.15s pause + red circle
    (9960, 10121),   # 166.00s pure black after the fade-out
]
SRC_FRAMES = 10122
FIRST_CLIP = 603     # kept frames of clip 1, shown at normal speed


def kept_frames():
    cut = set()
    for a, b in CUTS:
        cut.update(range(a, b + 1))
    return [f for f in range(SRC_FRAMES) if f not in cut]


class Timeline:
    """Maps output frames of the highlight part to kept source frames (clip 1 at 1x, rest slowed)."""

    def __init__(self, slow):
        self.kept = kept_frames()
        self.num, self.den = round(slow * 1000), 1000
        rest = len(self.kept) - FIRST_CLIP
        self.n = FIRST_CLIP + rest * self.den // self.num

    def kept_index(self, j):
        if j < FIRST_CLIP:
            return j
        return FIRST_CLIP + (j - FIRST_CLIP) * self.num // self.den

    def first_out(self, k):
        """first output frame that shows kept index k"""
        if k < FIRST_CLIP:
            return k
        return FIRST_CLIP + -(-(k - FIRST_CLIP) * self.den // self.num)


def loudnorm_measure(wav, I, TP, LRA):
    err = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", wav, "-af",
                          f"loudnorm=I={I}:TP={TP}:LRA={LRA}:print_format=json", "-f", "null", "-"],
                         capture_output=True, text=True).stderr
    return json.loads(re.search(r"\{[^{}]*\"input_i\"[^{}]*\}", err, re.S).group(0))


def arrow_schedule(tl, tracks):
    """output frame -> (x, y, width, t, dur) for every frame that shows an arrow"""
    pos = {}
    for clip, d in tracks.items():
        src_to_i = {f: i for i, f in enumerate(d["frames"])}
        kidx = {f: k for k, f in enumerate(tl.kept)}
        ks = [kidx[f] for f in d["frames"] if f in kidx]
        j0 = tl.first_out(min(ks))
        j1 = tl.first_out(max(ks) + 1) - 1
        dur = (j1 - j0 + 1) / FPS
        for j in range(j0, j1 + 1):
            f = tl.kept[tl.kept_index(j)]
            i = src_to_i[f]
            sx, sy = W / SRC_W, H / SRC_H
            ph = d["h"][i] * sy
            x = d["cx"][i] * sx
            y = d["top"][i] * sy - (0.10 * ph + 6)
            pos[j] = (x, y, arrow.arrow_width(ph), (j - j0) / FPS, dur)
    return pos


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--src", required=True)
    ap.add_argument("--player", required=True)
    ap.add_argument("--tracks", required=True)
    ap.add_argument("--beat", required=True)
    ap.add_argument("--beat-info", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--intro-frames", type=int, default=615)
    ap.add_argument("--outro-frames", type=int, default=300)
    ap.add_argument("--slow", type=float, default=0.9)
    ap.add_argument("--crf", default="18")
    ap.add_argument("--preset", default="medium")
    ap.add_argument("--preview", help="only render output frames a:b (no audio), for checking")
    a = ap.parse_args()

    info = json.load(open(a.beat_info))
    tl = Timeline(a.slow)
    NI, NH, NO = a.intro_frames, tl.n, a.outro_frames
    total = NI + NH + NO
    arrows = arrow_schedule(tl, json.load(open(a.tracks)))
    titles = Titles(json.load(open(a.player)), info["bar_seconds"], FPS)
    lead_in = NI / FPS - info["drop_time"]               # delay so the drop lands on the first highlight frame
    print(f"intro {NI} + highlights {NH} + end card {NO} = {total} frames ({total / FPS:.3f}s); "
          f"music {info['total_seconds']:.3f}s, lead-in {lead_in * 1000:.1f} ms, "
          f"final hit at {(info['end_hit_time'] + lead_in):.3f}s; {len(arrows)} arrow frames", flush=True)
    assert abs(lead_in) < 0.05, "intro length does not match the music"

    lo, hi = (0, total) if not a.preview else map(int, a.preview.split(":"))

    # decoder: kept frames, upscaled, as RGB
    keep = "not(" + "+".join(f"between(n\\,{s}\\,{e})" for s, e in CUTS) + ")"
    vf = (f"select='{keep}',setpts=N/({FPS}*TB),eq=contrast=1.03:saturation=1.07,"
          f"scale={W}:{H}:flags=lanczos+accurate_rnd+full_chroma_int:in_color_matrix=bt709:in_range=tv,"
          f"format=rgb24")
    dec = subprocess.Popen(["ffmpeg", "-v", "error", "-i", a.src, "-vf", vf, "-fps_mode", "passthrough",
                            "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], stdout=subprocess.PIPE, bufsize=W * H * 3 * 4)

    enc_cmd = ["ffmpeg", "-hide_banner", "-v", "error", "-stats", "-y",
               "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-"]
    if not a.preview:
        m = loudnorm_measure(a.beat, -14, -1.5, 11)
        ln = (f"loudnorm=I=-14:TP=-1.5:LRA=11:measured_I={m['input_i']}:measured_TP={m['input_tp']}:"
              f"measured_LRA={m['input_lra']}:measured_thresh={m['input_thresh']}:offset={m['target_offset']}:linear=true")
        dur = total / FPS
        delay = max(0, round(lead_in * 48000))
        enc_cmd += ["-i", a.beat, "-filter_complex",
                    f"[1:a]aresample=48000,adelay={delay}S|{delay}S,{ln},aresample=48000,"
                    f"apad=whole_dur={dur:.4f},atrim=0:{dur:.4f}[a]",
                    "-map", "0:v", "-map", "[a]", "-c:a", "aac", "-b:a", "256k", "-ar", "48000"]
    enc_cmd += ["-vf", "scale=out_color_matrix=bt709:out_range=tv:flags=accurate_rnd+full_chroma_int,format=yuv420p",
                "-c:v", "libx264", "-preset", a.preset, "-crf", a.crf, "-profile:v", "high", "-level", "4.2",
                "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv",
                "-movflags", "+faststart", a.out]
    enc = subprocess.Popen(enc_cmd, stdin=subprocess.PIPE)

    fsize = W * H * 3
    cur_k, cur = -1, None
    t0 = time.time()
    for j in range(lo, hi):
        if j < NI:
            frame = titles.intro(j, NI)
        elif j < NI + NH:
            h = j - NI
            k = tl.kept_index(h)
            while cur_k < k:
                buf = dec.stdout.read(fsize)
                if len(buf) < fsize:
                    sys.exit(f"decoder ended early at kept frame {cur_k + 1}")
                cur_k += 1
                cur = buf
            frame = np.frombuffer(cur, np.uint8).reshape(H, W, 3)
            flash = (1 - h / 15) ** 2 if h < 15 else 0.0     # white flash out of the intro
            if h in arrows or flash > 0:
                frame = frame.copy()
                if h in arrows:
                    x, y, aw, t, d = arrows[h]
                    arrow.composite(frame, x, y, aw, t, d)
                if flash > 0:
                    frame = np.clip(frame.astype(np.float32) * (1 - flash) + 255 * flash, 0, 255).astype(np.uint8)
        else:
            frame = titles.outro(j - NI - NH, NO)
        enc.stdin.write(np.ascontiguousarray(frame).tobytes())
        if (j - lo) % 600 == 0:
            el = time.time() - t0
            print(f"  frame {j}/{hi}  {el:.0f}s", file=sys.stderr, flush=True)
    enc.stdin.close()
    enc.wait()
    dec.stdout.close()
    dec.kill()
    print(f"done in {time.time() - t0:.0f}s -> {a.out}")
    if enc.returncode != 0:
        sys.exit("encoder failed")


if __name__ == "__main__":
    main()
