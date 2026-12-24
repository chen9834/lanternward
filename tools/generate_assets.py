#!/usr/bin/env python3
"""Deterministic procedural asset pack for LANTERNWARD.

Generates every texture and audio file the game loads, from fixed seeds:
tileable fBm value noise for albedo / normal / roughness maps, patterned
roof-tile, stone-block, wood-grain and sail-cloth maps, a dusk sky panorama,
a baked valley light/height map, a glow-particle sprite, and two synthesised
stereo loops (valley ambience + pentatonic pluck music). Re-running this
script reproduces the committed assets byte for byte.
"""
import math
import os
import struct
import wave

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.join(os.path.dirname(__file__), '..', 'game', 'assets')
TEX = os.path.join(ROOT, 'textures')
AUD = os.path.join(ROOT, 'audio')
os.makedirs(TEX, exist_ok=True)
os.makedirs(os.path.join(ROOT, 'sky'), exist_ok=True)
os.makedirs(AUD, exist_ok=True)


def rng(seed):
    return np.random.default_rng(seed)


def tileable_noise(size, cells, seed):
    """Value noise on a wrapping lattice, bilinearly upsampled (tileable)."""
    r = rng(seed)
    lattice = r.random((cells, cells)).astype(np.float32)
    ys, xs = np.mgrid[0:size, 0:size].astype(np.float32)
    gx = xs / size * cells
    gy = ys / size * cells
    x0 = np.floor(gx).astype(int) % cells
    y0 = np.floor(gy).astype(int) % cells
    x1 = (x0 + 1) % cells
    y1 = (y0 + 1) % cells
    fx = gx - np.floor(gx)
    fy = gy - np.floor(gy)
    fx = fx * fx * (3 - 2 * fx)
    fy = fy * fy * (3 - 2 * fy)
    top = lattice[y0, x0] * (1 - fx) + lattice[y0, x1] * fx
    bot = lattice[y1, x0] * (1 - fx) + lattice[y1, x1] * fx
    return top * (1 - fy) + bot * fy


def fbm(size, seed, octaves=6, base_cells=4):
    total = np.zeros((size, size), np.float32)
    amp, cells = 1.0, base_cells
    norm = 0.0
    for i in range(octaves):
        total += amp * tileable_noise(size, cells, seed + i * 101)
        norm += amp
        amp *= 0.55
        cells *= 2
    return total / norm


def save_rgb(arr, name, quality=95):
    img = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), 'RGB')
    folder = os.path.join(ROOT, 'sky') if name.startswith('sky_') else TEX
    path = os.path.join(folder, name)
    if name.endswith('.jpg'):
        img.save(path, quality=quality, subsampling=1)
    else:
        img.save(path, optimize=True)
    print(name, os.path.getsize(path))
    return path


def normal_from_height(height, strength, name, out=None):
    if out and height.shape[0] != out:
        height = np.asarray(Image.fromarray(
            (np.clip(height, 0, 1) * 255).astype(np.uint8)).resize(
            (out, out), Image.BILINEAR)).astype(np.float32) / 255
    gx = (np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1)) * strength
    gy = (np.roll(height, -1, axis=0) - np.roll(height, 1, axis=0)) * strength
    nz = np.ones_like(height)
    length = np.sqrt(gx * gx + gy * gy + nz * nz)
    rgb = np.stack([(-gx / length * 0.5 + 0.5) * 255,
                    (gy / length * 0.5 + 0.5) * 255,
                    (nz / length * 0.5 + 0.5) * 255], axis=-1)
    return save_rgb(rgb, name, quality=92)


def roughness_map(size, seed, base, spread, name):
    n = fbm(size, seed, 5, 8)
    v = np.clip((base + (n - 0.5) * spread) * 255, 0, 255)
    return save_rgb(np.stack([v, v, v], axis=-1), name)


def blend(c1, c2, t):
    t = t[..., None]
    return np.array(c1, np.float32) * (1 - t) + np.array(c2, np.float32) * t


# --- terrain: dusk meadow with rock patches and dry grass flecks -------------
def terrain():
    s = 2048  # v6.2: 20MB budget spent on near-field detail
    n = fbm(s, 20261224, 7, 4)
    detail = fbm(s, 777, 6, 32)
    rock_mask = np.clip((fbm(s, 4242, 5, 3) - 0.52) * 3.2, 0, 1)
    img = blend((58, 84, 96), (86, 112, 108), n)          # cold meadow
    img = blend(img, (112, 118, 134), rock_mask)           # exposed rock
    fleck = (detail > 0.78).astype(np.float32) * 0.5
    img = blend(img, (150, 138, 95), fleck)                # dry grass
    img *= (0.82 + detail[..., None] * 0.36)
    grain = fbm(s, 60606, 4, 256)
    img *= (0.88 + grain[..., None] * 0.24)
    blade = fbm(s, 71717, 5, 512)  # fine grass-blade speckle
    img *= (0.84 + blade[..., None] * 0.34)
    pebble = (fbm(s, 81818, 5, 192) > 0.80).astype(np.float32)
    img = blend(img, (128, 130, 138), pebble * 0.55)
    save_rgb(img, 'terrain_albedo.jpg', 93)
    normal_from_height(n * 0.7 + detail * 0.5 + blade * 0.35, 3.2,
                       'terrain_normal.jpg', out=2048)


# --- rock cliff ---------------------------------------------------------------
def rock():
    s = 2048
    n = fbm(s, 909, 7, 5)
    strata = 0.5 + 0.5 * np.sin(np.linspace(0, 46, s)[:, None] + n * 9)
    img = blend((88, 94, 112), (140, 146, 162), n)
    img *= (0.78 + strata[..., None] * 0.30)
    cracks = (fbm(s, 31337, 6, 16) > 0.80).astype(np.float32)
    img = blend(img, (52, 56, 70), cracks * 0.7)
    img *= (0.88 + fbm(s, 70707, 4, 256)[..., None] * 0.24)
    moss = np.clip((fbm(s, 91919, 5, 12) - 0.55) * 2.6, 0, 1)
    img = blend(img, (62, 96, 62), moss * 0.5)          # moss in crevices
    vein = (np.abs(fbm(s, 12121, 6, 24) - 0.5) < 0.012).astype(np.float32)
    img = blend(img, (44, 48, 60), vein * 0.8)          # hairline cracks
    img *= (0.86 + fbm(s, 23232, 4, 512)[..., None] * 0.28)
    save_rgb(img, 'rock_albedo.jpg', 93)


# --- roof tiles ---------------------------------------------------------------
def roof():
    s = 2048
    img = Image.new('RGB', (s, s), (96, 62, 58))
    d = ImageDraw.Draw(img)
    r = rng(1234)
    rows, cols = 12, 14
    th, tw = s // rows, s // cols
    for row in range(rows + 1):
        for col in range(-1, cols + 1):
            off = (row % 2) * tw // 2
            x = col * tw + off
            y = row * th
            shade = 0.82 + r.random() * 0.36
            base = tuple(int(c * shade) for c in (138, 78, 62))
            d.rounded_rectangle([x + 2, y, x + tw - 2, y + th + 14],
                                radius=tw // 3, fill=base,
                                outline=(58, 36, 34), width=3)
            d.arc([x + 8, y + 6, x + tw - 8, y + th + 10], 0, 180,
                  fill=tuple(int(c * 1.25) for c in base), width=5)
    arr = np.asarray(img).astype(np.float32)
    arr *= (0.9 + fbm(s, 222, 5, 24)[..., None] * 0.2)
    moss = np.clip((fbm(s, 34343, 5, 10) - 0.58) * 2.8, 0, 1)
    arr = blend(arr, (70, 102, 66), moss * 0.45)
    arr *= (0.88 + fbm(s, 45454, 4, 384)[..., None] * 0.24)
    save_rgb(arr, 'roof_albedo.jpg', 93)
    height = np.asarray(img.convert('L')).astype(np.float32) / 255
    normal_from_height(height, 3.0, 'roof_normal.jpg', out=1024)


# --- cut stone blocks ---------------------------------------------------------
def stone():
    s = 2048
    img = Image.new('RGB', (s, s), (74, 78, 95))
    d = ImageDraw.Draw(img)
    r = rng(5678)
    rows = 8
    bh = s // rows
    for row in range(rows):
        x = -(row % 2) * 90
        while x < s:
            bw = 150 + int(r.random() * 130)
            shade = 0.85 + r.random() * 0.3
            base = tuple(int(c * shade) for c in (126, 130, 146))
            d.rounded_rectangle([x + 4, row * bh + 4, x + bw - 4, (row + 1) * bh - 4],
                                radius=10, fill=base, outline=(52, 56, 70), width=5)
            x += bw
    arr = np.asarray(img).astype(np.float32)
    arr *= (0.86 + fbm(s, 333, 6, 20)[..., None] * 0.28)
    moss = np.clip((fbm(s, 56565, 5, 14) - 0.54) * 2.6, 0, 1)
    arr = blend(arr, (64, 98, 64), moss * 0.5)
    chip = (fbm(s, 67676, 5, 256) > 0.82).astype(np.float32)
    arr = blend(arr, (150, 152, 160), chip * 0.5)
    save_rgb(arr, 'stone_albedo.jpg', 93)
    height = np.asarray(img.convert('L')).astype(np.float32) / 255
    normal_from_height(height, 3.0, 'stone_normal.jpg', out=1024)


# --- wood grain ---------------------------------------------------------------
def wood():
    s = 2048
    n = fbm(s, 444, 5, 6)
    xs = np.linspace(0, 1, s)[None, :].repeat(s, axis=0)
    grain = 0.5 + 0.5 * np.sin((xs * 26 + n * 2.6) * math.pi * 2)
    planks = ((np.linspace(0, 1, s)[:, None] * 6) % 1 < 0.03).astype(np.float32)
    img = blend((92, 62, 40), (146, 104, 62), grain * 0.75 + n * 0.25)
    img = blend(img, (56, 38, 26), planks.repeat(s, axis=1) * 0.8)
    knots = np.clip((fbm(s, 78787, 5, 18) - 0.72) * 4.0, 0, 1)
    img = blend(img, (62, 40, 24), knots * 0.75)        # knots
    img *= (0.88 + fbm(s, 89898, 4, 512)[..., None] * 0.24)
    save_rgb(img, 'wood_albedo.jpg', 93)


# --- sail cloth with a painted lantern emblem ---------------------------------
def sail():
    s = 1024
    weave = ((np.indices((s, s)).sum(axis=0) % 4) < 2).astype(np.float32)
    n = fbm(s, 555, 5, 8)
    img = blend((216, 198, 158), (238, 226, 188), n)
    img *= (0.94 + weave[..., None] * 0.09)
    pil = Image.fromarray(np.clip(img, 0, 255).astype(np.uint8))
    d = ImageDraw.Draw(pil, 'RGBA')
    cx, cy, rad = s // 2, int(s * 0.42), s // 5
    d.ellipse([cx - rad, cy - rad, cx + rad, cy + rad],
              outline=(168, 58, 44, 235), width=16)
    d.ellipse([cx - s//14, cy - s//10, cx + s//14, cy + s//10], fill=(245, 176, 65, 240))
    d.rectangle([cx - s//11, cy - s//8, cx + s//11, cy - s//10], fill=(90, 61, 43, 240))
    d.rectangle([cx - s//11, cy + s//10, cx + s//11, cy + s//8], fill=(90, 61, 43, 240))
    for dx in (-s//28, 0, s//28):
        d.line([cx + dx, cy - s//10, cx + dx, cy + s//10], fill=(168, 58, 44, 220), width=max(4, s//128))
    save_rgb(np.asarray(pil).astype(np.float32), 'sail_albedo.jpg', 95)


# --- dusk sky panorama ---------------------------------------------------------
def sky():
    w, h = 2048, 1024  # v3: layered dusk cloud sea, not 8K blur
    t = np.linspace(0, 1, h)[:, None].repeat(w, axis=1)
    top = np.array((26, 36, 72), np.float32)
    mid = np.array((78, 86, 128), np.float32)
    low = np.array((214, 132, 95), np.float32)
    img = np.where((t < 0.55)[..., None],
                   blend(low, mid, np.clip(t / 0.55, 0, 1)),
                   blend(mid, top, np.clip((t - 0.55) / 0.45, 0, 1)))
    # Cloud bands from stretched fBm (sampled on a square then resized).
    cloud = np.asarray(Image.fromarray(
        (fbm(2048, 888, 6, 4) * 255).astype(np.uint8)).resize((w, h),
        Image.BILINEAR)).astype(np.float32) / 255
    mask = np.clip((cloud - 0.46) * 3.0, 0, 1) * np.clip(1 - abs(t - 0.42) * 2.0, 0, 1)
    cloud_col = blend((216, 122, 76), (52, 62, 116), np.clip(t * 1.5, 0, 1))
    img = blend(img, cloud_col, mask * 0.78)
    pil = Image.fromarray(np.clip(img, 0, 255).astype(np.uint8))
    d = ImageDraw.Draw(pil)
    r = rng(2024)
    for _ in range(2600):  # stars in the upper sky
        x, y = r.random() * w, r.random() ** 1.8 * h * 0.62
        b = 140 + int(r.random() * 115)
        d.point((x, y), fill=(b, b, min(255, b + 24)))
    # Far ridge silhouettes along the horizon.
    for layer, (base_y, amp, col) in enumerate(
            [(0.86, 90, (62, 66, 96)), (0.93, 60, (42, 48, 74))]):
        pts = [(0, h)]
        for x in range(0, w + 64, 64):
            y = h * base_y - abs(math.sin(x * 0.0016 + layer * 2.4)) * amp \
                - r.random() * 26
            pts.append((x, y))
        pts.append((w, h))
        d.polygon(pts, fill=col)
    save_rgb(np.asarray(pil).astype(np.float32), 'sky_panorama.jpg', 95)


# --- baked valley map: height shading + warm pools at every beacon ------------
def baked_map():
    s = 2048
    # Height field mirrored from game/src/layout.js terrainHeight.
    ys, xs = np.mgrid[0:s, 0:s].astype(np.float32)
    x = xs / s * 400 - 200
    z = ys / s * 260 - 130
    edge = (np.abs(z) / 130) ** 2.2 * 52 + (np.maximum(0, np.abs(x) - 150) / 50) ** 2 * 30
    hills = (5.5 * np.sin(x * 0.021 + 1.7) * np.cos(z * 0.017)
             + 3.2 * np.sin(x * 0.047 - z * 0.031)
             + 1.6 * np.sin(x * 0.11 + z * 0.09))
    height = 7 + edge + hills
    img = blend((44, 58, 95), (120, 132, 158), np.clip(height / 60, 0, 1))
    beacons = [(-75, -15, 42), (15, 30, 42), (125, -45, 42)] + [
        (lx, lz, 11) for lx, lz in
        [(-122, 38), (-102, 16), (-88, -2), (-48, -2), (-22, 10), (-2, 22),
         (42, 18), (68, 2), (92, -16), (110, -32)]]
    warm = np.zeros((s, s), np.float32)
    for bx, bz, rad in beacons:
        d = np.sqrt((x - bx) ** 2 + (z - bz) ** 2)
        warm += np.clip(1 - d / (rad * 1.9), 0, 1) ** 1.6
    img = blend(img, (245, 176, 65), np.clip(warm, 0, 1) * 0.85)
    save_rgb(img, 'baked_valley_light.jpg', 95)


# --- glow particle sprite ------------------------------------------------------
def particle():
    s = 1024
    ys, xs = np.mgrid[0:s, 0:s].astype(np.float32)
    d = np.sqrt((xs - s / 2) ** 2 + (ys - s / 2) ** 2) / (s / 2)
    core = np.clip(1 - d, 0, 1) ** 2.4
    img = blend((20, 16, 30), (255, 214, 130), core)
    save_rgb(img, 'particle_glow.png')



# --- pine foliage, river water, house plaster ----------------------------------
def foliage():
    s = 2048
    n = fbm(s, 1212, 7, 10)
    needles = fbm(s, 3434, 5, 128)
    img = blend((24, 58, 48), (58, 116, 84), n)
    img *= (0.72 + needles[..., None] * 0.55)
    strokes = fbm(s, 13579, 5, 384)  # needle-stroke speckle
    img *= (0.80 + strokes[..., None] * 0.42)
    tips = (fbm(s, 24680, 5, 256) > 0.80).astype(np.float32)
    img = blend(img, (96, 150, 104), tips * 0.5)
    save_rgb(img, 'foliage_albedo.jpg', 93)
    normal_from_height(needles * 0.7 + strokes * 0.5, 2.6,
                       'foliage_normal.jpg', out=1024)


def water():
    s = 2048
    n = fbm(s, 4545, 6, 8)
    waves = 0.5 + 0.5 * np.sin(np.linspace(0, 90, s)[None, :] + n * 14)
    img = blend((18, 42, 74), (64, 104, 142), waves * 0.6 + n * 0.4)
    img *= (0.88 + fbm(s, 11223, 4, 384)[..., None] * 0.24)
    save_rgb(img, 'water_albedo.jpg', 93)
    normal_from_height(waves * 0.7 + n * 0.5, 2.2,
                       'water_normal.jpg', out=1024)


def plaster():
    s = 2048
    n = fbm(s, 6767, 6, 7)
    img = blend((196, 182, 152), (226, 212, 182), n)
    img *= (0.9 + fbm(s, 7878, 5, 64)[..., None] * 0.18)
    grain = fbm(s, 33445, 5, 384)  # wall grain / sand aggregate
    img *= (0.86 + grain[..., None] * 0.28)
    crack = (np.abs(fbm(s, 44556, 6, 14) - 0.5) < 0.010).astype(np.float32)
    img = blend(img, (110, 98, 80), crack * 0.75)       # hairline cracks
    stain = np.clip((fbm(s, 55667, 5, 8) - 0.58) * 2.6, 0, 1)
    img = blend(img, (168, 152, 124), stain * 0.45)     # rain stains
    save_rgb(img, 'plaster_albedo.jpg', 93)
    normal_from_height(n * 0.5 + grain * 0.6 - crack * 0.4, 2.4,
                       'plaster_normal.jpg', out=1024)

# --- synthesised audio ---------------------------------------------------------
SR = 44100


def write_wav(name, stereo):
    # Synthesise to WAV, then encode MP3 160k: same 70 s loops, ~9x smaller.
    import subprocess
    wav_path = os.path.join(AUD, name)
    path = wav_path.replace('.wav', '.mp3')
    pcm = np.clip(stereo, -1, 1)
    frames = (pcm * 32767).astype('<i2').tobytes()
    with wave.open(wav_path, 'wb') as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        wf.writeframes(frames)
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', wav_path,
                    '-codec:a', 'libmp3lame', '-b:a', '160k', path], check=True)
    os.remove(wav_path)
    print(os.path.basename(path), os.path.getsize(path))


def filtered_noise(n, seed, cutoff):
    r = rng(seed)
    x = r.standard_normal(n)
    # One-pole lowpass, two passes for a softer wind/river body.
    a = 1 - math.exp(-2 * math.pi * cutoff / SR)
    y = np.zeros(n)
    acc = 0.0
    for i in range(n):
        acc += a * (x[i] - acc)
        y[i] = acc
    return y / (np.max(np.abs(y)) + 1e-9)


def ambience(seconds=70):
    n = SR * seconds
    t = np.arange(n) / SR
    wind_l = filtered_noise(n, 11, 420) * (0.30 + 0.16 * np.sin(2 * math.pi * 0.05 * t))
    wind_r = filtered_noise(n, 23, 380) * (0.30 + 0.16 * np.sin(2 * math.pi * 0.043 * t + 1.3))
    river = filtered_noise(n, 37, 1400) * 0.10
    mix = np.stack([wind_l + river, wind_r + river * 0.9], axis=1)
    r = rng(99)
    # Sparse night crickets and far lamp bells.
    for _ in range(240):
        start = int(r.random() * (n - SR))
        f = 4200 + r.random() * 900
        dur = int(SR * (0.10 + r.random() * 0.14))
        env = np.hanning(dur) * 0.035
        tone = np.sin(2 * math.pi * f * np.arange(dur) / SR) * env
        side = int(r.random() * 2)
        mix[start:start + dur, side] += tone
    for k in range(9):
        start = int((k + 0.4 + r.random() * 0.5) * n / 9)
        f = [523.25, 587.33, 659.25, 783.99][k % 4]
        dur = int(SR * 2.4)
        tt = np.arange(dur) / SR
        tone = (np.sin(2 * math.pi * f * tt) + 0.4 * np.sin(2 * math.pi * f * 2.76 * tt)) \
            * np.exp(-tt * 2.2) * 0.10
        end = min(n, start + dur)
        mix[start:end, 0] += tone[:end - start] * 0.8
        mix[start:end, 1] += tone[:end - start]
    fade = int(SR * 2)
    mix[:fade] *= np.linspace(0, 1, fade)[:, None]
    mix[-fade:] *= np.linspace(1, 0, fade)[:, None]
    write_wav('valley_ambience.wav', mix * 0.85)


def music(seconds=70):
    n = SR * seconds
    mix = np.zeros((n, 2))
    scale = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25]
    r = rng(20261224)
    # Slow pentatonic plucks over a warm pad, deterministic melody walk.
    idx = 3
    beat = 0.92
    steps = int(seconds / beat)
    for k in range(steps):
        idx = int(np.clip(idx + r.integers(-2, 3), 0, len(scale) - 1))
        if r.random() < 0.22:
            continue
        f = scale[idx]
        start = int(k * beat * SR)
        dur = int(SR * 2.6)
        tt = np.arange(dur) / SR
        tone = (np.sin(2 * math.pi * f * tt)
                + 0.45 * np.sin(2 * math.pi * f * 2 * tt)
                + 0.18 * np.sin(2 * math.pi * f * 3 * tt)) \
            * np.exp(-tt * 1.9) * 0.20
        pan = 0.35 + 0.3 * math.sin(k * 0.7)
        end = min(n, start + dur)
        mix[start:end, 0] += tone[:end - start] * (1 - pan)
        mix[start:end, 1] += tone[:end - start] * pan
    t = np.arange(n) / SR
    for f, amp in [(130.81, 0.075), (196.0, 0.055), (261.63, 0.045)]:
        pad = np.sin(2 * math.pi * f * t + 0.4 * np.sin(2 * math.pi * 0.07 * t)) * amp
        mix[:, 0] += pad
        mix[:, 1] += pad * 0.92
    fade = int(SR * 2)
    mix[:fade] *= np.linspace(0, 1, fade)[:, None]
    mix[-fade:] *= np.linspace(1, 0, fade)[:, None]
    write_wav('lantern_theme.wav', mix * 0.9)


if __name__ == '__main__':
    import sys
    terrain(); rock(); roof(); stone(); wood(); sail()
    sky(); baked_map(); foliage(); water(); plaster()
    if '--textures-only' not in sys.argv:
        ambience(); music()
    total = 0
    for base, _dirs, files in os.walk(ROOT):
        for f in files:
            total += os.path.getsize(os.path.join(base, f))
    print('ASSETS TOTAL', total)
