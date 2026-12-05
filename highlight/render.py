#!/usr/bin/env python3
"""
Build the highlight video:
  [optional intro] + raw footage with the paused/circled frames cut out + [optional outro],
  upscaled to 1920x1080 @ 60 fps, with the beat as the soundtrack (normalized to -14 LUFS).

usage: render.py --src raw.mp4 --beat beat.wav --beat-info beat.json --out out.mp4
                 [--intro intro.mp4] [--outro outro.mp4] [--crf 19] [--preset medium]
"""
import argparse
import json
import re
import subprocess

FPS = 60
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


def kept_frames():
    return SRC_FRAMES - sum(b - a + 1 for a, b in CUTS)


def probe_frames(path):
    out = subprocess.run(["ffprobe", "-v", "error", "-count_packets", "-select_streams", "v:0",
                          "-show_entries", "stream=nb_read_packets", "-of", "csv=p=0", path],
                         capture_output=True, text=True, check=True).stdout
    return int(out.strip())


def loudnorm_measure(wav, I, TP, LRA):
    err = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", wav, "-af",
                          f"loudnorm=I={I}:TP={TP}:LRA={LRA}:print_format=json", "-f", "null", "-"],
                         capture_output=True, text=True).stderr
    return json.loads(re.search(r"\{[^{}]*\"input_i\"[^{}]*\}", err, re.S).group(0))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--src", required=True)
    ap.add_argument("--beat", required=True)
    ap.add_argument("--beat-info", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--intro")
    ap.add_argument("--outro")
    ap.add_argument("--crf", default="19")
    ap.add_argument("--preset", default="medium")
    ap.add_argument("--size", default="1920x1080")
    a = ap.parse_args()

    info = json.load(open(a.beat_info))
    W, H = a.size.split("x")
    keep = "not(" + "+".join(f"between(n\\,{s}\\,{e})" for s, e in CUTS) + ")"

    inputs = ["-i", a.src, "-i", a.beat]
    chains = [f"[0:v]select='{keep}',setpts=N/({FPS}*TB),scale={W}:{H}:flags=lanczos,setsar=1,format=yuv420p[hl]"]
    order = []
    intro_frames = outro_frames = 0
    idx = 2
    if a.intro:
        inputs += ["-i", a.intro]
        intro_frames = probe_frames(a.intro)
        chains.append(f"[{idx}:v]fps={FPS},scale={W}:{H},setsar=1,format=yuv420p[intro]")
        order.append("[intro]")
        idx += 1
    order.append("[hl]")
    if a.outro:
        inputs += ["-i", a.outro]
        outro_frames = probe_frames(a.outro)
        chains.append(f"[{idx}:v]fps={FPS},scale={W}:{H},setsar=1,format=yuv420p[outro]")
        order.append("[outro]")
        idx += 1

    total_frames = intro_frames + kept_frames() + outro_frames
    music_frames = round(info["total_seconds"] * FPS)
    pad = max(0, music_frames - total_frames)            # let the final hit ring out over black
    vcat = "".join(order) + f"concat=n={len(order)}:v=1:a=0"
    if pad:
        vcat += f",tpad=stop_mode=add:stop_duration={pad / FPS:.4f}:color=black"
    chains.append(vcat + "[v]")
    total = (total_frames + pad) / FPS

    m = loudnorm_measure(a.beat, -14, -1.5, 11)
    ln = (f"loudnorm=I=-14:TP=-1.5:LRA=11:measured_I={m['input_i']}:measured_TP={m['input_tp']}:"
          f"measured_LRA={m['input_lra']}:measured_thresh={m['input_thresh']}:offset={m['target_offset']}:linear=true")
    chains.append(f"[1:a]aresample=48000,{ln},aresample=48000,atrim=0:{total:.4f},"
                  f"afade=t=out:st={total - 0.6:.4f}:d=0.6[a]")

    cmd = ["ffmpeg", "-hide_banner", "-y", *inputs, "-filter_complex", ";".join(chains),
           "-map", "[v]", "-map", "[a]",
           "-c:v", "libx264", "-preset", a.preset, "-crf", a.crf, "-profile:v", "high", "-level", "4.2",
           "-pix_fmt", "yuv420p", "-r", str(FPS),
           "-c:a", "aac", "-b:a", "256k", "-ar", "48000",
           "-movflags", "+faststart", a.out]
    print(f"intro {intro_frames}f + highlights {kept_frames()}f + outro {outro_frames}f + pad {pad}f "
          f"= {total:.2f}s; drop at {info['drop_time']:.3f}s, end hit at {info['end_hit_time']:.3f}s")
    subprocess.run(cmd, check=True)


if __name__ == "__main__":
    main()
