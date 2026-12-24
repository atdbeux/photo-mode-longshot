# Draws Photo Mode's menu art (images/*.png) from nothing: parchment, wood, plates and frames, in the manner of the
# game's menus. No picture of the game is used. Needs Pillow and numpy: python tools/ui-art/make-ui.py
import os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "images")
S = 2  # pixels a virtual px
A = 2  # drawn this much larger, then reduced
K = S * A
rng = np.random.default_rng(7)


def rgb(h):
    return np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)], float)


def smooth(w, h, cell_x, cell_y=None):
    """Soft noise, -1 to 1, its features about `cell` pixels."""
    cell_y = cell_y or cell_x
    n = rng.normal(size=(max(2, int(h / cell_y) + 3), max(2, int(w / cell_x) + 3)))
    im = Image.fromarray(n.astype(np.float32)).resize((w, h), Image.BICUBIC)
    a = np.asarray(im)
    return a / (np.abs(a).max() + 1e-6)


def paper(w, h, grain=1.0):
    """The game's paper: blotches, fibres and a fine grain."""
    return (smooth(w, h, 70 * K) * 6 + smooth(w, h, 20 * K) * 3.5 + smooth(w, h, 5 * K, 3 * K) * 2
            + smooth(w, h, 1.1 * K) * 8 * grain + smooth(w, h, 0.55 * K) * 9 * grain)


def wobble(n, amp, cell):
    a = np.interp(np.arange(n), np.arange(0, n + cell, cell), rng.normal(size=len(np.arange(0, n + cell, cell))))
    b = np.interp(np.arange(n), np.arange(0, n + cell, cell / 4), rng.normal(size=len(np.arange(0, n + cell, cell / 4))))
    return (a * 0.7 + b * 0.35) * amp


def vertical(w, h, stops):
    ys = np.linspace(0, 1, h)
    c = np.stack([np.interp(ys, [s for s, _ in stops], [rgb(x)[i] for _, x in stops]) for i in range(3)], 1)
    return np.repeat(c[:, None, :], w, 1)


def blur(m, r):
    return np.asarray(Image.fromarray((np.clip(m, 0, 1) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(r)), float) / 255


def save(name, col, alpha, scale=S):
    a = np.dstack([np.clip(col, 0, 255), np.clip(alpha, 0, 1) * 255])
    h, w = alpha.shape
    # reduced with its colour weighted by its alpha, so an edge takes no dark fringe
    pre = a.copy()
    pre[..., :3] *= a[..., 3:] / 255
    to = (round(w / K * scale), round(h / K * scale))
    r = np.dstack([np.asarray(Image.fromarray(pre[..., i].astype(np.float32)).resize(to, Image.BOX)) for i in range(4)])
    al = np.maximum(r[..., 3:], 1e-3) / 255
    r[..., :3] = np.where(r[..., 3:] > 0.5, r[..., :3] / al, 0)
    im = Image.fromarray(np.clip(r + 0.5, 0, 255).astype(np.uint8), "RGBA")
    im.save(os.path.join(OUT, name), optimize=True)
    print(name, im.size, os.path.getsize(os.path.join(OUT, name)))


def ragged(w, h, x0, y0, x1, y1, amp=0.8, cell=40):
    """A rectangle cut by hand: its mask."""
    yy, xx = np.mgrid[0:h, 0:w]
    a = amp * K
    m = (yy >= y0 * K + wobble(w, a, cell * K)[None, :]) & (yy <= y1 * K + wobble(w, a, cell * K)[None, :])
    m &= (xx >= x0 * K + wobble(h, a, cell * K)[:, None]) & (xx <= x1 * K + wobble(h, a, cell * K)[:, None])
    return m.astype(float)


def inside(m, px):
    """How near a mask's edge, 1 at it to 0 `px` in."""
    return np.clip((1 - blur(m, px * K)) * 2, 0, 1) * m


def curl(d, cx, cy, r, start, turns, thick, flip):
    """A curl of the header's edge: a stroke that winds in and thins."""
    n = 220
    for i in range(n + 1):
        t = i / n
        a = start + flip * t * turns * 2 * np.pi
        q = r * (1 - t) ** 0.8 + r * 0.06
        x, y = cx + np.cos(a) * q, cy + np.sin(a) * q
        k = thick * (1 - t) ** 0.55 + 0.7
        d.ellipse([(x - k) * K, (y - k) * K, (x + k) * K, (y + k) * K], fill=255)


def faint(w, h, marks):
    """The swirls printed faintly on the parchment."""
    im = Image.new("L", (w, h), 0)
    d = ImageDraw.Draw(im)
    for cx, cy, r, start, turns, thick, flip in marks:
        curl(d, cx, cy, r, start, turns, thick, flip)
    return blur(np.asarray(im, float) / 255, 0.7 * K)


def header():
    W, H = 630, 170
    w, h = W * K, H * K
    im = Image.new("L", (w, h), 0)
    d = ImageDraw.Draw(im)
    x = np.arange(w) / K
    t = np.abs(x / W * 2 - 1)
    edge = 110 + 9 * np.clip((t - 0.62) / 0.38, 0, 1) ** 1.6 + wobble(w, 1.1, 34 * K)
    d.polygon([(0, 0), (w, 0)] + [(i, edge[min(i, w - 1)] * K) for i in range(w, -1, -6)], fill=255)
    for side in (0, 1):
        flip = 1 if side == 0 else -1
        at = (lambda v: v) if side == 0 else (lambda v: W - v)
        a0 = -np.pi / 2
        for cx, cy, r, th in ((29, 133, 16.5, 5.2), (62, 125, 12.5, 4), (90, 120, 9, 3.1), (112, 116, 6.5, 2.4)):
            # from the edge above, out and round, winding in
            curl(d, at(cx), cy, r, a0, 1.35, th, -flip)
        # a leaf's point between the curls
        for px, py in ((46, 129), (77, 123), (102, 118)):
            d.polygon([((at(px - 6)) * K, 112 * K), (at(px + 6) * K, 112 * K), (at(px) * K, py * K)], fill=255)
    m = np.asarray(im, float) / 255
    # its sides, cut by hand, with room for its shadow
    xx = np.arange(w)[None, :]
    m = m * (xx >= 7 * K + wobble(h, 0.9 * K, 30 * K)[:, None]) * (xx <= w - 7 * K + wobble(h, 0.9 * K, 30 * K)[:, None])
    m = (blur(m, 0.35 * K) > 0.5).astype(float)
    col = vertical(w, h, [(0, "#4a3922"), (0.2, "#6a5535"), (0.62, "#93764a"), (0.72, "#a08050"), (1, "#a5824f")])
    marks = [(118, 58, 44, 2.4, 1.6, 5, 1), (52, 34, 26, 0.4, 1.5, 4, -1), (W - 118, 58, 44, np.pi - 2.4, 1.6, 5, -1),
             (W - 52, 34, 26, np.pi - 0.4, 1.5, 4, 1), (W / 2 - 64, 104, 34, 3.6, 1.2, 4, 1), (W / 2 + 64, 104, 34, -0.46, 1.2, 4, -1)]
    col = col - faint(w, h, marks)[..., None] * 6
    col += paper(w, h)[..., None] * 1.25
    lit = inside(m, 1.3)
    lit[:2 * K] = 0
    col = col * (1 - lit[..., None] * 0.55) + rgb("#d3aa68") * lit[..., None] * 0.55
    side = np.clip((np.abs(np.arange(w) / w * 2 - 1) - 0.8) / 0.2, 0, 1)[None, :, None]
    col *= 1 - side * 0.16
    # its soft shadow on the wood
    sh = np.roll(blur(m, 4 * K), 4 * K, 0) * 0.6
    sh[:3 * K] = 0
    a = m + (1 - m) * sh
    save("header.png", col * m[..., None], a)


def panel():
    W, H = 570, 820
    w, h = W * K, H * K
    xx = np.arange(w)[None, :]
    l, r = 3 * K + wobble(h, 0.8 * K, 60 * K)[:, None], (W - 3) * K + wobble(h, 0.8 * K, 60 * K)[:, None]
    m = ((xx >= l) & (xx <= r)).astype(float)
    col = np.ones((h, w, 3)) * rgb("#2b1d12")
    col += paper(w, h, 0.7)[..., None] * np.array([0.75, 0.62, 0.5])
    near = np.minimum(xx - l, r - xx)
    col *= 1 - 0.28 * np.exp(-np.clip(near, 0, None) / (26 * K))[..., None]
    rim = np.exp(-((near - 1.0 * K) / (0.8 * K)) ** 2)[..., None] * 0.75
    col = col * (1 - rim) + rgb("#7a5a35") * rim
    save("panel.png", col, m * 0.955, 1.4)  # (a picture is at most 4 MiB in the game)


def row():
    """A setting's plate: the label's paper, a thin worn rim, and the value's dark well."""
    W, H = 530, 46
    w, h = W * K, H * K
    m = ragged(w, h, 0.8, 0.8, W - 0.8, H - 0.8, 0.35, 50)
    col = vertical(w, h, [(0, "#654c27"), (0.45, "#70552c"), (1, "#62491f")])
    col += paper(w, h)[..., None] * np.array([1.1, 0.95, 0.7])
    col -= inside(m, 5)[..., None] * 14
    rim = inside(m, 0.7)[..., None]
    col = col * (1 - rim) + rgb("#8a6f40") * rim
    well = ragged(w, h, 274, 3.2, W - 3.2, H - 3.2, 0.25, 50)
    dark = np.ones((h, w, 3)) * rgb("#1f1b11") + paper(w, h, 0.5)[..., None] * 0.5
    dark -= inside(well, 4)[..., None] * 12
    col = col * (1 - well[..., None]) + dark * well[..., None]
    save("row.png", col, m)


def orange(name, W):
    H = 34
    w, h = W * K, H * K
    m = ragged(w, h, 0.7, 0.7, W - 0.7, H - 0.7, 0.55, 26)
    col = vertical(w, h, [(0, "#d4952a"), (0.5, "#c4821f"), (1, "#cc8b25")])
    yy, xx = np.mgrid[0:h, 0:w]
    mid = np.exp(-(((xx / w - 0.5) / 0.36) ** 2 + ((yy / h - 0.5) / 0.34) ** 2))
    col -= mid[..., None] * np.array([18, 16, 6]) + paper(w, h, 0.6)[..., None] * np.array([1.1, 1, 0.4])
    save(name, col, m)


def cursor():
    """The chosen value's white frame, with the game's blue light round it. Its hole is the value's well."""
    P, W, H = 22, 254, 42
    w, h = (W + 2 * P) * K, (H + 2 * P) * K
    out = ragged(w, h, P - 4.2, P - 4.2, P + W + 4.2, P + H + 4.2, 0.6, 34)
    hole = ragged(w, h, P + 0.4, P + 0.4, P + W - 0.4, P + H - 0.4, 0.45, 34)
    line = np.clip(out - hole, 0, 1)
    glow = np.clip(blur(line, 5 * K) * 1.5 + blur(line, 2 * K) * 0.7, 0, 1) * (1 - hole * 0.55)
    a = np.clip(line + (1 - line) * glow * 0.95, 0, 1)
    col = rgb("#ffffff") * line[..., None] + rgb("#7f86ff") * (1 - line[..., None])
    save("cursor.png", col, a)


def tab():
    """The open tab: a darker strip over the parchment, a little past its edge."""
    W, H = 122, 72
    w, h = W * K, H * K
    m = ragged(w, h, 0.8, -4, W - 0.8, H - 3, 0.6, 30)
    col = vertical(w, h, [(0, "#56371b"), (0.5, "#5a3c20"), (1, "#74532f")]) + paper(w, h)[..., None] * np.array([1.1, 0.9, 0.7])
    rim = inside(m, 0.8)[..., None] * 0.8
    col = col * (1 - rim) + rgb("#a17a48") * rim
    top = np.clip(np.arange(h) / (12 * K), 0, 1)[:, None]
    save("tab.png", col, m * top)


def box():
    """A message's box: dark wood, its edge cut by hand."""
    W, H = 780, 64
    w, h = W * K, H * K
    m = ragged(w, h, 3, 3, W - 3, H - 3, 0.7, 36)
    col = np.ones((h, w, 3)) * rgb("#2f2116") + paper(w, h, 0.7)[..., None] * np.array([0.8, 0.65, 0.5])
    col -= inside(m, 6)[..., None] * 9
    rim = inside(m, 0.8)[..., None] * 0.9
    col = col * (1 - rim) + rgb("#7d6038") * rim
    save("box.png", col, m * 0.955)


def fade(name, both):
    """The dark the prompts and the title stand on, fading out at its side (or sides)."""
    w, h = 512, 64 if not both else 128
    x = np.linspace(0, 1, w)
    s = np.clip(x / 0.16, 0, 1) if not both else np.clip(np.minimum(x, 1 - x) / 0.38, 0, 1)
    s = s * s * (3 - 2 * s)
    a = np.repeat(s[None, :], h, 0) * 0.86
    if both:
        y = np.clip(np.minimum(np.linspace(0, 1, h), np.linspace(1, 0, h)) / 0.3, 0, 1)
        a *= (y * y * (3 - 2 * y))[:, None]
    im = np.dstack([np.full((h, w), c, np.uint8) for c in (20, 16, 11)] + [np.uint8(a * 255 + rng.random((h, w)))])
    Image.fromarray(im, "RGBA").save(os.path.join(OUT, name), optimize=True)
    print(name, (w, h), os.path.getsize(os.path.join(OUT, name)))


os.makedirs(OUT, exist_ok=True)
header()
panel()
row()
orange("value.png", 248)
orange("half.png", 124)
cursor()
tab()
box()
fade("bar.png", False)
fade("title.png", True)
