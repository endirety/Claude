#!/usr/bin/env python3
"""
Original trap instrumental, fully synthesized (no samples, no copyrighted audio).

F minor (Fm | Db | Bbm | C).  The tempo is chosen so the music lines up with the video:
  intro build-up (--intro-bars)  ->  DROP on the first highlight frame
  -> hook / verse / hook / break / hook / verse / hook / outro bars
  -> final hit on the last clip's fade-out  ->  soft piano tail under the end card.

Sound: punchy kick, gliding 808, clap + snare, clean noise hi-hats, dark piano lead,
warm saw pad, "ooh" choir in the later hooks.  Soft crash accents can be placed on the
beat nearest to each clip change (--accents).

usage: beat.py --bpm 140.595 --intro-bars 6 --body-bars 102 --tail 7.6 --outro-at 2.62
               --accents 10.05,25.05 --out beat.wav [--info beat.json]
       (--accents / --outro-at are seconds after the drop / after the final hit)
"""
import argparse
import functools
import json
import wave

import numpy as np
from scipy import signal

SR = 48000
BPM = BEAT = STEP = BAR = None
rng = np.random.default_rng(20261205)


def set_tempo(bpm):
    global BPM, BEAT, STEP, BAR
    BPM = bpm
    BEAT = 60.0 / BPM
    STEP = BEAT / 4.0          # 16th note
    BAR = BEAT * 4.0


def hz(m):
    return 440.0 * 2.0 ** ((m - 69) / 12.0)


def filt(x, kind, f, order=2):
    sos = signal.butter(order, f, kind, fs=SR, output="sos")
    return signal.sosfilt(sos, x)


def pan_gains(p):
    a = (p + 1.0) * np.pi / 4.0
    return np.cos(a), np.sin(a)


class Bus:
    def __init__(self, n):
        self.x = np.zeros((2, n))

    def add(self, t, mono, gain=1.0, pan=0.0):
        i = int(round(t * SR))
        n = self.x.shape[1]
        if i >= n or len(mono) == 0:
            return
        if i < 0:
            mono = mono[-i:]
            i = 0
        m = mono[: n - i] * gain
        gl, gr = pan_gains(pan)
        self.x[0, i:i + len(m)] += m * gl
        self.x[1, i:i + len(m)] += m * gr

    def add_stereo(self, t, st, gain=1.0):
        i = int(round(t * SR))
        n = self.x.shape[1]
        if i >= n:
            return
        L = min(st.shape[1], n - i)
        self.x[:, i:i + L] += st[:, :L] * gain


# ----------------------------------------------------------------- drums
def kick():
    n = int(0.32 * SR)
    t = np.arange(n) / SR
    f = 48 + 170 * np.exp(-t / 0.028)
    body = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / 0.11)
    click = filt(rng.standard_normal(n), "highpass", 2500) * np.exp(-t / 0.0025) * 0.30
    x = np.tanh(1.8 * (body + click))
    x[-200:] *= np.linspace(1, 0, 200)
    return x / np.abs(x).max()


def b808(m, dur, glide_from=None, glide_t=0.06, decay=1.4):
    n = max(1, int(dur * SR))
    t = np.arange(n) / SR
    ft = hz(m)
    if glide_from is not None:
        f = ft + (hz(glide_from) - ft) * np.exp(-t / glide_t)
    else:
        f = ft * (1 + 0.45 * np.exp(-t / 0.009))
    x = np.sin(2 * np.pi * np.cumsum(f) / SR)
    env = np.minimum(1, t / 0.0015) * np.exp(-t / decay)
    rel = min(n, int(0.015 * SR))
    env[-rel:] *= np.linspace(1, 0, rel)
    x = x * env
    return np.tanh(2.3 * x) / np.tanh(2.3)          # harmonics so phones can "hear" the 808


def clap():
    n = int(0.45 * SR)
    t = np.arange(n) / SR
    env = np.zeros(n)
    for k, off in enumerate([0.0, 0.010, 0.021, 0.030]):
        s = int(off * SR)
        env[s:] += np.exp(-(t[s:] - off) / (0.0055 if k < 3 else 0.11))
    x = filt(rng.standard_normal(n), "bandpass", [850, 3000]) * env
    return x / np.abs(x).max()


def snare():
    n = int(0.35 * SR)
    t = np.arange(n) / SR
    tone = np.sin(2 * np.pi * np.cumsum(185 + 60 * np.exp(-t / 0.01)) / SR) * np.exp(-t / 0.055)
    nz = filt(rng.standard_normal(n), "highpass", 1800) * np.exp(-t / 0.13)
    x = 0.8 * tone + 0.6 * nz
    return x / np.abs(x).max()


def hat(decay=0.028, length=0.14):
    """Clean, soft closed hat: shaped white noise (no metallic square-wave cluster)."""
    n = int(length * SR)
    t = np.arange(n) / SR
    x = rng.standard_normal(n)
    x = filt(x, "highpass", 7000, 4)
    x = x + 0.6 * filt(x, "bandpass", [8500, 11000], 2)
    x = filt(x, "lowpass", 13500, 2)
    x = x * np.exp(-t / decay) * np.minimum(1, t / 0.0006)
    return x / np.abs(x).max()


def crash(length=2.8):
    n = int(length * SR)
    t = np.arange(n) / SR
    x = rng.standard_normal(n)
    x = filt(filt(x, "highpass", 2800, 2), "lowpass", 12500, 2)
    x = x + 0.4 * filt(x, "bandpass", [4500, 7000], 2)
    x *= np.exp(-t / 0.8) * np.minimum(1, t / 0.002)
    return x / np.abs(x).max()


def impact(length=2.4):
    n = int(length * SR)
    t = np.arange(n) / SR
    f = 30 + 70 * np.exp(-t / 0.25)
    sub = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / 0.7)
    nz = filt(rng.standard_normal(n), "lowpass", 1500) * np.exp(-t / 0.18) * 0.45
    x = np.tanh(1.5 * (sub + nz))
    x[-500:] *= np.linspace(1, 0, 500)
    return x / np.abs(x).max()


def riser(dur):
    n = int(dur * SR)
    nz = rng.standard_normal(n)
    out = np.zeros(n)
    chunk = 512
    zi = None
    for s in range(0, n, chunk):
        p = s / n
        fc = 300 * (7000 / 300) ** (p ** 1.6)
        sos = signal.butter(2, [fc * 0.6, min(fc * 1.6, 20000)], "bandpass", fs=SR, output="sos")
        if zi is None:
            zi = np.zeros((sos.shape[0], 2))
        y, zi = signal.sosfilt(sos, nz[s:s + chunk], zi=zi)
        out[s:s + chunk] = y
    env = np.linspace(0, 1, n) ** 2.2
    t = np.arange(n) / SR
    sweep = np.sin(2 * np.pi * np.cumsum(110 * (8 ** (t / dur))) / SR) * 0.10 * env
    x = out * env + sweep
    return x / np.abs(x).max()


def reverse_crash(dur):
    c = crash(dur + 0.05)[: int(dur * SR)]
    return c[::-1] * np.linspace(0.2, 1, len(c))


# ----------------------------------------------------------------- melodic
@functools.lru_cache(maxsize=512)
def piano(m, dur, vel=0.8, cutoff=None):
    """Soft, dark piano: two slightly detuned strings per partial, stretched partials,
    higher partials die faster, a little felt-hammer noise, damper after `dur`."""
    f0 = hz(m)
    n = int((dur + 1.0) * SR)
    t = np.arange(n) / SR
    x = np.zeros(n)
    B = 0.00035
    tau1 = 2.4 * (220.0 / f0) ** 0.35
    for k in range(1, 13):
        fk = k * f0 * np.sqrt(1 + B * k * k)
        if fk > 8000:
            break
        amp = k ** (-1.7 + 0.5 * vel)
        tau = tau1 / (1 + 0.45 * (k - 1))
        for det in (-0.9, 0.9):
            x += amp * 0.5 * np.sin(2 * np.pi * fk * 2 ** (det / 1200) * t + rng.uniform(0, 6.283)) * np.exp(-t / tau)
    hn = int(0.03 * SR)
    hammer = filt(rng.standard_normal(hn), "lowpass", 1800) * np.exp(-np.arange(hn) / SR / 0.005) * 0.12 * vel
    x[:hn] += hammer
    damp = np.where(t < dur, 1.0, np.exp(-(t - dur) / 0.18))
    x *= damp * np.minimum(1, t / 0.002)
    x = filt(x, "lowpass", cutoff if cutoff else 2200 + 1600 * vel, 2)
    return x / (np.abs(x).max() + 1e-9) * (0.55 + 0.45 * vel)


def pad_chord(notes, dur, cutoff=900):
    n = int((dur + 0.6) * SR)
    t = np.arange(n) / SR
    out = np.zeros((2, n))
    for m in notes:
        f = hz(m)
        for k, det in enumerate([-0.10, -0.035, 0.035, 0.10]):            # detuned saw stack
            ff = f * 2 ** (det / 12)
            ph = (ff * t + rng.uniform()) % 1.0
            out[k % 2] += 2 * ph - 1
    for c in range(2):
        out[c] = filt(out[c], "lowpass", cutoff, 2)
    env = np.minimum(1, t / 0.45) * np.cos(np.clip((t - dur) / 0.6, 0, 1) * np.pi / 2) ** 2
    out *= env / (len(notes) * 2.5)
    return out


def choir(notes, dur):
    """Wordless 'ooh' choir: detuned, vibrato saws through vowel formant filters."""
    n = int((dur + 0.8) * SR)
    t = np.arange(n) / SR
    out = np.zeros((2, n))
    for vi, m in enumerate(notes):
        for k, det in enumerate((-0.09, 0.0, 0.09)):
            ff = hz(m) * 2 ** (det / 12)
            vib = 1 + 0.0045 * np.sin(2 * np.pi * (4.6 + 0.4 * rng.uniform()) * t + rng.uniform(0, 6.28))
            ph = np.cumsum(ff * vib) / SR + rng.uniform()
            out[(vi + k) % 2] += 2 * (ph % 1.0) - 1
    for c in range(2):
        s = out[c]
        out[c] = (1.0 * filt(s, "bandpass", [260, 460], 2) + 0.55 * filt(s, "bandpass", [650, 1000], 2)
                  + 0.12 * filt(s, "bandpass", [2200, 2800], 2))
    env = np.minimum(1, t / 0.55) * np.cos(np.clip((t - dur) / 0.8, 0, 1) * np.pi / 2) ** 2
    out *= env
    return out / (np.abs(out).max() + 1e-9)


# ----------------------------------------------------------------- music data
ROOTS = [29, 37, 34, 36]                               # 808 roots (F1, Db2, Bb1, C2)
PAD = [[53, 56, 60, 65], [49, 53, 56, 61], [46, 49, 53, 58], [48, 52, 55, 60]]
CHOIR = [[60, 65, 68], [61, 65, 68], [61, 65, 70], [60, 64, 67]]
LH = [41, 37, 46, 36]                                  # piano left hand (F2, Db2, Bb2, C2) + octave
# piano lead per chord bar: (step, midi, length_in_steps, velocity)
LEAD = [[(0, 72, 6, 0.85), (6, 68, 4, 0.65), (10, 67, 2, 0.6), (12, 68, 4, 0.7)],
        [(0, 65, 6, 0.8), (6, 68, 4, 0.65), (10, 73, 6, 0.75)],
        [(0, 72, 3, 0.8), (3, 73, 3, 0.65), (6, 72, 4, 0.7), (10, 70, 6, 0.7)],
        [(0, 67, 6, 0.8), (6, 64, 4, 0.65), (10, 67, 2, 0.6), (12, 72, 4, 0.75)]]
# 808 patterns per 4-bar phrase: (step, len, octave_up, glide_from_prev)
B808_HOOK = [[(0, 6, 0, 0), (6, 4, 0, 0), (10, 6, 0, 0)],
             [(0, 3, 0, 1), (3, 7, 0, 0), (10, 4, 0, 0), (14, 2, 1, 1)],
             [(0, 6, 0, 1), (6, 4, 0, 0), (10, 1, 0, 0), (11, 5, 1, 0)],
             [(0, 3, 0, 1), (3, 3, 0, 0), (6, 4, 0, 0), (10, 4, 0, 0), (14, 2, 1, 1)]]
B808_VERSE = [[(0, 10, 0, 0), (10, 6, 0, 0)],
              [(0, 8, 0, 1), (11, 5, 0, 0)],
              [(0, 10, 0, 1), (10, 6, 0, 0)],
              [(0, 6, 0, 1), (6, 4, 0, 0), (12, 4, 1, 1)]]


def section_plan(body_bars):
    """Sections in bars; always ends with a 2-bar build ("outro") into the final hit."""
    base = [("hookA", 16), ("verse", 16), ("hookB", 16), ("break", 4), ("hookC", 16), ("verse", 16), ("hookD", 16)]
    plan, used = [], 0
    for k, n in base:
        n = min(n, body_bars - 2 - used)
        if n < 4:
            break
        plan.append((k, n))
        used += n
    if body_bars - used > 0:
        plan.append(("outro", body_bars - used))
    return plan


def build(intro_bars, body_bars, tail, accents=(), outro_at=None):
    end_t = (intro_bars + body_bars) * BAR
    total = end_t + tail
    N = int(total * SR) + SR
    drums, bass, music, fx, verb_send, delay_send = (Bus(N) for _ in range(6))
    kicks = []
    k1 = kick()
    cl, sn = clap(), snare()
    hats = [hat(0.022 + 0.010 * rng.uniform()) for _ in range(12)]
    ohat = hat(0.15, 0.5)
    crash_s = crash()
    soft_crash = filt(crash(), "lowpass", 7000, 1)
    imp = impact()
    b808_list = []

    def hit_hat(t, vel=1.0, pan=None):
        h = hats[rng.integers(len(hats))]
        drums.add(t + rng.normal(0, 0.0025), h, 0.15 * vel, pan if pan is not None else rng.uniform(-0.3, 0.3))

    def play_piano(t, m, steps, vel, gain, cutoff=None, send=0.35):
        p = piano(m, round(steps * STEP, 4), round(vel, 2), cutoff)
        music.add(t, p, gain, -0.12)
        verb_send.add(t, p, gain * send, -0.12)
        delay_send.add(t, p, gain * 0.22, 0)

    def piano_bar(t0, ci, gain, cutoff=None, sparse=False, cut_last_beat=False, with_lh=True):
        for (st, m, ln, vel) in LEAD[ci]:
            if sparse and st not in (0, 10):
                continue
            if cut_last_beat and st >= 12:
                continue
            play_piano(t0 + st * STEP, m, ln, vel, gain, cutoff)
        if with_lh:
            play_piano(t0, LH[ci], 14, 0.55, gain * 0.55, cutoff, send=0.25)
            play_piano(t0, LH[ci] + 12, 14, 0.5, gain * 0.35, cutoff, send=0.25)

    def play_pad(bar_t, chord_idx, gain, bars=1, cutoff=900):
        p = pad_chord(PAD[chord_idx], BAR * bars, cutoff) * gain
        music.add_stereo(bar_t, p)
        verb_send.add_stereo(bar_t, p, 0.5)

    def play_choir(bar_t, chord_idx, gain, bars=1):
        c = choir(CHOIR[chord_idx], BAR * bars) * gain
        music.add_stereo(bar_t, c)
        verb_send.add_stereo(bar_t, c, 0.6)

    def drop_hit(t, g=1.0):
        fx.add(t, crash_s, 0.24 * g, 0.25)
        fx.add(t, imp, 0.48 * g)
        verb_send.add(t, crash_s, 0.10 * g)

    def snare_roll(t0, steps=16, start_gain=0.08, end_gain=0.5):
        times, s = [], 0.0
        while s < steps:
            times.append(s)
            frac = s / steps
            s += 2.0 if frac < 0.25 else (1.0 if frac < 0.75 else 0.5)
        for s in times:
            g = start_gain + (end_gain - start_gain) * (s / steps) ** 1.5
            drums.add(t0 + s * STEP, sn, g, rng.uniform(-0.1, 0.1))

    plan = section_plan(body_bars)
    info = {"bpm": BPM, "bar_seconds": BAR, "intro_bars": intro_bars, "drop_time": intro_bars * BAR,
            "end_hit_time": end_t, "total_seconds": total, "sections": [], "accents": []}

    # ------------------------------------------------ intro (build-up)
    for b in range(intro_bars):
        t0 = b * BAR
        ci = b % 4
        last = b == intro_bars - 1
        prog = b / max(1, intro_bars - 1)
        cutoff = 650 * (4200 / 650) ** prog                 # piano "opens up" bar by bar
        play_pad(t0, ci, 0.55 + 0.35 * prog, cutoff=500 + 500 * prog)
        piano_bar(t0, ci, 0.30 + 0.12 * prog, cutoff=cutoff, cut_last_beat=last)
        if intro_bars - 3 <= b < intro_bars - 1:            # soft hats come in
            for st in range(0, 16, 2):
                hit_hat(t0 + st * STEP, 0.55 if st % 4 == 0 else 0.35)
        if b == intro_bars - 2:                             # 808 + clap teaser
            bass.add(t0, b808(ROOTS[ci], BAR * 0.95), 0.5)
            drums.add(t0, k1, 0.55)
            drums.add(t0 + 8 * STEP, cl, 0.32, 0.05)
    if intro_bars > 0:
        t_last = (intro_bars - 1) * BAR
        fx.add(t_last, riser(BAR - 2 * STEP), 0.20)
        fx.add(t_last + BAR - 0.9, reverse_crash(0.9 - 2 * STEP), 0.15)
        snare_roll(t_last, 14, 0.05, 0.38)
    info["sections"].append({"kind": "intro", "start": 0.0, "bars": intro_bars})

    # ------------------------------------------------ body
    bar_i = intro_bars
    prev_root = ROOTS[3]
    drop_times = []
    for kind, nb in plan:
        sec_start = bar_i * BAR
        info["sections"].append({"kind": kind, "start": round(sec_start, 3), "bars": nb})
        if kind not in ("break", "outro"):
            drop_hit(sec_start, 1.0 if kind.startswith("hook") else 0.7)
            drop_times.append(sec_start)
        for b in range(nb):
            t0 = (bar_i + b) * BAR
            ci = b % 4
            phrase_end = (b % 8) == 7
            sect_end = b == nb - 1
            hook = kind.startswith("hook")

            if kind == "break":
                play_pad(t0, ci, 0.9, cutoff=700)
                play_choir(t0, ci, 0.10 + 0.03 * b)
                piano_bar(t0, ci, 0.34, cutoff=1500 if b < 2 else 3000, cut_last_beat=sect_end)
                if b >= 1 and not sect_end:
                    for st in range(0, 16, 2):
                        hit_hat(t0 + st * STEP, 0.45)
                if sect_end:
                    fx.add(t0, riser(BAR - 2 * STEP), 0.20)
                    fx.add(t0 + BAR - 0.9, reverse_crash(0.9 - 2 * STEP), 0.15)
                    snare_roll(t0, 14, 0.06, 0.42)
                continue

            if kind == "outro":
                # last bars before the final hit: everything but the drums, then a build
                play_pad(t0, ci, 0.8, cutoff=800)
                play_choir(t0, ci, 0.14)
                piano_bar(t0, ci, 0.36, cut_last_beat=sect_end)
                bass.add(t0, b808(ROOTS[ci], BAR * 0.9 if not sect_end else BAR * 0.7), 0.42)
                drums.add(t0, k1, 0.6)
                kicks.append(t0)
                if sect_end:
                    fx.add(t0, riser(BAR - 2 * STEP), 0.20)
                    fx.add(t0 + BAR - 0.9, reverse_crash(0.9 - 2 * STEP), 0.16)
                    snare_roll(t0, 14, 0.06, 0.42)
                else:
                    drums.add(t0 + 8 * STEP, cl, 0.4, 0.05)
                continue

            # harmony + lead
            play_pad(t0, ci, 0.70 if hook else 0.55)
            if kind in ("hookB", "hookC", "hookD"):
                play_choir(t0, ci, 0.13 if kind != "hookD" else 0.16)
            piano_bar(t0, ci, 0.40 if hook else 0.34, sparse=(kind == "verse" and b % 8 < 4),
                      cut_last_beat=sect_end)

            # 808 + kick
            pat = (B808_HOOK if hook else B808_VERSE)[ci]
            for j, (st, ln, octv, gl) in enumerate(pat):
                if sect_end and st >= 12:
                    continue
                m = ROOTS[ci] + 12 * octv
                if j + 1 < len(pat):
                    ln = min(ln, pat[j + 1][0] - st)
                if sect_end:
                    ln = min(ln, 12 - st)          # leave the last beat empty before the next drop
                b808_list.append((t0 + st * STEP, m, ln * STEP, prev_root if gl else None))
                prev_root = m
                if not (octv and gl):
                    drums.add(t0 + st * STEP, k1, 0.75)
                    kicks.append(t0 + st * STEP)

            # clap + snare on beat 3
            drums.add(t0 + 8 * STEP, cl, 0.48, 0.05)
            drums.add(t0 + 8 * STEP, sn, 0.28)
            verb_send.add(t0 + 8 * STEP, cl, 0.10)
            if hook and ci == 3 and not sect_end:
                drums.add(t0 + 15 * STEP, sn, 0.10)

            # hats: steady 8ths, a 16th push in hooks, one roll per 4 bars
            hat_steps = list(range(0, 12 if sect_end else 16, 2))
            if hook and not sect_end:
                hat_steps += [7, 15] if ci in (0, 2) else []
            for st in sorted(hat_steps):
                hit_hat(t0 + st * STEP, [1.0, 0.5, 0.75, 0.5][st % 4])
            if hook and ci == 1 and not sect_end:          # short 32nd roll
                for k in range(4):
                    hit_hat(t0 + (13 + k * 0.5) * STEP, 0.35 + 0.08 * k)
            if ci == 3 and not sect_end and b % 8 == 7:   # triplet fill at the end of 8 bars
                for k in range(3):
                    hit_hat(t0 + (12 + k * 4 / 3) * STEP, 0.55)
            if hook and ci in (0, 2) and not sect_end:
                drums.add(t0 + 14 * STEP, ohat, 0.07, 0.3)
            if phrase_end and not sect_end and kind != "hookD":
                snare_roll(t0 + 12 * STEP, 4, 0.08, 0.24)
            if sect_end:
                fx.add(t0 + BAR - 0.8, reverse_crash(0.8 - STEP), 0.13)
        bar_i += nb

    # ------------------------------------------------ clip-change accents
    drop = intro_bars * BAR
    eighth = BEAT / 2
    for a in accents:
        t = drop + round(a / eighth) * eighth                # nearest 8th note
        if any(abs(t - d) < BEAT for d in drop_times) or t >= end_t - BEAT:
            continue
        fx.add(t, soft_crash, 0.13, rng.choice([-0.35, 0.35]))
        verb_send.add(t, soft_crash, 0.05)
        fx.add(t - 0.45, reverse_crash(0.45) * 0.6, 0.08)
        info["accents"].append(round(t, 3))

    # ------------------------------------------------ final hit + tail
    drums.add(end_t, k1, 0.9)
    kicks.append(end_t)
    b808_list.append((end_t, ROOTS[0], 3.4, None))
    fx.add(end_t, crash_s, 0.28, 0.2)
    fx.add(end_t, imp, 0.58)
    verb_send.add(end_t, crash_s, 0.15)
    for m, v in [(53, 0.8), (60, 0.7), (65, 0.7), (68, 0.65), (72, 0.6)]:
        play_piano(end_t, m, 16 * 2, v, 0.24, send=0.5)
    play_pad(end_t, 0, 0.8, bars=2, cutoff=700)
    play_choir(end_t, 0, 0.12, bars=2)
    if outro_at is not None:                                 # soft phrase under the end card
        t1 = end_t + outro_at
        for b in range(2):
            piano_bar(t1 + b * BAR, b % 4, 0.26, cutoff=2400, cut_last_beat=(b == 1), with_lh=True)
            play_pad(t1 + b * BAR, b % 4, 0.45, cutoff=650)

    # 808 track (monophonic, each note chokes the previous one)
    b808_list.sort(key=lambda e: e[0])
    for j, (t, m, dur, gfrom) in enumerate(b808_list):
        if j + 1 < len(b808_list):
            dur = min(dur, b808_list[j + 1][0] - t)
        bass.add(t, b808(m, dur + 0.004, gfrom, decay=1.3 if dur > 0.6 else 1.0), 0.50)

    # ------------------------------------------------ effects
    duck = np.zeros(N)
    for k in kicks:
        i = int(k * SR)
        L = min(N - i, int(0.5 * SR))
        if L > 0:
            duck[i:i + L] = np.maximum(duck[i:i + L], np.exp(-np.arange(L) / SR / 0.13))
    music.x *= 1 - 0.35 * duck

    d = int(0.75 * BEAT * SR)                                # dotted-8th ping-pong delay
    dl = np.zeros((2, N))
    src = filt(delay_send.x.sum(0) * 0.5, "lowpass", 3500)
    for k in range(1, 5):
        dl[k % 2, k * d:] += src[: N - k * d] * 0.38 ** k
    ir_n = int(2.6 * SR)                                     # convolution reverb
    ti = np.arange(ir_n) / SR
    ir = np.stack([filt(rng.standard_normal(ir_n), "lowpass", 4500) * np.exp(-6.9 * ti / 2.6) for _ in range(2)])
    ir[:, : int(0.025 * SR)] = 0
    ir /= np.sqrt((ir ** 2).sum(1, keepdims=True))
    vs = verb_send.x + 0.3 * dl
    vs = np.stack([filt(c, "highpass", 250) for c in vs])
    rv = np.stack([signal.fftconvolve(vs[c], ir[c])[:N] for c in range(2)]) * 0.30

    def rms_db(x):
        return 20 * np.log10(np.sqrt((x ** 2).mean()) + 1e-12)
    print("bus RMS dB  drums %.1f  808 %.1f  music %.1f  fx %.1f  delay %.1f  reverb %.1f" % (
        rms_db(drums.x), rms_db(bass.x), rms_db(music.x), rms_db(fx.x), rms_db(0.5 * dl), rms_db(rv)))
    mix = drums.x + bass.x + music.x + fx.x + 0.5 * dl + rv
    mix = np.stack([filt(c, "highpass", 26, 2) for c in mix])
    mix = mix + 0.15 * np.stack([filt(c, "highpass", 3000, 1) for c in mix])   # gentle presence
    mix = mix[:, : int(total * SR)]
    fo = int(min(2.0, tail * 0.4) * SR)
    mix[:, -fo:] *= np.linspace(1, 0, fo) ** 2
    peak = np.abs(mix).max()
    mix = np.tanh(1.25 * mix / peak) / np.tanh(1.25) * 0.94
    return mix, info


def write_wav(path, x):
    y = np.clip(x.T, -1, 1)
    pcm = (y * 32767).astype("<i2")
    with wave.open(path, "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(pcm.tobytes())


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--bpm", type=float, default=140.0)
    ap.add_argument("--intro-bars", type=int, default=2)
    ap.add_argument("--body-bars", type=int, default=90)
    ap.add_argument("--tail", type=float, default=4.0)
    ap.add_argument("--outro-at", type=float)
    ap.add_argument("--accents", default="")
    ap.add_argument("--out", required=True)
    ap.add_argument("--info")
    a = ap.parse_args()
    set_tempo(a.bpm)
    acc = [float(v) for v in a.accents.split(",") if v.strip()]
    mix, info = build(a.intro_bars, a.body_bars, a.tail, acc, a.outro_at)
    write_wav(a.out, mix)
    if a.info:
        with open(a.info, "w") as f:
            json.dump(info, f, indent=2)
    print(json.dumps({k: v for k, v in info.items() if k not in ("sections", "accents")}))
    print(info["sections"])
    print("accents", info["accents"])
