#!/usr/bin/env python3
"""
Mix the highlight video's soundtrack: a music track plus the clips' own sound (crowd, shouts,
kicks) for the parts of the source that had real game audio. The game audio is cut from the
source video, slowed with the footage (pitch kept) and placed at the same output time as its
pictures; the music is ducked a few dB under it, following its loudness.

  --keep a-b   source frame range (inclusive, 60 fps) whose audio is kept; repeatable.
               Ranges must not include a removed (cut) frame or straddle the end of clip 1.

  --drop-fade  game audio that starts with the first clip (on the music's drop) fades in over
               this many seconds, so the drop hits clean before the crowd comes up.

usage: soundtrack.py --src raw.mp4 --music music.wav --out mix.wav --keep 0-602 --keep 1440-5320
                     [--intro-frames 615] [--slow 0.9] [--duck-db 6] [--game-db -20]
                     [--music-db -16] [--seconds 187.983] [--drop-fade 1.2]
"""
import argparse
import subprocess

import numpy as np
from scipy.io import wavfile

from render import FIRST_CLIP, FPS, Timeline

SR = 48000


def decode(path, start=None, dur=None, af=None):
    cmd = ["ffmpeg", "-v", "error"]
    if start is not None:
        cmd += ["-ss", f"{start:.6f}"]
    if dur is not None:
        cmd += ["-t", f"{dur:.6f}"]
    cmd += ["-i", path, "-vn", "-ac", "2"]
    cmd += ["-af", (af + "," if af else "") + f"aresample={SR}"]
    cmd += ["-f", "f32le", "-"]
    raw = subprocess.run(cmd, capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).reshape(-1, 2).copy()


def rms_db(x, win):
    """loudness (dB) of a centred moving window, per sample"""
    p = (x.astype(np.float64) ** 2).mean(1)
    c = np.concatenate([[0.0], np.cumsum(p)])
    i = np.arange(len(p))
    lo, hi = np.clip(i - win // 2, 0, len(p)), np.clip(i + win // 2 + 1, 0, len(p))
    return 10 * np.log10((c[hi] - c[lo]) / (hi - lo) + 1e-12)


def loud_db(x):
    """level of the loud moments: 90th percentile of the 400 ms loudness, ignoring near-silence"""
    l = rms_db(x, int(0.4 * SR))[:: SR // 50]
    return float(np.percentile(l[l > l.max() - 40], 90))


def fade(x, n_in, n_out):
    if n_in:
        u = np.linspace(0, 1, n_in, dtype=np.float32)
        x[:n_in] *= (u * u * (3 - 2 * u))[:, None]
    if n_out:
        x[-n_out:] *= np.linspace(1, 0, n_out, dtype=np.float32)[:, None]
    return x


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--src", required=True)
    ap.add_argument("--music", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--keep", action="append", default=[], help="source frame range a-b with game audio")
    ap.add_argument("--intro-frames", type=int, default=615)
    ap.add_argument("--slow", type=float, default=0.9)
    ap.add_argument("--duck-db", type=float, default=6.0, help="music reduction under loud game audio")
    ap.add_argument("--game-db", type=float, default=-20.0, help="level of the loud parts of the game audio (dBFS RMS)")
    ap.add_argument("--music-db", type=float, default=-16.0, help="music level (dBFS RMS)")
    ap.add_argument("--seconds", type=float, help="output length (default: the music's)")
    ap.add_argument("--drop-fade", type=float, default=1.2, help="fade-in (s) of game audio that starts on the drop")
    a = ap.parse_args()

    music = decode(a.music)
    n = round(a.seconds * SR) if a.seconds else len(music)
    music = np.pad(music, ((0, max(0, n - len(music))), (0, 0)))[:n]
    music *= 10 ** ((a.music_db - loud_db(music)) / 20)

    tl = Timeline(a.slow)
    kidx = {f: k for k, f in enumerate(tl.kept)}
    game = np.zeros_like(music)
    for spec in a.keep:
        f0, f1 = map(int, spec.split("-"))
        assert all(f in kidx for f in range(f0, f1 + 1)), f"{spec} includes removed frames"
        assert f1 < FIRST_CLIP or f0 >= FIRST_CLIP, f"{spec} straddles the end of clip 1"
        speed = 1.0 if f1 < FIRST_CLIP else a.slow
        seg = decode(a.src, f0 / FPS, (f1 - f0 + 1) / FPS, None if speed == 1.0 else f"atempo={speed}")
        t0 = (a.intro_frames + tl.first_out(kidx[f0])) / FPS
        want = round((f1 - f0 + 1) / FPS / speed * SR)
        seg = np.pad(seg, ((0, max(0, want - len(seg))), (0, 0)))[:want]
        # level: the loud moments (90th percentile of 400 ms loudness) at --game-db
        seg *= 10 ** ((a.game_db - loud_db(seg)) / 20)
        on_drop = tl.first_out(kidx[f0]) == 0
        seg = fade(seg, int((a.drop_fade if on_drop else 0.03) * SR), int(0.12 * SR))
        i0 = round(t0 * SR)
        game[i0:i0 + len(seg)] += seg[: max(0, n - i0)]
        print(f"game audio {spec}: speed {speed}, at {t0:.3f}s for {want / SR:.3f}s")

    # duck the music under the game audio, following its loudness (fast-ish attack, slow release)
    env = rms_db(game, int(0.1 * SR))
    amt = np.clip((env - (a.game_db - 22)) / 16, 0, 1)
    hop = SR // 100
    e = amt[::hop]
    sm = np.empty_like(e)
    acc = 0.0
    for i, v in enumerate(e):
        acc += (v - acc) * (0.35 if v > acc else 0.03)
        sm[i] = acc
    duck = np.interp(np.arange(n), np.arange(len(sm)) * hop, sm)
    gain = 10 ** (-a.duck_db * duck / 20)
    mix = music * gain[:, None] + game
    peak = np.abs(mix).max()
    if peak > 0.98:
        mix *= 0.98 / peak
    wavfile.write(a.out, SR, mix.astype(np.float32))
    print(f"wrote {a.out}: {n / SR:.3f}s, music ducked up to {a.duck_db:.1f} dB under game audio, "
          f"peak {20 * np.log10(peak + 1e-9):.1f} dBFS")


if __name__ == "__main__":
    main()
