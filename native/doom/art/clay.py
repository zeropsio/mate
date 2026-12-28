"""Small models of balls, boxes and tubes, lit and shot down to the game's pixels and colours.

One unit is one pixel of the game; x goes right, y up from the floor, z toward the camera.
"""

import math

import numpy as np
from scipy.ndimage import gaussian_filter

FINE = 3
LIGHT = np.array([-0.52, 0.68, 0.52]) / np.linalg.norm([-0.52, 0.68, 0.52])
HALF = (LIGHT + np.array([0, 0, 1])) / np.linalg.norm(LIGHT + np.array([0, 0, 1]))

# Places in the game's palette, light to dark. The seven that carry the Mate's face are left out.
RAMPS = {
    "clay": [210, 54, 56, 58, 60, 61, 62, 63, 64, 65, 67, 68, 70, 72, 74, 76, 78],
    "cream": [48, 49, 50, 51, 128, 129, 130, 132, 133, 135, 137, 139, 141, 142],
    "white": [4, 80, 81, 82, 83, 85, 87, 89, 91, 93, 96, 99, 102, 105],
    "steel": [80, 82, 85, 87, 89, 91, 93, 95, 97, 99, 101, 103, 105, 107, 109, 111],
    "coal": [85, 91, 96, 99, 96, 99, 101, 103, 105, 106, 107, 108, 109, 110, 111, 5, 6, 7],
    "cloth": [97, 100, 102, 104, 105, 106, 107, 108, 109, 110, 110, 111, 5, 6, 7],
    "suit": [201, 203, 204, 205, 206, 207, 241, 241, 242, 243, 244, 245, 246],
    "navy": [200, 202, 204, 205, 206, 207, 241, 242, 243, 244, 245, 246],
    "red": [171, 173, 174, 175, 176, 177, 178, 179, 180, 181, 183, 184, 185, 186, 187, 188, 189],
    "green": [112, 113, 114, 115, 116, 117, 118, 119, 120, 121, 122, 123, 124, 125, 126],
    "brass": [226, 227, 160, 161, 162, 163, 163, 164, 165, 165, 166, 166, 167, 237],
    "pink": [16, 17, 18, 19, 20, 21, 22, 24, 25, 26, 28, 30, 32, 35, 38, 41],
    "purple": [250, 250, 251, 251, 252, 252, 253, 253, 254, 254, 6],
    "ice": [4, 192, 192, 193, 193, 194, 195, 196, 197, 199, 201],
    "wood": [64, 65, 66, 67, 68, 70, 71, 72, 73, 74, 75, 76, 77, 78, 79],
    "orange": [211, 212, 213, 214, 215, 216, 217, 218, 219, 220, 221, 222, 223, 232, 233, 234, 235],
    "beige": [49, 128, 129, 130, 131, 132, 133, 134, 135, 136, 138, 139, 140, 142, 143],
    "terra": [55, 56, 57, 57, 58, 58, 59, 60, 61, 62, 63, 64, 66, 69],
    "rusty": [221, 222, 223, 232, 233, 234, 235, 235, 77, 78, 79],
    "stone": [84, 86, 89, 91, 93, 95, 97, 99, 101, 103, 105, 107, 108],
    "tea": [58, 60, 62, 64, 66, 68, 70, 72, 74, 76],
}
# These give their own light.
GLOWS = {"glow": 4, "glare": 226, "fire": 215, "ember": 219, "ink": 0, "lines": 104, "blue": 201,
         "deep": 205, "mint": 114, "leaf": 118, "rose": 173, "cherry": 177, "sky": 194, "violet": 251,
         "sun": 160, "plum": 254, "mute": 92, "berry": 24, "rust": 220}
GLOSS = {"coal": 0.75, "steel": 0.6, "brass": 0.7, "pink": 0.55, "ice": 0.8, "purple": 0.45, "suit": 0.12,
         "navy": 0.5, "red": 0.3, "orange": 0.4, "tea": 0.7, "white": 0.15}
GRAIN = {"clay": 0.10, "terra": 0.08, "wood": 0.14, "stone": 0.16, "suit": 0.08, "cream": 0.07, "beige": 0.06, "coal": 0.02,
         "cloth": 0.12}
NAMES = list(RAMPS) + list(GLOWS)
CODE = {name: i for i, name in enumerate(NAMES)}


def turn(x=0.0, y=0.0, z=0.0):
    """A turn in degrees about x, then y, then z."""
    a, b, c = (math.radians(v) for v in (x, y, z))
    rx = np.array([[1, 0, 0], [0, math.cos(a), -math.sin(a)], [0, math.sin(a), math.cos(a)]])
    ry = np.array([[math.cos(b), 0, math.sin(b)], [0, 1, 0], [-math.sin(b), 0, math.cos(b)]])
    rz = np.array([[math.cos(c), -math.sin(c), 0], [math.sin(c), math.cos(c), 0], [0, 0, 1]])
    return rz @ ry @ rx


class Piece:
    def __init__(self, kind, at, size, mat, turned=None, paint=None):
        self.kind, self.size, self.mat, self.paint = kind, size, mat, paint
        self.at = np.array(at, float)
        self.turned = np.eye(3) if turned is None else turned

    def reach(self):
        s = self.size
        if self.kind == "ball":
            return max(s)
        if self.kind == "box":
            return math.hypot(*s[:3])
        if self.kind in ("tube", "cone"):
            return math.hypot(max(s[0], s[1]) if self.kind == "cone" else s[0], s[-1])
        if self.kind == "ring":
            return s[0] + s[1]
        return s[2] / 2 + max(s[0], s[1])

    def far(self, p):
        """The distance from points of the piece's own space to its surface."""
        s = self.size
        if self.kind == "ball":
            r = np.array(s, float)
            k0 = np.linalg.norm(p / r, axis=-1)
            k1 = np.linalg.norm(p / (r * r), axis=-1)
            return np.where(k1 < 1e-6, -min(s), k0 * (k0 - 1) / np.maximum(k1, 1e-6))
        if self.kind == "box":
            q = np.abs(p) - np.array(s[:3]) + s[3]
            return np.linalg.norm(np.maximum(q, 0), axis=-1) + np.minimum(q.max(axis=-1), 0) - s[3]
        if self.kind == "tube":
            d = np.stack([np.hypot(p[..., 0], p[..., 2]) - s[0], np.abs(p[..., 1]) - s[1]], -1)
            return np.minimum(d.max(-1), 0) + np.linalg.norm(np.maximum(d, 0), axis=-1)
        if self.kind == "cone":
            low, high, h = s
            r = low + (high - low) * np.clip((p[..., 1] + h) / (2 * h), 0, 1)
            slope = math.cos(math.atan2(abs(high - low), 2 * h))
            d = np.stack([(np.hypot(p[..., 0], p[..., 2]) - r) * slope, np.abs(p[..., 1]) - h], -1)
            return np.minimum(d.max(-1), 0) + np.linalg.norm(np.maximum(d, 0), axis=-1)
        if self.kind == "ring":
            return np.hypot(np.hypot(p[..., 0], p[..., 2]) - s[0], p[..., 1]) - s[1]
        low, high, long = s
        share = np.clip(p[..., 1] / long + 0.5, 0, 1)
        q = p.copy()
        q[..., 1] -= (share - 0.5) * long
        return np.linalg.norm(q, axis=-1) - (low + (high - low) * share)


def ball(at, size, mat, turned=None, paint=None):
    return Piece("ball", at, (size,) * 3 if np.isscalar(size) else size, mat, turned, paint)


def box(at, size, mat, turned=None, paint=None, soft=0.6):
    return Piece("box", at, (*size, min(soft, *size)), mat, turned, paint)


def tube(at, radius, half, mat, turned=None, paint=None):
    return Piece("tube", at, (radius, half), mat, turned, paint)


def cone(at, low, high, half, mat, turned=None, paint=None):
    return Piece("cone", at, (low, high, half), mat, turned, paint)


def ring(at, radius, thick, mat, turned=None):
    return Piece("ring", at, (radius, thick), mat, turned)


def limb(a, b, low, high, mat, paint=None):
    """A round stick from a to b, thick low at a and high at b."""
    a, b = np.array(a, float), np.array(b, float)
    along = b - a
    long = max(1e-3, np.linalg.norm(along))
    up = along / long
    side = np.cross(up, [0, 0, 1.0])
    if np.linalg.norm(side) < 1e-3:
        side = np.array([1.0, 0, 0])
    side /= np.linalg.norm(side)
    return Piece("limb", (a + b) / 2, (low, high, long), mat, np.stack([side, up, np.cross(side, up)], 1), paint)


class Part:
    """Pieces that hold together: melted into one another by melt, and one thing when the model falls apart."""

    def __init__(self, *pieces, melt=0.0, name=""):
        self.pieces, self.melt, self.name = list(pieces), melt, name

    def middle(self):
        return np.mean([p.at for p in self.pieces], axis=0)

    def moved(self, turned=None, about=None, by=(0, 0, 0)):
        turned = np.eye(3) if turned is None else turned
        about = self.middle() if about is None else np.array(about, float)
        made = Part(melt=self.melt, name=self.name)
        for p in self.pieces:
            made.pieces.append(Piece(p.kind, turned @ (p.at - about) + about + np.array(by, float), p.size, p.mat,
                                     turned @ p.turned, p.paint))
        return made


def moved(parts, turned=None, about=(0, 0, 0), by=(0, 0, 0)):
    return [part.moved(turned, about, by) for part in parts]


def fallen(parts, time, seed=1, push=5.0, up=7.0, keep=(), rest=2.0, spin=70, spread=1.0):
    """The parts time frames after they let go: thrown out, pulled down, lying where they land."""
    dice = np.random.default_rng(seed)
    made = []
    for part in parts:
        roll = dice.uniform(-1, 1, 3)
        rise = dice.uniform(0.5, 1.1)
        if part.name in keep:
            made.append(part)
            continue
        c = part.middle()
        out = np.array([c[0] * 0.25 * spread + roll[0] * push, 0, roll[1] * push * 0.6 + 1])
        fall, high = 13.0, c[1]
        lands = (up * rise + math.sqrt((up * rise) ** 2 + 2 * fall * max(0, high - rest))) / fall
        t = min(time, lands)
        y = high + up * rise * t - fall * t * t / 2
        slid = t + 0.35 * min(1.5, max(0, time - lands))
        made.append(part.moved(turn(roll[2] * spin * t, roll[0] * spin * 0.6 * t, roll[1] * spin * t), None,
                               (out[0] * slid, max(rest, y) - high, out[2] * slid)))
    return made


def shot(parts, yaw=0.0, size=(116, 108), foot=90, pitch=7.0):
    """The palette place of each pixel, -1 where nothing is: the model turned by yaw degrees."""
    wide, tall = size
    w, h = wide * FINE, tall * FINE
    deep = np.full((h, w), -1e9)
    mats = np.full((h, w), -1, int)
    shade = np.zeros((h, w))
    camera = turn(x=pitch) @ turn(y=yaw)
    xs = (np.arange(w) + 0.5) / FINE - wide / 2
    ys = foot - (np.arange(h) + 0.5) / FINE

    for part in parts:
        if not part.pieces:
            continue
        spots = [camera @ p.at for p in part.pieces]
        frames = [camera @ p.turned for p in part.pieces]
        reach = [p.reach() + part.melt for p in part.pieces]
        x0 = min(s[0] - r for s, r in zip(spots, reach)); x1 = max(s[0] + r for s, r in zip(spots, reach))
        y0 = min(s[1] - r for s, r in zip(spots, reach)); y1 = max(s[1] + r for s, r in zip(spots, reach))
        near = max(s[2] + r for s, r in zip(spots, reach)) + 0.5
        back = min(s[2] - r for s, r in zip(spots, reach)) - 0.5
        cols = np.where((xs >= x0) & (xs <= x1))[0]
        rows = np.where((ys >= y0) & (ys <= y1))[0]
        if len(cols) == 0 or len(rows) == 0:
            continue
        gx, gy = np.meshgrid(xs[cols], ys[rows])

        def far(points, which=False):
            found = [p.far((points - s) @ f) for p, s, f in zip(part.pieces, spots, frames)]
            least = found[0]
            for other in found[1:]:
                if part.melt > 0:
                    mix = np.clip(0.5 + 0.5 * (other - least) / part.melt, 0, 1)
                    least = other * (1 - mix) + least * mix - part.melt * mix * (1 - mix)
                else:
                    least = np.minimum(least, other)
            return (least, np.argmin(np.stack(found), 0)) if which else least

        px, py = gx.ravel(), gy.ravel()
        pz = np.full(px.shape, near)
        live = np.arange(px.size)
        hit = np.zeros(px.size, bool)
        for _ in range(48):
            points = np.stack([px[live], py[live], pz[live]], -1)
            d = far(points)
            touched = d < 0.04
            hit[live[touched]] = True
            pz[live] -= np.where(touched, 0, d * 0.92)
            live = live[~touched & (pz[live] > back)]
            if live.size == 0:
                break
        if not hit.any():
            continue
        at = np.where(hit)[0]
        points = np.stack([px[at], py[at], pz[at]], -1)
        step = 0.08
        normal = np.stack([far(points + np.eye(3)[i] * step) - far(points - np.eye(3)[i] * step) for i in range(3)], -1)
        normal /= np.maximum(np.linalg.norm(normal, axis=-1, keepdims=True), 1e-6)
        _, which = far(points, True)
        mat = np.zeros(at.size, int)
        lit = 0.14 + 0.66 * np.maximum(0, normal @ LIGHT) + 0.2 * (0.5 + 0.5 * normal[:, 1])
        lit -= 0.12 * (1 - np.abs(normal[:, 2])) ** 3
        glint = np.maximum(0, normal @ HALF)
        for i, piece in enumerate(part.pieces):
            mine = which == i
            if not mine.any():
                continue
            local = (points[mine] - spots[i]) @ frames[i]
            names = np.full(mine.sum(), CODE[piece.mat])
            if piece.paint is not None:
                painted = piece.paint(local, normal[mine] @ frames[i])
                names = np.where(painted >= 0, painted, names)
            mat[mine] = names
            cell = np.floor(local * 0.9 + 100).astype(int)
            noise = ((cell[:, 0] * 73856093 ^ cell[:, 1] * 19349663 ^ cell[:, 2] * 83492791) % 997) / 997 - 0.5
            grain = np.array([GRAIN.get(n, 0.03) for n in NAMES])[names]
            gloss = np.array([GLOSS.get(n, 0.0) for n in NAMES])[names]
            lit[mine] += noise * grain * 2 + gloss * glint[mine] ** 22
        row, col = rows[at // len(cols)], cols[at % len(cols)]
        front = points[:, 2] > deep[row, col]
        row, col = row[front], col[front]
        deep[row, col], mats[row, col], shade[row, col] = points[front, 2], mat[front], lit[front]

    full = mats >= 0
    flat = np.where(full, deep, 0)
    for blur, much in ((2.5, 0.16), (7.0, 0.12)):
        weight = gaussian_filter(full.astype(float), blur)
        around = gaussian_filter(flat, blur) / np.maximum(weight, 1e-3)
        shade -= np.where(full, much * np.clip((around - flat) / (blur * 1.1), -0.35, 1.6), 0)

    out = np.full((tall, wide), -1, int)
    middle = np.full((tall, wide), -1e9)
    cells = lambda a: a.reshape(tall, FINE, wide, FINE).transpose(0, 2, 1, 3).reshape(tall, wide, FINE * FINE)
    cm, cs, cd = cells(mats), cells(shade), cells(deep)
    keep = np.full((tall, wide), -1, int)
    light = np.zeros((tall, wide))
    for y, x in zip(*np.where((cm >= 0).sum(-1) * 2 > FINE * FINE)):
        names, counts = np.unique(cm[y, x][cm[y, x] >= 0], return_counts=True)
        most = names[np.argmax(counts)]
        mine = cm[y, x] == most
        keep[y, x], light[y, x], middle[y, x] = most, cs[y, x][mine].mean(), cd[y, x][mine].mean()
    for y, x in zip(*np.where(keep >= 0)):
        name = NAMES[keep[y, x]]
        if name in GLOWS:
            out[y, x] = GLOWS[name]
            continue
        value = light[y, x]
        for dy, dx, dark in ((0, 1, 0.13), (1, 0, 0.13), (0, -1, 0.07), (-1, 0, 0.04)):
            yy, xx = y + dy, x + dx
            inside = 0 <= yy < tall and 0 <= xx < wide
            if not inside or keep[yy, xx] < 0:
                value -= dark
            elif middle[yy, xx] - middle[y, x] > 2.5:
                value -= 0.15
        ramp = RAMPS[name]
        out[y, x] = ramp[int(np.clip(round((1 - value) * len(ramp) * 0.98 - 0.4), 0, len(ramp) - 1))]
    return out


LETTERS = {
    "A": ("010", "101", "111", "101", "101"), "B": ("110", "101", "110", "101", "110"),
    "C": ("011", "100", "100", "100", "011"), "D": ("110", "101", "101", "101", "110"),
    "E": ("111", "100", "110", "100", "111"), "F": ("111", "100", "110", "100", "100"),
    "G": ("011", "100", "101", "101", "011"), "H": ("101", "101", "111", "101", "101"),
    "I": ("1", "1", "1", "1", "1"), "K": ("101", "101", "110", "101", "101"),
    "L": ("100", "100", "100", "100", "111"), "M": ("10001", "11011", "10101", "10001", "10001"),
    "N": ("1001", "1101", "1011", "1001", "1001"), "O": ("010", "101", "101", "101", "010"),
    "P": ("110", "101", "110", "100", "100"), "R": ("110", "101", "110", "101", "101"),
    "S": ("011", "100", "010", "001", "110"), "T": ("111", "010", "010", "010", "010"),
    "U": ("101", "101", "101", "101", "111"), "V": ("101", "101", "101", "101", "010"),
    "W": ("10001", "10001", "10101", "11011", "10001"), "X": ("101", "101", "010", "101", "101"),
    "Y": ("101", "101", "010", "010", "010"), "Z": ("111", "001", "010", "100", "111"),
    "0": ("111", "101", "101", "101", "111"), "1": ("01", "11", "01", "01", "01"),
    "2": ("110", "001", "010", "100", "111"), "3": ("110", "001", "010", "001", "110"),
    "4": ("101", "101", "111", "001", "001"), "5": ("111", "100", "110", "001", "110"),
    "6": ("011", "100", "110", "101", "010"), "8": ("111", "101", "111", "101", "111"),
    "9": ("111", "101", "111", "001", "110"),
    "$": ("011", "110", "010", "011", "110"), "+": ("000", "010", "111", "010", "000"),
    "-": ("000", "000", "111", "000", "000"), "?": ("110", "001", "010", "000", "010"),
    "!": ("1", "1", "1", "0", "1"), ".": ("0", "0", "0", "0", "1"), "%": ("101", "001", "010", "100", "101"),
    " ": ("00", "00", "00", "00", "00"), ":": ("0", "1", "0", "1", "0"), "/": ("001", "001", "010", "100", "100"),
}

def words(text, mark="#"):
    """The text as rows of pixels, one row of the drawing to a string."""
    rows = [""] * 5
    for letter in text:
        for i, line in enumerate(LETTERS[letter]):
            rows[i] += line.replace("1", mark).replace("0", ".") + "."
    return [row[:-1] for row in rows]


def picture(rows, colors, scale=1.0, middle=(0, 0), face="z", back=False):
    """Paints rows of characters on a piece's front; a character colors does not name lets it through."""
    wide = max(len(row) for row in rows)
    grid = np.array([[CODE[colors[c]] if c in colors else -1 for c in row.ljust(wide, " ")] for row in rows])
    axis = {"z": (0, 1, 2), "x": (2, 1, 0), "y": (0, 2, 1)}[face]

    def paint(p, n):
        a, b, out = p[:, axis[0]], p[:, axis[1]], n[:, axis[2]]
        if face == "y":
            b = -b
        col = np.floor((a - middle[0]) / scale + wide / 2).astype(int)
        row = np.floor(len(rows) / 2 - (b - middle[1]) / scale).astype(int)
        on = (col >= 0) & (col < wide) & (row >= 0) & (row < len(rows)) & ((np.abs(out) if back else out) > 0.25)
        found = np.full(len(p), -1)
        found[on] = grid[row[on], col[on]]
        return found

    return paint


def where(rule, mat):
    """Paints mat where rule(x, y, z) of the piece's own space holds."""
    return lambda p, n: np.where(rule(p[:, 0], p[:, 1], p[:, 2]), CODE[mat], -1)


def both(*paints):
    def paint(p, n):
        found = np.full(len(p), -1)
        for one in paints:
            made = one(p, n)
            found = np.where(made >= 0, made, found)
        return found

    return paint
