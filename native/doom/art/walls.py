"""Paints our signs over the game's own: doors, crates and screens carry the ring, the product's mark and the Mates' faces.

The outlines are read from packages/shared/src/brand.ts (shapes: its MATE_SHAPES, name to outline), so the signs cannot drift from the logo.
"""

import io
import re
import subprocess

import numpy as np
from PIL import Image

TEAL = 247  # black twice in the game's table; painted (69, 162, 154) for everybody
GRAYS = list(range(80, 112))
STEP = {}  # each colour of the game to its nearest grey; paint() fills it


def outlines(brand, shapes):
    text = open(brand).read()
    mark = text[text.index("export const MATE_MARK = "):text.index("eyeXs", text.index("export const MATE_MARK = "))]
    paths = re.findall(r'"(M[^"]+)"', mark)
    word = re.search(r'ZEROPS_WORDMARK = \{.*?d: "([^"]+)"', text, re.S).group(1)
    silhouette = paths[3]
    ring = silhouette + " M8.36,13.7 V37.74 L21.6,42.75 L34.84,37.69 V13.71 L21.6,8.62 Z"
    return {"mark": paths[0] + " " + paths[1], "ring": ring, "word": word, "window": paths[2], "shapes": shapes}


def cover(d, box, wide, tall):
    """How much of each pixel the outline covers when box is fitted into wide by tall."""
    x, y, w, h = box
    fine = 8
    svg = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{x} {y} {w} {h}" preserveAspectRatio="none" '
           f'width="{wide * fine}" height="{tall * fine}"><path d="{d}" fill="#fff"/></svg>')
    png = subprocess.run(["rsvg-convert"], input=svg.encode(), capture_output=True, check=True).stdout
    a = np.asarray(Image.open(io.BytesIO(png)).convert("RGBA"))[:, :, 3] / 255
    return a.reshape(tall, fine, wide, fine).mean((1, 3))


RING = (0.46, 0.44, 42.28, 50.49)
WORD = (29.6, 10.1, 52, 11.6)


def lighter(px, x, y, mask, by):
    """The game's own way with steel: the sign is the same metal, a few greys lighter (or darker)."""
    for (r, c), a in np.ndenumerate(mask):
        if a > 0.2:
            shade = STEP[px[y + r, x + c]]
            px[y + r, x + c] = GRAYS[int(np.clip(shade - round(by * min(1, a * 1.15)), 0, 31))]


def put(px, x, y, mask, color, over=0.5):
    h, w = mask.shape
    px[y:y + h, x:x + w][mask >= over] = color


# Light, body and shade of each Mate, in the game's colours.
TINTS = {"coral": (17, 21, 26), "amber": (160, 162, 165), "olive": (113, 118, 122), "sky": (194, 197, 200),
         "violet": (16, 171, 173), "rose": (170, 172, 175), "sand": (54, 58, 64), "slate": (82, 88, 94)}


def mate(px, left, top, size, d, tint, state, eyes=0):
    light, body, shade = TINTS[tint]
    whole = cover(d, (0, 0, 100, 100), size, size)
    inner = np.zeros_like(whole)
    inner[1:, 1:] = whole[:-1, :-1]
    away = np.zeros_like(whole)
    away[:-2, :-2] = whole[2:, 2:]
    put(px, left, top, whole, body)
    put(px, left, top, np.where((whole >= 0.5) & (inner < 0.5), 1.0, 0), light)
    put(px, left, top, np.where((whole >= 0.5) & (away < 0.5), 1.0, 0), shade)
    u = size * 0.12
    for side in (-1, 1):
        x = left + size / 2 + side * 1.35 * u
        y = top + size * 0.48
        tall = {"idle": 2, "work": 1.1, "sleep": 0.35, "wide": 2.5, "done": 2}[state] * u
        x0, x1 = round(x - u / 2), round(x + u / 2)
        y0, y1 = round(y - tall / 2), max(round(y + tall / 2), round(y - tall / 2) + 1)
        if state == "sleep":
            x0, x1 = x0 - 1, x1 + 1
        px[y0:y1, x0 + eyes:max(x1, x0 + 2) + eyes] = 0
    if state in ("done", "wide"):
        c = left + size // 2
        y = top + round(size * 0.72)
        px[y, c - 2:c + 2] = 0
        if state == "done":
            px[y - 1, [c - 3, c + 2]] = 0


def paint(textures, art, palette):
    """textures: name -> array of the game's colours; returns only what changed."""
    bright = np.array(palette, float) @ [0.3, 0.59, 0.11]
    STEP.update({i: int(np.argmin(np.abs(bright[GRAYS] - bright[i]))) for i in range(256)})
    out = {}

    def take(name):
        out[name] = textures[name].copy()
        return out[name]

    ring = lambda w, h: cover(art["ring"], RING, w, h)
    word = lambda w, h: cover(art["word"], WORD, w, h)
    logo = lambda w, h: cover(art["mark"], (0, 0, 43.2, 51.4), w, h)

    door, plain = take("SHAWN1"), textures["SHAWN2"]
    door[:, :116] = np.tile(plain, 2)[:, :116]
    lighter(door, 41, 5, ring(35, 41), 7)
    lighter(door, 18, 51, word(82, 17), 7)

    gate = take("BIGDOOR2")
    panel = ring(39, 47)
    lighter(gate, 45, 41, panel, -7)
    lighter(gate, 44, 40, panel, 9)

    rack = take("COMPUTE1")
    rack[8:32, 8:48] = 0
    put(rack, 18, 9, logo(18, 21), TEAL, 0.45)
    for x in (23, 29):
        rack[16:20, x:x + 2] = 4
    rack[31, 11:46:3] = 122

    wall = take("COMPUTE4")
    shapes = list(art["shapes"].values())
    first = wall[6:57, 6:58]
    first[0:21, 0:52] = 0
    put(wall, 11, 9, ring(13, 16), TEAL, 0.45)
    put(wall, 26, 12, word(30, 8), 82, 0.42)
    first[21:][first[21:] != 0] = TEAL
    crew = [((1, 0), "coral", "work"), ((3, 0), "sky", "idle"), ((0, 1), "amber", "done"), ((1, 1), "olive", "sleep"),
            ((2, 1), "rose", "wide"), ((3, 1), "sand", "work")]
    for k, ((c, r), tint, state) in enumerate(crew):
        x, y = c * 64 + 6, r * 64 + 5 + r * 1
        wall[y + 1:y + 52, x + 1:x + 52] = 0
        mate(wall, x + 11, y + 6, 30, shapes[k % len(shapes)], tint, state, (0, 0, 1, 0, 0, -1)[k])
        wall[y + 41, x + 9:x + 44] = 106
        wall[y + 41, x + 9:x + 9 + (22, 8, 35, 0, 14, 29)[k]] = TINTS[tint][1]
        dots = {"work": (4, 9, 5), "idle": (7, 3), "done": (10, 6), "sleep": (3,), "wide": (5, 5, 5)}[state]
        at = x + 9
        for wide in dots:
            wall[y + 44, at:at + wide] = TINTS[tint][2]
            at += wide + 2

    # A sign on a crate is a stencil: the wood shows through, so it only darkens what is there.
    def stencil(px, x, y, mask, dark):
        h, w = mask.shape
        put(px, x, y, np.where((np.indices((h, w)).sum(0) % 7 == 0) & (mask < 0.95), 0, mask), dark, 0.5)

    BROWN, STEEL = 78, 107
    for name in ("CRATE1", "CRATE3", "CRATELIT"):
        px = take(name)
        for top in ((0, 64) if name == "CRATE1" else (64,)):
            stencil(px, 41, top + 22, ring(16, 19), BROWN)
    for name in ("CRATE2", "CRATE3"):
        px = out.get(name, None) if name in out else take(name)
        for top in ((0, 64) if name == "CRATE2" else (0,)):
            stencil(px, 10, top + 23, ring(16, 19), STEEL)
    wide = take("CRATWIDE")
    stencil(wide, 20, 23, ring(16, 19), STEEL)
    stencil(wide, 41, 28, word(47, 11), STEEL)
    stencil(wide, 41, 86, ring(16, 19), BROWN)
    stencil(wide, 61, 92, word(35, 8), BROWN)

    stained = take("CRAWHBP")
    for top, dark in ((32, STEEL), (96, BROWN)):
        stained[top:top + 10, 16:41] = textures["CRATWIDE"][top:top + 10, 16:41]
        stencil(stained, 14, top - 1, word(36, 9), dark)

    comp = take("COMP2")
    comp[78:100, 9:47] = 0
    mate(comp, 18, 79, 20, shapes[0], "sky", "work")
    aqua = take("AQCOMP01")
    aqua[5:27, 100:124] = 0
    put(aqua, 104, 6, logo(17, 20), TEAL, 0.45)
    for x in (109, 114):
        aqua[13:17, x:x + 2] = 4

    # The rooms of the later levels: the old sign goes under what stands beside it, then ours goes on.
    steel = take("BIGDOOR1")
    plate, tone = slice(31, 97), steel[50, 34]
    steel[35:54, plate] = np.vstack([steel[25:35, plate], steel[54:63, plate]])
    put(steel, 34, 37, word(60, 15), tone, 0.45)

    long = take("CR128LB")
    long[33:40, 16:39] = long[49:56, 16:39]
    stencil(long, 14, 33, word(36, 9), BROWN)
    stencil(long, 55, 23, ring(16, 19), BROWN)

    def under_blood(px, y, below):
        rows, wood = slice(y - 1, y + 8), px[below:below + 9, 14:42].copy()
        letters = np.isin(px[rows, 14:42], LETTERS)
        px[rows, 14:42][letters] = wood[letters]
        clean = px[y:y + 8, 14:45].copy()
        stencil(px, 14, y, word(31, 8), BROWN)
        blood = np.isin(clean, REDS)
        px[y:y + 8, 14:45][blood] = clean[blood]

    LETTERS = np.unique(textures["CR128LB"][33:40, 16:39][bright[textures["CR128LB"][33:40, 16:39]] < 40])
    reds = np.array(palette, int)
    REDS = np.flatnonzero((reds[:, 0] > 80) & (reds[:, 1] < 40))
    bloody = take("CR64HBBP")
    under_blood(bloody, 97, 113)
    written = take("CR64HBRM")
    under_blood(written, 34, 113)
    written[97:117, 6:60] = bloody[97:117, 6:60]

    moss = take("MTNT1")
    moss[54:75, 27:101] = moss[76:97, 27:101]
    colors = np.array(palette, float)
    own = np.array([i for i in np.unique(moss) if colors[i][1] > colors[i][2]])
    for (r, c), a in np.ndenumerate(word(76, 17)):
        if a >= 0.45:
            at = 56 + r, 26 + c
            moss[at] = own[np.argmin(((colors[own] - colors[moss[at]] * 0.3) ** 2).sum(1))]

    panel = take("SHAWN3")
    for r in (*range(4, 28), *range(38, 66)):
        ends = STEP[panel[r, 11]], STEP[panel[r, 53]]
        panel[r, 11:54] = [GRAYS[round(shade)] for shade in np.linspace(*ends, 43)]
    for top in (5, 41):
        lighter(panel, 22, top, ring(19, 22), -6)

    glass = take("SMGLASS1")
    edge = glass[56, 40]
    for top in (49, 113):
        glass[top + 1:top + 12, 38:61] = 0
        put(glass, 50, top - 1, ring(9, 11), edge)

    chart = take("PLANET1")
    chart[11:27, 10:30] = chart[11:27, 30:31]
    put(chart, 14, 11, logo(12, 15), TEAL, 0.45)
    return out
