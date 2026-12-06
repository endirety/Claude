#!/usr/bin/env python3
"""
Re-arrange a song by splicing whole sections together (e.g. to lengthen it to fit a video):
the listed song time ranges are joined in order with short equal-power crossfades placed just
before each join, so the next section's first hit lands intact. Splice on the song's beat grid
(phrase starts) and it plays as if it were written that way.

usage: splice.py song.wav out.wav --seg 0:7.2216 --seg 21.67:24.63 ... [--offset 0.066]
                 [--length 187.983] [--fade-out 185.0] [--xfade 0.02] [--fade-in 0.0]
  --seg a:b     a song time range in seconds (b may be 'end')
  --offset      silence (s) before the first segment
  --length      output length (s); padded with silence or cut
  --fade-out    time (s, in the output) where a fade to silence starts, ending at --length
"""
import argparse
import subprocess

import numpy as np
from scipy.io import wavfile

SR = 48000


def load(path):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-ac", "2", "-ar", str(SR), "-f", "f32le", "-"],
                         capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).reshape(-1, 2).copy()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("song")
    ap.add_argument("out")
    ap.add_argument("--seg", action="append", required=True)
    ap.add_argument("--offset", type=float, default=0.0)
    ap.add_argument("--length", type=float)
    ap.add_argument("--fade-out", type=float)
    ap.add_argument("--fade-in", type=float, default=0.0)
    ap.add_argument("--xfade", type=float, default=0.02)
    a = ap.parse_args()

    x = load(a.song)
    xf = int(a.xfade * SR)
    out = np.zeros((int(round(a.offset * SR)), 2), np.float32)
    t_out = a.offset
    for i, s in enumerate(a.seg):
        s0, s1 = s.split(":")
        i0 = int(round(float(s0) * SR))
        i1 = len(x) if s1 == "end" else int(round(float(s1) * SR))
        if i == 0:
            out = np.concatenate([out, x[i0:i1]])
        else:
            # equal-power crossfade over the last xf samples before the join: the outgoing section
            # fades out there while the incoming one fades in from xf samples before its start, so
            # both stay sample-aligned to their beat grids and the incoming first hit is intact
            head = x[max(0, i0 - xf):i0]
            if len(head) < xf:
                head = np.pad(head, ((xf - len(head), 0), (0, 0)))
            th = np.linspace(0, np.pi / 2, xf, dtype=np.float32)[:, None]
            blend = out[-xf:] * np.cos(th) + head * np.sin(th)
            out = np.concatenate([out[:-xf], blend, x[i0:i1]])
        print(f"output {t_out:8.3f}s  <- song {float(s0):8.3f} .. {s1}")
        t_out = len(out) / SR
    if a.length:
        n = int(round(a.length * SR))
        out = np.pad(out, ((0, max(0, n - len(out))), (0, 0)))[:n]
    if a.fade_in > 0:
        k = int(a.fade_in * SR)
        out[int(a.offset * SR):int(a.offset * SR) + k] *= np.linspace(0, 1, k, dtype=np.float32)[:, None]
    if a.fade_out is not None:
        k0 = int(a.fade_out * SR)
        k = len(out) - k0
        if k > 0:
            out[k0:] *= (np.cos(np.linspace(0, np.pi / 2, k, dtype=np.float32)) ** 2)[:, None]
    wavfile.write(a.out, SR, out)
    print(f"wrote {a.out}: {len(out) / SR:.3f}s")


if __name__ == "__main__":
    main()
