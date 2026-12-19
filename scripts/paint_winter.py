"""Paint the Kahaani landscape. Uses Pillow and NumPy, no source images.

Run with python scripts/paint_winter.py to rebuild the two WebP assets.
Generated with Pillow 13.0.0 and NumPy 2.5.5.
The units below are in a 1600 x 1000 composition. Light from the moon,
snow particles and the bonfire are separate live layers in the app.
"""

import itertools
import random
from math import cos, pi, sin
from pathlib import Path

import numpy as np
from PIL import Image, ImageChops, ImageColor, ImageDraw

S = 2
WIDTH = 1600
HEIGHT = 1000
DIM = WIDTH * S, HEIGHT * S
random.seed(2026)
rng = np.random.default_rng(2026)
r = random.uniform
pick = random.choice
canvas = Image.new("RGB", DIM)
pen = ImageDraw.Draw(canvas, "RGBA")


def color(c, alpha=255):
    rgb = ImageColor.getrgb("#" + c) if isinstance(c, str) else c
    return *rgb[:3], round(alpha)


def mix(a, b, t):
    return tuple(round(i + (j - i) * t) for i, j in zip(color(a), color(b)))


def poly(pts, c, a=255):
    pen.polygon([(x * S, y * S) for x, y in pts], color(c, a))


def line(pts, w, c, a=255):
    pen.line([(x * S, y * S) for x, y in pts], color(c, a), max(1, round(w * S)), joint="curve")


def oval(x, y, w, h, c, a=255):
    pen.ellipse(((x - w) * S, (y - h) * S, (x + w) * S, (y + h) * S), color(c, a))


def ramp(stops):
    y, colors = zip(*stops)
    col = np.array([color(c)[:3] for c in colors])
    return np.array([np.interp(np.arange(DIM[1]) / S, y, ch) for ch in col.T], dtype=np.uint8).T.reshape(DIM[1], 1, 3)


def light(x, y, w, h, c, power, soft=4):
    # Additive pool of light, brightest in the middle.
    x0, y0, x1, y1 = round((x - w) * S), round((y - h) * S), round((x + w) * S), round((y + h) * S)
    size = x1 - x0, y1 - y0
    ys, xs = np.ogrid[-1:1:100j, -1:1:100j]
    patch = (np.maximum(1 - xs**2 - ys**2, 0) ** soft)[..., None] * power * np.array(color(c)[:3])
    overlay = Image.fromarray(patch.clip(0, 255).astype(np.uint8)).resize(size)
    canvas.paste(ImageChops.add(canvas.crop((x0, y0, x1, y1)), overlay), (x0, y0))


def noise(w, h, size=DIM):
    """Smooth value noise in [-1, 1]."""
    shape = (max(1, round(size[1] / (h * S))), max(1, round(size[0] / (w * S))))
    n = Image.fromarray(rng.uniform(-1, 1, shape).astype("f"))
    return np.asarray(n.resize(size, Image.Resampling.BICUBIC))


def sky():
    size = DIM[0], 600 * S
    sky = ramp(
        [
            (0, "061126"),
            (140, "0c2446"),
            (280, "1e4666"),
            (360, "447394"),
            (425, "809abd"),
            (500, "d3abac"),
            (600, "9696af"),
        ]
    )[: size[1]].astype("f")
    x = np.arange(size[0], dtype="f")[None, :] / S
    y = np.arange(size[1], dtype="f")[:, None] / S
    glow = np.exp(-(((x - 1140) / 370) ** 2) - ((y - 255) / 280) ** 2)
    cloud = sum(noise(w, w / 2.5, size) / (i + 1) for i, w in enumerate([180, 90, 54, 21, 8, 3]))
    arc = np.exp(-(((y - 220 + 95 * np.cos(x * 0.004 + 0.75) + cloud * 25) / 70) ** 2))
    atmosphere = sky + (glow * 27 + cloud * 7 + arc * (cloud + 0.6) * 10)[..., None] * np.array(
        [0.08, 0.92, 1.15], dtype="f"
    )
    canvas.paste(Image.fromarray(np.clip(atmosphere, 0, 255).astype(np.uint8)))
    for _ in range(840):
        x, y = r(0, WIDTH), r(0, 384)
        if (x - 1136) ** 2 + (y - 180) ** 2 < 52**2:
            continue
        a = r(42, 191) * min(1, (384 - y) / 120)
        w = r(0.26, 1.03)
        c = pick(["fffade", "b5f3ff", "ffffff", "f9f4ff"])
        oval(x, y, w, w, c, a)
        if r(0, 1) < 0.08:
            light(x, y, 8, 8, c, 0.28)
            oval(x, y, 1.1, 1.1, c, 221)
    for x, y, h in [
        (288, 145, 5),
        (96, 244, 6),
        (845, 185, 6),
        (965, 95, 4),
        (1300, 214, 7),
        (1510, 133, 5),
        (613, 105, 6),
        (777, 275, 4),
        (1060, 250, 4),
    ]:
        light(x, y, 18, 18, "ffd599", 0.42)
        poly(
            [
                (x, y - h),
                (x + 0.8, y - 0.9),
                (x + h * 0.72, y),
                (x + 0.8, y + 0.9),
                (x, y + h),
                (x - 0.8, y + 0.9),
                (x - h * 0.72, y),
                (x - 0.8, y - 0.9),
            ],
            "fff8d5",
        )


def rough(p, q, factor=0.05, limit=3, horizontal=False):
    """Polyline from p to q, with a broken outline like a dry brush."""
    x, y = p
    u, v = q
    scale = max(abs(x - u), abs(y - v))
    if scale < limit:
        return [p]
    k = r(0.36, 0.64)
    offset = scale * factor
    middle = (x + (u - x) * k + (0 if horizontal else r(-offset, offset)), y + (v - y) * k + r(-offset, offset))
    return rough(p, middle, factor, limit, horizontal) + rough(middle, q, factor, limit, horizontal)


def contour(points, factor=0.03, limit=4, horizontal=False):
    return [pt for p, q in itertools.pairwise(points) for pt in rough(p, q, factor, limit, horizontal)] + points[-1:]


def distance():
    # Ice cliffs of the far side of the valley.
    ridge = contour(
        [
            (0, 370),
            (183, 313),
            (402, 418),
            (546, 354),
            (650, 387),
            (820, 348),
            (968, 399),
            (1100, 356),
            (1155, 373),
            (1225, 335),
            (1323, 393),
            (1410, 347),
            (1600, 393),
        ],
        0.15,
        2,
        True,
    )
    poly([*ridge, (1600, 590), (0, 590)], "6489a4")
    for (x, y), (u, v) in itertools.pairwise(ridge):
        h = r(8, 49)
        poly([(x, y), (u, v), (x - h * 0.85, y + h)], "9ebed2" if y < v else "829fba", r(80, 179))


def peak(x, y, left, right, scale, shadow, snow, sun):
    # Faceted mountain. Each spur is cut into its own lit and shaded snow gullies.
    bottom = y + scale
    ridge = [
        (x - left, bottom),
        (x - left * 0.63, y + scale * 0.48),
        (x - left * 0.51, y + scale * 0.46),
        (x - left * 0.22, y + scale * 0.12),
        (x - left * 0.16, y + 0.17 * scale),
        (x, y),
        (x + 0.22 * right, y + 0.32 * scale),
        (x + 0.29 * right, y + 0.29 * scale),
        (x + 0.5 * right, y + 0.46 * scale),
        (x + 0.6 * right, y + 0.62 * scale),
        (x + right, bottom),
    ]
    ridge = [
        (u + r(-0.053, 0.053) * left, v + r(-0.077, 0.073) * scale) if i not in (0, 5, 10) else (u, v)
        for i, (u, v) in enumerate(ridge)
    ]
    ridge.sort()
    # Mark the central ridge of every peak, and run striations down its face.
    crest = contour(ridge, 0.085, 2, True)
    poly([*crest, (x + right, 600), (x - left, 600)], shadow)

    def scree(path, drift, length, lit):
        for p, q in itertools.pairwise(path):
            span = length * r(0.55, 1.4)
            a, b = p
            end = a + drift * span + r(-5, 5), b + span
            shade = mix(shadow, snow, r(0.2, 0.74)) if not lit else mix(snow, sun, r(0.15, 1))
            poly(contour([p, q, end, p], 0.052, 4), shade, r(100, 220))

    for p, q in itertools.pairwise(ridge):
        ridge_edge = [pt for pt in crest if p[0] <= pt[0] <= q[0]]
        lit = q[1] >= p[1]
        fall = r(0.31, 0.67) * scale
        drift = r(-0.32, 0.63) if lit else r(-0.98, -0.12)
        poly(
            [*ridge_edge, (q[0] + drift * fall, q[1] + fall), (p[0] + drift * fall, p[1] + fall)],
            mix(shadow, snow, 0.5 if lit else 0.12),
            120,
        )
        scree(ridge_edge, drift, 0.32 * scale, lit)
        for j in range(len(ridge_edge) - 1):
            p, q = ridge_edge[j], ridge_edge[j + 1]
            if j % 6 == 0:
                end = p[0] + drift * fall * 0.7, p[1] + fall * 0.7
                poly(
                    contour([p, ridge_edge[min(j + 6, len(ridge_edge) - 1)], end, p], 0.085, 5),
                    mix(snow, sun, r(0.3, 1)) if lit else mix(shadow, snow, r(0.34, 0.74)),
                    r(140, 230),
                )
            if j % 3 == 0:
                end = p[0] + drift * fall * 0.33, p[1] + fall * 0.33
                poly(
                    contour([p, ridge_edge[min(j + 3, len(ridge_edge) - 1)], end, p], 0.065, 3),
                    sun if lit else snow,
                    r(108, 235),
                )
        line(ridge_edge, 1, sun, 140)


def mountains():
    distance()
    peak(213, 337, 262, 222, 174, "294f73", "779ab5", "bad6df")
    peak(604, 353, 205, 295, 172, "284969", "7c9bb6", "b6d3e2")
    peak(1274, 369, 169, 250, 127, "285172", "6d95b0", "bed5e5")
    peak(1146, 358, 171, 173, 137, "244a6e", "80a3bd", "d5eafa")
    peak(375, 312, 275, 321, 215, "1c3c5f", "7098b6", "c4e2e9")
    peak(944, 296, 285, 226, 214, "193959", "6d95b5", "d3eafa")
    peak(760, 364, 240, 213, 168, "163855", "628eb0", "c3deec")
    light(900, 480, 1250, 135, "5085a0", 0.55)
    light(1120, 480, 415, 160, "edbb9e", 0.28)
    # Lower snowfields dissolve into mist.
    mist = Image.new("L", DIM)
    grad = np.minimum(np.linspace(0, 1.6, S * 192)[:, None], 1.0) ** 1.37
    alpha = (grad * 0.89 + (noise(75, 16)[0 : 192 * S] + 0.6) * grad * 0.12) * 255
    mist.paste(Image.fromarray(np.clip(alpha, 0, 255).astype(np.uint8)), (0, 335 * S))
    canvas.paste((75, 121, 158), (0, 0, *DIM), mist)


def conifer(x, y, h, c):
    w = h * r(0.1, 0.22)
    # Uneven branches of small, distant trees.
    poly([(x, y - h), (x + w * 0.7, y), (x - w * 0.7, y)], c)
    for side in [-1, 1]:
        for i in range(1, 10):
            v = i * 0.094
            tip = x + w * side * (0.14 + v) * r(0.62, 1.36)
            base = y - h * (1 - v)
            poly([(x, base - 0.12 * h), (tip, base + h * r(-0.02, 0.09)), (x, base + h * 0.045)], c)


def forest():
    for c, height, baseline in [
        ("426681", 28, 441),
        ("305570", 43, 482),
        ("18435e", 56, 526),
        ("103149", 72, 559),
        ("09283b", 99, 582),
    ]:
        x = -20
        ridge = contour(
            [
                (-30, baseline - 86),
                (197, baseline - 17),
                (327, baseline - 48),
                (630, baseline - 8),
                (840, baseline + 25),
                (1000, baseline + 5),
                (1220, baseline + 35),
                (1470, baseline - 28),
                (1620, baseline - 87),
            ],
            0.055,
            2,
            True,
        )
        poly([*ridge, (1620, 675), (-30, 675)], c)
        while x < 1620:
            y = np.interp(x, *zip(*ridge))
            h = r(0.39, 1.23) * height
            conifer(x, y + 5, h, mix(c, "092534", r(-0.1, 0.25)))
            x += r(0.06, 0.23) * height
    light(1095, 549, 405, 132, "6698b8", 0.35)
    # Distant lights on the far side of the valley.
    for _ in range(34):
        x = pick([r(660, 772), r(1010, 1090), r(1140, 1220)])
        y = 505 + sin(x * 0.025) * 8 + r(-6, 6)
        light(x, y, 16, 11, "ff9953", 0.21)
        oval(x, y, r(0.63, 1.42), 0.97, "ffde91")


def clearing():
    mask = Image.new("L", DIM)
    edge = contour(
        [(0, 536), (218, 531), (521, 575), (737, 564), (967, 591), (1150, 583), (1365, 554), (1600, 560)],
        0.02,
        7,
        True,
    )
    ImageDraw.Draw(mask).polygon([(x * S, y * S) for x, y in [*edge, (1600, 1000), (0, 1000)]], 255)
    ground = ramp(
        [
            (515, "355472"),
            (567, "709aba"),
            (585, "5885b1"),
            (615, "466d99"),
            (680, "638bb5"),
            (765, "6d9aba"),
            (847, "3e638a"),
            (945, "173655"),
            (1000, "0a1c37"),
        ]
    )
    canvas.paste(Image.fromarray(ground).resize(DIM), mask=mask)
    # Snow drifts and soft shadows painted with horizontal strokes.
    for _ in range(1080):
        x = r(0, 1600)
        y = r(591, 990)
        w = r(4, 45)
        h = r(1, 3)
        c = pick(["102b42", "b3d8df"])
        poly([(x, y), (x + w, y - h), (x + w * r(1.2, 1.7), y - h * 0.6), (x + w * 0.47, y + h * 0.48)], c, r(4, 18))
    for i in range(10):
        y = 570 + (i * 3) ** 1.57
        x = r(565, 1030)
        poly(
            contour([(0, y - 90), (x * 0.5, y - 30), (x, y), (x * 0.5, y - 10), (0, y + 86)], 0.015, 12, True),
            "123156",
            r(22, 64),
        )
        v = r(1010, 1460)
        poly(
            contour(
                [(1600, y - 32), (v + 125, y - 12), (v, y + 37), (v + 221, y + 7), (1600, y + 124)], 0.018, 17, True
            ),
            "1a345d",
            r(15, 65),
        )
    for _ in range(650):
        x, y = r(0, 1600), r(590, 947)
        w = r(0.42, 1.7)
        oval(x, y, w, w * 0.58, pick(["a1d3df", "2c5076", "ddecee"]), r(26, 88))
    light(1325, 581, 215, 60, "ff9160", 0.44)


def snowpack(x, y, w, h, c, highlight):
    """A tuft of piled snow, sitting on a bough, with a round uneven edge."""
    points = []
    for i in range(12):
        t = i * pi / 6
        radius = r(0.82, 1.15)
        points.append((x + w * cos(t) * radius, y + h * sin(t) * radius))
    # Two passes of corner cutting soften the piles of powder.
    for _ in range(2):
        points = [
            (x * t + u * (1 - t), y * t + v * (1 - t))
            for (x, y), (u, v) in zip(points, points[1:] + points[:1])
            for t in (0.77, 0.23)
        ]
    poly(points, c)
    line(points[26:40], h * 0.18, highlight, 143)


def spruce(x, y, h, base="082335", blue="2e5372", snow="87a5be", snowfall=0.52, lean=0):
    # Slender varying spires, irregular and heavily weighted with snow.
    oval(x, y, h * 0.2, h * 0.024, "142d4d", 137)
    poly([(x - h * 0.36, y + h * 0.034), (x + h * 0.166, y - h * 0.024), (x, y + h * 0.014)], "214162", 97)
    scale = h / 230
    width = h * r(0.16, 0.26)
    top = y - h
    poly([(x + lean, top), (x - 4 * scale, y), (x + 4 * scale, y)], base)
    line([(x + lean, top), (x - 3 * scale, y)], 1.3 * scale, blue)
    levels = 15 if h > 320 else 11
    for i in range(levels):
        t = (i + 0.3) / levels
        origin = x + (1 - t) * lean
        y0 = top + t * h * 0.89
        # Fill the central shadow mass.
        w = width * (t + 0.15) * 0.51
        poly(
            [
                (origin - w, y0 + h * 0.049),
                (origin - w * 0.26, y0 - h * 0.05),
                (origin + w * 0.66, y0),
                (origin + w, y0 + h * 0.069),
                (origin, y0 + h * 0.062),
            ],
            base,
        )
        for side in [-1, 1]:

            def spray(x0, y0, w, dy, droop, shade, side=side):
                length = abs(w)

                def pos(t):
                    return x0 + w * t, y0 + dy * t + droop * 4 * t * (1 - t)

                # Heavy central bough, with drooping sprays.
                pts = [pos(t / 12) for t in range(13)]
                line(pts, max(1.4, scale), shade)
                feather = max(1.6, (length + width) * 0.074)
                poly(
                    [*pts, *[(u, v + feather * (1 - t / 15)) for t, (u, v) in reversed(list(enumerate(pts)))]], shade
                )
                for j in range(12):
                    f = j / 12
                    a, b = pos(f)
                    span = feather * r(0.65, 1.6) * (1 - f * 0.49)
                    tipx = a + span * side * r(0.26, 1.42)
                    tipy = b + span * r(0.7, 1.86)
                    c = mix(shade, blue, r(0.12, 0.51))
                    poly([(a, b - span * 0.22), (tipx, tipy), (a - span * 0.32 * side, b + span * 0.68)], c)
                    # Small fan of needles under the tip.
                    for k in range(3):
                        line(
                            [(a, b + 0.25 * span), (tipx + r(-0.55, 0.42) * span, tipy + r(-0.21, 0.4) * span)],
                            0.38 * scale,
                            c,
                            182,
                        )
                if r(0, 1) < snowfall:
                    # A bank of snow resting on the top, irregular in shape.
                    intensity = r(0.26, 0.91) * (1.08 if side == -1 else 0.83)
                    c = mix(blue, snow, intensity)
                    f = r(0.02, 0.39)
                    while f < 1:
                        a, b = pos(f)
                        w0 = min(length * 0.25, feather * r(0.67, 1.48))
                        h0 = w0 * r(0.35, 0.7)
                        snowpack(a, b, w0, h0, blue, c)
                        snowpack(a, b - h0 * 0.37, w0 * 0.98, h0 * 0.94, c, snow)
                        f += r(0.069, 0.27)

            span = width * (0.14 + 0.9 * t) * r(0.74, 1.35)
            dy = h * r(0.061, 0.114) * (1 - 0.38 * t)
            y1 = y0 + h * r(-0.02, 0.024)
            dip = h * (0.015 + t * 0.017)
            spray(origin, y1, side * span, dy, dip, base)
            if h > 170:
                spray(
                    origin,
                    y1 + h * 0.027,
                    side * span * r(0.25, 0.75),
                    dy * 0.94,
                    dip * 0.56,
                    mix(base, blue, r(0.1, 0.24)),
                )
    snowpack(x + lean, top + 1.6 * scale, 1.48 * scale, 2.8 * scale, blue, snow)


def trees():
    for x, y, h in [
        (103, 552, 240),
        (228, 571, 182),
        (256, 560, 107),
        (494, 583, 89),
        (740, 559, 112),
        (795, 580, 76),
        (1201, 588, 75),
        (1351, 562, 172),
        (1421, 542, 286),
        (1485, 550, 190),
        (1580, 590, 351),
    ]:
        spruce(x, y, h, "103047", "30516d", "7196ae", 0.55)
    for x, y, h in [
        (1220, 579, 109),
        (1262, 571, 195),
        (1309, 566, 135),
        (1001, 592, 100),
        (914, 587, 157),
        (871, 579, 103),
        (630, 588, 215),
        (354, 608, 319),
        (276, 596, 197),
        (65, 583, 380),
        (1517, 577, 330),
    ]:
        spruce(x, y, h, "09243a", "284666", "819db6", 0.63)
    for x, y, h in [
        (500, 616, 221),
        (716, 616, 167),
        (290, 615, 314),
        (141, 650, 509),
        (68, 683, 405),
        (1574, 605, 503),
    ]:
        spruce(x, y, h, "071c2e", "25425d", "90b6cf", 0.67)


def string_lights(x0, y0, x1, y1, dip, n):
    points = []
    for i in range(n + 1):
        t = i / n
        points.append((x0 + (x1 - x0) * t, y0 + (y1 - y0) * t + 4 * dip * t * (1 - t)))
    line(points, 0.84, "33232a")
    for x, y in points:
        warm = pick(["ffd984", "ffa74a", "ffd373"])
        light(x, y, 19, 19, "ff7615", r(0.18, 0.39))
        light(x, y, 8, 8, warm, 0.92)
        oval(x, y + 1, 1.4, 2, "ffcf71")
        oval(x, y + 1, 0.91, 1.44, "fffbe1")


def cabin():
    # Put down cast shadows and the winding path to the door.
    poly([(1331, 548), (1506, 533), (1582, 567), (1432, 580), (1346, 576)], "223451", 161)
    poly([(1328, 551), (1365, 561), (1615, 575), (1506, 581), (1392, 577)], "1d3459", 155)
    poly([(1355, 556), (1357, 574), (1296, 605), (1216, 622), (1266, 597)], "ffb45c", 38)
    light(1331, 575, 174, 54, "ff9c46", 0.26)
    for i in range(18):
        t = i / 18
        x = 1357 - 140 * t + sin(t * pi * 1.84) * 14 + (i % 2 - 0.5) * 11
        y = 572 + 102 * t + (i % 2 - 0.5) * 3
        w = 2 + 4 * t
        oval(x, y + 1.5, w, w * 0.53, "abcfed", 157)
        oval(x, y, w, w * 0.53, "284461", 115)
        oval(x - w * 0.85, y + w * 0.29, w * 0.41, w * 0.36, "223354", 128)

    # Log walls of the gable and the side of the chalet.
    poly([(1320, 513), (1361, 462), (1407, 511), (1477, 506), (1477, 562), (1407, 574), (1320, 568)], "331f26")
    side = "281d2a"
    for i in range(11):
        x, y = 1320, 514 + i * 5
        line([(x, y), (1407, y + 4)], 4, pick(["683839", "482529", "5a3431"]))
        line([(1407, y + 4), (1478, y - 6)], 4, pick([side, "4c2830", "412733"]))
        oval(x - 1, y, 2.7, 2.2, "341d2a")
        oval(x - 1.6, y - 0.5, 1.75, 1.45, "92563f")
        oval(1407, y + 4, 2.8, 2.4, "1b1722")
        oval(1407.8, y + 3.6, 2.1, 1.7, "693a31")
    for x in range(1324, 1407, 6):
        line([(x, 516), (x, 466 + abs(x - 1361) * 1.13)], 4, pick(["562b26", "5a3031", "653332"]))
    # Snow on the roof, icicles and rafter shadows.
    poly([(1305, 519), (1361, 451), (1442, 449), (1490, 512), (1412, 524), (1361, 469), (1308, 524)], "16172a")
    poly([(1361, 451), (1443, 448), (1488, 507), (1414, 515)], "5b779b")
    poly(
        contour([(1304, 515), (1359, 448), (1443, 444), (1492, 506), (1411, 514), (1362, 463), (1308, 519)], 0.03, 5),
        "acc7df",
    )
    poly([(1361, 454), (1443, 447), (1490, 507), (1414, 515)], "6a87a5")
    for _ in range(61):
        t, u = r(0.05, 0.95), r(0.05, 0.88)
        x, y = 1361 + u * 77 + t * 52, 452 - 6 * u + 60 * t
        line([(x, y), (x + 4, y + 4)], r(0.5, 2.1), "aec5de", r(45, 125))
    line([(1307, 518), (1361, 456), (1414, 516), (1490, 508)], 7, "48272b")
    line([(1309, 522), (1361, 463), (1413, 520), (1491, 512)], 2, "df7c45")
    line([(1305, 511), (1359, 448), (1443, 444)], 4, "d1ddef")
    for i in range(12):
        x, y = 1414 + 6.8 * i, 514 - 0.7 * i
        snowpack(x, y, 5, 3, "7189a7", "b3c8dc")
        if r(0, 1) < 0.4:
            poly([(x - 1, y + 1), (x, y + r(6, 17)), (x + 1.5, y + 1)], "ffead0", 183)
    # Stone chimney and a little ribbon of smoke drifting down the valley.
    poly([(1426, 467), (1426, 425), (1443, 424), (1443, 474), (1432, 477)], "341f2a")
    for y in range(428, 472, 5):
        line([(1427, y), (1437, y + 1)], 3, "774145")
    line([(1423, 426), (1446, 425)], 6, "1c2237")
    snowpack(1434, 422, 13, 3.4, "849db8", "d8edfc")
    for i in range(140):
        t = i / 140
        x = 1434 - 115 * t**1.5 - 12 * sin(t * 10)
        y = 424 - 120 * t
        w = 5 + 13 * t
        oval(x + r(-3, 3), y + r(-3, 3), w, w * 0.83, "cde6fb", 18 * (1 - t))

    # Warm windows and cross bars.
    def window(x, y, w, h):
        poly(
            [(x - w - 3, y - h - 3), (x + w + 3, y - h - 3), (x + w + 3, y + h + 3), (x - w - 3, y + h + 3)], "241820"
        )
        for i in range(h * 2):
            line([(x - w, y - h + i), (x + w, y - h + i)], 1, mix("f58915", "ffe888", i / (h * 2)))
        line([(x, y - h), (x, y + h)], 1.8, "682b1f")
        line([(x - w, y - 2), (x + w, y - 2)], 1.8, "682b1f")
        line([(x - w - 3, y + h + 3), (x + w + 3, y + h + 3)], 3.5, "2f1720")
        line([(x - w - 3, y + h + 2), (x + w + 3, y + h + 2)], 1.3, "ffb761")
        light(x, y, w * 4, h * 3, "ff7611", 0.42)
        light(x, y, w * 2, h * 2.1, "ff8a14", 0.44)

    window(1362, 495, 8, 10)
    window(1335, 540, 9, 11)
    window(1390, 542, 9, 11)
    window(1426, 542, 8, 12)
    window(1453, 539, 8, 12)
    # Wooden door, porch and stairs.
    poly([(1350, 518), (1374, 518), (1374, 571), (1350, 571)], "2d1822")
    line([(1352, 571), (1352, 521), (1372, 521), (1372, 571)], 2, "d77539")
    for i in range(3):
        x = 1356 + 6 * i
        line([(x, 524), (x, 569)], 5, "80412d")
    window(1362, 535, 6, 8)
    oval(1369, 552, 1.7, 1.6, "ffcd69")
    line([(1346, 569), (1378, 570)], 6, "2c1921")
    line([(1346, 567), (1378, 568)], 2, "f39c49")
    line([(1343, 573), (1379, 574)], 4, "4d2829")
    line([(1343, 572), (1379, 573)], 1.9, "ffbf72")
    light(1360, 543, 136, 120, "fa6808", 0.3)
    string_lights(1313, 515, 1411, 518, 4, 12)
    string_lights(1411, 518, 1481, 509, 5, 8)
    # Snow mounds beside the house.
    for x, y in [(1310, 565), (1325, 568), (1399, 572), (1418, 572), (1464, 565), (1482, 560)]:
        snowpack(x, y, 22, 6, "446189", "8199ad")
    for x, y in [(1319, 559), (1346, 564), (1408, 567), (1427, 563), (1461, 561)]:
        light(x, y, 45, 26, "ff941f", 0.52)
    light(1414, 569, 98, 30, "ff7b1b", 0.54)
    spruce(1478, 587, 141, "0a2431", "30465b", "88a7b7", 0.66)
    spruce(1506, 596, 114, "092438", "253f58", "7e9db0", 0.66)
    # Snow fence beside the chalet, leading to the tree.
    posts = [(1380, 602), (1421, 609), (1467, 615), (1518, 627), (1573, 644)]
    for i in [9, 17]:
        line([(x, y - i) for x, y in posts], 5, "2c2332")
        line([(x, y - i - 2.2) for x, y in posts], 1.5, "63849b")
    for x, y in posts:
        line([(x, y), (x + 2, y - 28)], 6, "252031")
        line([(x - 2, y), (x, y - 28)], 1.35, "674c4a")
        snowpack(x + 2, y - 28, 4.6, 2.8, "587692", "b3c3ce")
        snowpack(x, y, 8, 2.9, "446187", "6c8eaa")
    string_lights(1380, 577, 1468, 588, 11, 8)
    string_lights(1468, 588, 1520, 599, 6, 5)


def twig(x, y, h, lean, shade, berries=False):
    def sprig(x, y, l, a, k):
        dx, dy = l * sin(a), -l * cos(a)
        end = x + dx, y + dy
        c = pick(["264963", "35546a", "244359"])
        line([(x, y), end], k * 0.58, shade)
        if k == 1:
            if berries and r(0, 1) < 0.52:
                w = r(2.25, 3.45)
                oval(*end, w, w, "943c32")
                oval(end[0] - 0.4 * w, end[1] - 0.42 * w, w * 0.49, w * 0.36, "ef824f")
                if r(0, 1) < 0.53:
                    snowpack(end[0], end[1] - w * 0.63, w * 0.77, w * 0.43, "67839b", "99b9ca")
                return
            for i in range(10):
                t = r(0, 1)
                s = a + pick([-1, 1]) * r(0.18, 0.78)
                w = l * r(0.33, 0.91) * (1 - t * 0.31)
                start = (x + dx * t, y + dy * t)
                u, v = start[0] + w * sin(s), start[1] - w * cos(s)
                poly([start, (u - w * 0.06, v - w * 0.14), (u, v), (start[0] + w * 0.12, start[1] + w * 0.13)], shade)
                if r(0, 1) < 0.37:
                    line([start, (u, v)], 0.65, c)
        else:
            for side in [-1, 1]:
                t = r(0.47, 0.93)
                sprig(x + t * dx, y + t * dy, l * r(0.41, 0.81), a + side * r(0.29, 0.9), k - 1)
            sprig(*end, l * r(0.56, 0.76), a + r(-0.25, 0.25), k - 1)

    sprig(x, y, h * 0.39, lean, 4)


def drift(x, y, w, h, base="132e4d", body="285078", edge="547da0", top="88afc3"):
    # Snowy low hummock.
    profile = []
    shape = [
        (-1, 0.07),
        (-0.81, 0.23),
        (-0.5, 0.7),
        (-0.32, 0.9),
        (-0.05, 1),
        (0.18, 0.89),
        (0.38, 0.79),
        (0.55, 0.59),
        (0.81, 0.33),
        (1, 0.04),
    ]
    for u, v in shape:
        profile.append((x + u * w, y - r(0.84, 1.03) * v * h))
    arc = contour(profile, 0.017, 8, True)
    poly(arc + [(x + 0.24 * w, y + 0.11 * h), (x - 0.5 * w, y + 0.21 * h)], base, 159)
    poly(arc + [(x + 0.39 * w, y - 0.32 * h), (x - 0.38 * w, y - 0.14 * h)], body, 211)
    poly(
        [
            *arc[:-2],
            (x + 0.62 * w, y - 0.34 * h),
            (x + 0.39 * w, y - 0.51 * h),
            (x + 0.17 * w, y - 0.56 * h),
            (x - 0.09 * w, y - 0.74 * h),
            (x - 0.27 * w, y - 0.62 * h),
            (x - 0.65 * w, y - 0.32 * h),
        ],
        edge,
    )
    line(arc[: int(len(arc) * 0.53)], max(1, h * 0.055), top, 109)


def foreground():
    # Curving blue shadows of the nearby pines.
    for x, y in [(1600, 610), (0, 682), (0, 617), (1600, 687), (0, 740)]:
        side = 1 if x == 0 else -1
        w = side * r(300, 538)
        poly(
            contour(
                [
                    (x, y - 24),
                    (x + w * 0.39, y - 7),
                    (x + w * 0.54, y + 9),
                    (x + w * 0.89, y + 12),
                    (x + w, y + 20),
                    (x + w * 0.34, y + 42),
                    (x, y + 80),
                ],
                0.03,
                12,
            ),
            "112b49",
            56,
        )
    for x, y, w, h in [
        (611, 592, 65, 12),
        (988, 598, 86, 13),
        (446, 629, 131, 18),
        (334, 631, 154, 26),
        (713, 626, 93, 15),
        (1527, 589, 40, 9),
        (184, 664, 129, 23),
        (46, 687, 155, 29),
    ]:
        drift(x, y, w, h, "375a83", "4d7095", "6687aa", "a3bacd")
    for x, y, w, h in [
        (44, 703, 223, 54),
        (257, 695, 166, 24),
        (269, 721, 134, 43),
        (1481, 651, 165, 29),
        (1512, 676, 144, 44),
    ]:
        for _ in range(7):
            twig(x + r(-0.58, 0.57) * w, y - 0.32 * h, r(0.64, 1.96) * h, r(-1, 1), "0e2d42")
        drift(x, y, w, h)
    spruce(35, 794, 710, "061928", "133750", "517f9f", 0.58, -27)
    spruce(1615, 745, 592, "061827", "143758", "5c86a1", 0.68, -12)
    spruce(1574, 739, 309, "061926", "143554", "6f95aa", 0.58, 11)
    string_lights(1435, 359, 1612, 283, 49, 12)
    string_lights(1480, 457, 1618, 389, 34, 9)
    # Nearby banks of snow.
    for x, y, w, h in [
        (148, 792, 218, 59),
        (26, 826, 219, 68),
        (1585, 760, 227, 62),
        (1518, 783, 153, 39),
        (1456, 791, 129, 23),
    ]:
        for _ in range(4):
            twig(x + r(-0.46, 0.46) * w, y - 0.28 * h, r(0.51, 1.31) * h, r(-1, 1), "09233b")
        drift(x, y, w, h)
    poly(
        contour(
            [
                (0, 768),
                (107, 786),
                (314, 812),
                (603, 862),
                (788, 889),
                (1094, 866),
                (1282, 852),
                (1432, 796),
                (1600, 760),
            ],
            0.037,
            7,
            True,
        )
        + [(1600, 1001), (0, 1001)],
        "0f2b46",
        181,
    )
    for x, y, w, h in [
        (81, 825, 149, 62),
        (262, 854, 153, 51),
        (445, 884, 153, 43),
        (607, 906, 193, 46),
        (1569, 822, 169, 62),
        (1479, 834, 161, 41),
        (1330, 878, 211, 39),
        (1522, 887, 133, 45),
    ]:
        drift(x, y, w, h, "0a2038", "1c3855", "2e5273", "426588")
    for side in [1, -1]:
        for i in range(24):
            x = i * 25 if side == 1 else 1600 - i * 21
            y = 855 + 5 * i
            h = r(120, 206) * (1 - i / 27)
            twig(x, y, h, side * r(-0.6, 1.34), "071e33", i % 3 == 0)
        for i in range(10):
            x = 0 if side == 1 else 1600
            y = 755 + 25 * i
            twig(x, y, r(121, 282), side * r(0.5, 1.45), "07192c", i % 4 == 3)
    for x, y, w, h in [
        (147, 877, 287, 57),
        (67, 942, 288, 96),
        (359, 929, 189, 36),
        (624, 923, 235, 45),
        (1583, 906, 257, 64),
        (1358, 938, 248, 39),
        (1188, 962, 169, 54),
    ]:
        drift(x, y, w, h, "081a2c", "142d45", "203d56", "3a5374")


def finish():
    # Grain on cold pressed paper. The original brush marks are broken up at
    # several scales to keep large areas of colour from feeling too flat.
    grain = rng.normal(size=DIM[::-1]).astype("f") * 3.25
    for w, h, s in [(3, 2, 4), (8, 4, 3), (22, 13, 3), (89, 63, 4)]:
        grain += noise(w, h) * s
    pixels = np.array(canvas, dtype="f")
    pixels += grain[..., None] * np.array([0.71, 0.93, 1.0], dtype="f")
    # Small displacements soften the silhouettes like gouache on uneven paper.
    dx = np.rint(noise(3.2, 3.2) * 1.18 + noise(1.1, 1.1) * 0.5).astype("i")
    dy = np.rint(noise(3.2, 3.2) * 1.12 + noise(1.1, 1.1) * 0.55).astype("i")
    dx[: 260 * S] = dy[: 260 * S] = 0
    y, x = np.ogrid[: DIM[1], : DIM[0]]
    pixels = pixels[(y + dy).clip(0, DIM[1] - 1), (x + dx).clip(0, DIM[0] - 1)]
    # Twilight vignette.
    x = np.arange(DIM[0], dtype="f")[None, :] / (S * WIDTH)
    y = np.arange(DIM[1], dtype="f")[:, None] / (S * HEIGHT)
    strength = np.clip(0.11 * (2 * x - 1) ** 4 + np.maximum(0, (y - 0.735) * 4.18) ** 1.41, 0, 0.97)
    pixels += (np.array([6, 21, 35], dtype="f") - pixels) * strength[..., None]
    art = Image.fromarray(np.clip(pixels, 0, 255).astype(np.uint8))
    out = Path(__file__).resolve().parents[1] / "web/public"
    for file, size, quality in [("winter.webp", (2304, 1440), 88), ("winter-small.webp", (1440, 900), 85)]:
        art.resize(size, Image.Resampling.LANCZOS).save(out / file, quality=quality, method=6)


if __name__ == "__main__":
    sky()
    mountains()
    forest()
    clearing()
    trees()
    cabin()
    foreground()
    finish()
