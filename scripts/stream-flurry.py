#!/usr/bin/env python3
"""Emit a flurry of pixels for `idm stream`. No dependencies.

    python3 scripts/stream-flurry.py | ./rust-cli/target/release/idm stream -a IDM-2E8006

Phases: random sparkles, then a bouncing comet with a fading tail.
Each line is one stream command; `idm stream` sends only pixels that changed.
"""
import argparse
import colorsys
import random
import sys
import time

p = argparse.ArgumentParser()
p.add_argument("--size", type=int, default=64)
p.add_argument("--seconds", type=float, default=20, help="length of each phase")
p.add_argument("--fps", type=float, default=10)
args = p.parse_args()
S = args.size


def out(line):
    try:
        sys.stdout.write(line + "\n")
        sys.stdout.flush()
    except BrokenPipeError:  # idm exited (e.g. device disconnected)
        sys.stderr.close()
        sys.exit(0)


def hexcol(h, s=1.0, v=1.0):
    r, g, b = colorsys.hsv_to_rgb(h % 1.0, s, v)
    return f"{int(r * 255):02x}{int(g * 255):02x}{int(b * 255):02x}"


out("clear")

# Phase 1: sparkles. A few new coloured pixels per tick; old ones go dark.
live = []
end = time.time() + args.seconds
while time.time() < end:
    cmds = []
    for _ in range(12):
        x, y = random.randrange(S), random.randrange(S)
        cmds.append(f"{x} {y} {hexcol(random.random())}")
        live.append((x, y))
    while len(live) > 60:
        x, y = live.pop(0)
        cmds.append(f"{x} {y} 000000")
    out("px " + " ".join(cmds))
    out(f"sleep {int(1000 / args.fps)}")

out("clear")

# Phase 2: a comet bouncing around the screen, leaving a fading tail.
x, y, dx, dy = 5.0, 9.0, 1.7, 1.1
tail = []
hue = 0.0
end = time.time() + args.seconds
while time.time() < end:
    x += dx
    y += dy
    if not 0 <= x < S:
        dx, x = -dx, max(0, min(S - 1, x))
    if not 0 <= y < S:
        dy, y = -dy, max(0, min(S - 1, y))
    hue += 0.01
    tail.insert(0, (int(x), int(y)))
    cmds = []
    for i, (tx, ty) in enumerate(tail[:8]):
        cmds.append(f"{tx} {ty} {hexcol(hue, 1.0, 1.0 - i / 8)}")
    if len(tail) > 8:
        tx, ty = tail.pop()
        if (tx, ty) not in tail:
            cmds.append(f"{tx} {ty} 000000")
    out("px " + " ".join(cmds))
    out(f"sleep {int(1000 / args.fps)}")
