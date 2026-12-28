"""The characters of the game's other mode, each a model that walks, attacks and comes apart."""

import math

import numpy as np

from clay import CODE, Part, ball, both, box, cone, fallen, limb, moved, picture, ring, tube, turn, where, words

WALK, ATTACK, DEATH = 4, 4, 6


def swing(i):
    """How far through its step frame i is: the two feet are half a turn apart."""
    return math.sin(math.pi * (i / 2 + 0.25)), math.cos(math.pi * (i / 2 + 0.25))


def legs(i, mat, shoe, hip=5.0, high=20.0, step=7.0, lift=5.0, thick=(4.2, 3.2), foot=(3.6, 2.4, 5.4), still=False):
    made = []
    for side in (-1, 1):
        far, up = swing(i)
        far, up = (0.25 * side, 0) if still else (far * side, max(0, up * side))
        sole = np.array([side * (hip + 1), 2.4 + lift * up, step * far])
        ankle = sole + [0, 3, -1]
        knee = np.array([side * (hip + 1.2), (high + ankle[1]) / 2 + 1, step * far * 0.4 + 2 + 4 * up])
        made.append(Part(limb((side * hip, high, 0), knee, thick[0], thick[1], mat), limb(knee, ankle, *thick[::-1], mat),
                         ball(sole + [0, 0, 1.5], foot, shoe), name="leg"))
    return made


def arm(shoulder, elbow, hand, mat, skin, thick=(3.4, 2.8), palm=3.0, name="arm"):
    return Part(limb(shoulder, elbow, *thick, mat), limb(elbow, hand, thick[1], thick[1] - 0.4, mat),
                ball(hand, palm, skin), name=name)


def sway(parts, i, lean=3.0, bob=1.2):
    """The body rocks over the foot it stands on."""
    far, up = swing(i)
    return moved(parts, turn(z=-lean * up, y=lean * 1.6 * far), (0, 16, 0), (0, bob * abs(far), 0))


def sign(text, at, mat="cream", ink="ink", post=9, wide=None, turned=None):
    rows = words(text)
    half = (wide or len(rows[0]) / 2 + 2, 4.5, 0.8)
    return Part(box(at, half, mat, turned, picture(rows, {"#": ink})),
                tube(np.array(at) - [0, 4.5 + post / 2, 0.4], 0.9, post / 2, "wood"), name="sign")


# Mr. Reboot: an office suit with a screen for a head; it staples, and dies of its own update.

FACES = {
    "tired": ["             ", "  ###   ###  ", "  #o#   #o#  ", "             ", "             ", "    #####    ",
              "   #     #   ", "             "],
    "shout": ["  ##     ##  ", "    #   #    ", "  ##     ##  ", "  ##     ##  ", "             ", "   #######   ",
              "   #     #   ", "   #######   "],
    "blue": ["bbbbbbbbbbbbb", "b#bb#bbb#bb#b", "bb##bbbbb##bb", "bb##bbbbb##bb", "b#bb#bbb#bb#b", "bbbbbbbbbbbbb",
             "bbb#######bbb", "bbbbbbbbbbbbb"],
    "bar": ["bbbbbbbbbbbbb", "b#b#b#b#b#b#b", "bbbbbbbbbbbbb", "b###########b", "b####bbbbbb#b", "b####bbbbbb#b",
            "b###########b", "bbbbbbbbbbbbb"],
}


def reboot(mode, i):
    face = {"walk": "tired", "attack": "tired" if i == 0 else "shout"}.get(mode, "blue" if i < 4 else "bar")
    screen = picture(FACES[face], {"#": "glow", "o": "sky", "b": "blue"}, 1.15)
    front = both(where(lambda x, y, z: (z > 0) & (np.abs(x) < (y + 5) * 0.42), "white"),
                 where(lambda x, y, z: (z > 0) & (np.abs(x) < np.clip(3.2 - np.abs(y - 1) * 0.28, 0.9, 2)) & (y < 12), "red"),
                 where(lambda x, y, z: (z > 0) & (np.abs(x) < 1) & (np.abs(y + 7) < 0.9), "brass"))
    head = Part(box((0, 50, 0), (11, 9.5, 7.5), "beige", soft=2.5), ball((0, 50, -5), (8.5, 7.5, 7), "beige"),
                box((0, 50.5, 6.6), (8.6, 6.6, 1.6), "ink", paint=screen), tube((0, 40, 0), 2.6, 2.4, "steel"),
                ball((8, 42.6, 7.4), 0.9, "mint" if mode != "death" else "cherry"), melt=0.5, name="head")
    body = Part(ball((0, 30, 0), (12.5, 11.5, 7.5), "suit", paint=front), ball((0, 22, 0), (9, 6, 6.5), "suit"),
                melt=3, name="body")
    case = lambda hand: Part(box(np.array(hand) - [0, 7, 0], (2.6, 5, 7.5), "wood", soft=1),
                             box(np.array(hand) - [0, 5.8, 0], (2.9, 0.6, 7.7), "brass"),
                             ring(np.array(hand) - [0, 1.4, 0], 2, 0.7, "brass", turn(x=90, y=90)), name="case")
    left = (-16.5, 19, 2 + (3 * swing(i)[0] if mode == "walk" else 0))
    upper = [body, head, arm((-11.5, 36, 0), (-15.5, 28, -1), left, "suit", "steel"), case(left)]

    def stapler(hand, open_):
        hand = np.array(hand, float)
        return Part(box(hand + [0, 0, 4], (1.9, 1.5, 8), "red", soft=0.8),
                    box(hand + [0, 3.4 + open_, 3.4], (1.9, 1.7, 8.4), "red", turn(x=-10 - 8 * open_), soft=0.8),
                    box(hand + [0, 1.6, 4], (1.3, 0.7, 7), "steel"), name="stapler")

    if mode == "attack":
        high = (30, 38, 39.5, 37)[i]
        hand = (8.5 - i * 0.3, high, (9, 12, 9, 11)[i])
        upper += [arm((11.5, 36, 0), (15.5, 31, 4), hand, "suit", "steel"), stapler(hand, (1, 1.6, 0, 1)[i])]
        if i == 2:
            burst = np.array(hand) + [0, 2, 15]
            upper.append(Part(ball(burst, 4.6, "glare"), ball(burst + [0, 0, 2], 3.2, "glow"),
                              *[limb(burst, burst + [math.cos(a) * 9, math.sin(a) * 8, 0], 1.6, 0.3, "fire")
                                for a in np.arange(6) * 1.047 + 0.3], name="burst"))
        return legs(0, "suit", "coal", still=True) + moved(upper, turn(z=0, x=(0, -3, -7, -2)[i]), (0, 16, 0))
    hand = (16.5, 21, 3 - 4 * swing(i)[0])
    upper += [arm((11.5, 36, 0), (15.8, 28.5, 0), hand, "suit", "steel"), stapler(hand, 0)]
    if mode == "walk":
        return legs(i, "suit", "coal") + sway(upper, i)
    all_ = legs(0, "suit", "coal", still=True) + upper
    if i == 0:
        return moved(all_, turn(x=-10, z=5), (0, 0, 0))
    if i == 1:
        return moved(all_, turn(x=-20, z=14), (0, 0, 0), (0, -2, 0))
    done = fallen([p for p in all_ if p.name != "head"], (i - 1) * 1.1, seed=4, push=4, up=4, rest=3.2, spin=48)
    tilt = (0, 0, 24, 14, 9, 8)[i]
    drop = (0, 0, 13, 27, 34, 35)[i]
    return done + moved([p for p in all_ if p.name == "head"], turn(z=tilt), (0, 50, 0), (1, -drop, 12))


# Brother Diff: a silent monk who comes back with four thousand changed lines and throws them at you.

def sheet(at, turned, mark, size=(4.6, 6)):
    rows = ["       ", " ##### ", "       ", " ####  ", " ##### ", "       ", " ###   ", "       "]
    return Part(box(at, (*size, 0.35), "white", turned, picture(rows, {"#": mark}, 1.25, back=True)), name="sheet")


def diff(mode, i):
    sat = {"walk": abs(swing(i)[0]) * 1.4}.get(mode, 0)
    pulled = swing(i) if mode == "walk" else (0, 0)
    hem = Part(cone((pulled[0] * 1.2, 13, 0), 15.5, 9, 13, "cloth", turn(z=pulled[1] * 4)),
               *[limb((math.sin(a) * 9, 26, math.cos(a) * 9), (math.sin(a) * 15.5 + pulled[0], 1.5, math.cos(a) * 15.5),
                      1, 2.4, "cloth") for a in np.arange(9) * 0.698 + 0.35], melt=2.5, name="hem")
    chest = Part(cone((0, 32, 0), 10, 6.5, 8, "cloth"), ball((0, 35, 0), (11, 6, 7.5), "cloth"), melt=3, name="chest")
    rope = Part(ring((0, 25.5, 0), 9.8, 1.2, "cream"), limb((4, 25, 9.5), (5.4, 13, 12.5), 1, 1.1, "cream"),
                limb((2.6, 25, 9.8), (2.2, 15, 12.5), 1, 1.1, "cream"), name="rope")
    eyes = [" ##       ", "   ##     ", "     ##   ", "   ##     ", " ##   ####"]
    hood = Part(ball((0, 47, -1.5), (9.6, 10.5, 9.5), "cloth"), cone((0, 55, -4), 6, 0.6, 5, "cloth", turn(x=-32)),
                melt=3, name="hood")
    dark = Part(ball((0, 46.5, 2.6), (7.2, 8, 7.6), "ink", paint=picture(eyes, {"#": "glow"}, 0.95, (0, 0.5))), name="hood")
    edge = Part(ring((0, 46.8, 5), 7.6, 1.5, "cloth", turn(x=80)), name="hood")
    upper = [chest, rope, hood, dark, edge]

    def book(at, open_, tilt=0.0):
        """Shut it is a slab held to the chest; open, two halves that spit pages."""
        at, made = np.array(at, float), []
        for side in (-1, 1):
            r = turn(x=tilt) @ turn(y=side * (90 - open_))
            mid = at + turn(x=tilt) @ (turn(y=side * (90 - open_)) @ np.array([side * 6.0, 0, 0]))
            rows = ["       ", " ##### ", " ===== ", " ####  ", "       ", " ===   ", " ##### ", " ####  ", "       "]
            made += [box(mid, (6, 8.5, 1.3), "stone", r), box(mid + r @ np.array([0, 0, 1.2]), (5.4, 7.8, 1), "white", r,
                     picture(rows, {"#": "leaf", "=": "cherry"}, 1.35))]
        return Part(*made, name="book")

    def shut(at):
        cover = both(picture(["####", "#  #", "#  #", "####"], {"#": "mute"}, 2.2),
                     picture(["+", "+", "="], {"+": "leaf", "=": "cherry"}, 2.0))
        return Part(box(at, (7.5, 9, 2.6), "stone", paint=cover), box(np.array(at) + [0.7, 0, 0], (7.4, 8.2, 2), "white"),
                    name="book")

    if mode == "attack":
        open_, at = (30, 70, 82, 74)[i], (0, (31, 34, 35, 33)[i], (12, 14, 15, 13)[i])
        upper += [arm((-10, 37, 0), (-15, 31, 5), (-9.5, at[1] - 4, at[2]), "cloth", "steel"),
                  arm((10, 37, 0), (15, 31, 5), (9.5, at[1] - 4, at[2]), "cloth", "steel"), book(at, open_, -12)]
        if i >= 2:
            far = (0, 0, 7, 14)[i]
            dice = np.random.default_rng(3)
            for k in range(7):
                a = k * 0.9 + 0.2
                upper.append(sheet((math.cos(a) * (far + 5), at[1] + math.sin(a) * far * 0.9 + 1, 20 + far),
                                   turn(*(dice.uniform(-55, 55, 3) * (0.6, 0.8, 1.4))), "leaf" if k % 3 else "cherry",
                                   (3.6, 4.6)))
        if i == 2:
            upper.append(Part(ball((0, at[1], 17), (6, 5, 3), "glow"), name="burst"))
        return [hem] + upper
    upper += [arm((-10, 37, 0), (-15.5, 29, 3), (-7, 27.5, 9.5), "cloth", "steel"),
              arm((10, 37, 0), (15.5, 29, 3), (7, 33, 11.5), "cloth", "steel"), shut((0, 30, 11))]
    if mode == "walk":
        return moved([hem] + sway(upper, i, 3.5, 0), by=(0, sat, 0))
    heap = []
    dice = np.random.default_rng(8)
    for k in range((0, 3, 9, 16, 22, 24)[i]):
        a, r = dice.uniform(0, 6.28), dice.uniform(0, 1) ** 0.6
        fly = max(0, (0, 26, 20, 10, 3, 0)[i] * dice.uniform(0.3, 1.2))
        heap.append(sheet((math.cos(a) * r * 24, 1 + (1 - r) * 10 * min(1, i / 4) + fly, math.sin(a) * r * 10 + 6),
                          turn(-70 + dice.uniform(-26, 40), dice.uniform(-40, 40), dice.uniform(-70, 70)),
                          "leaf" if k % 3 else "cherry"))
    low = (1.0, 0.86, 0.6, 0.34, 0.18, 0.14)[i]
    made = []
    for part in [hem, *upper]:
        if part.name in ("arm", "book") and i >= 1:
            made += fallen([part], i, seed=6 + len(made), push=5, rest=2)
            continue
        for piece in part.pieces:
            piece.at = piece.at * [1 + (1 - low) * 0.25, low, 1]
            if piece.kind == "ball":
                piece.size = (piece.size[0], max(2.2, piece.size[1] * low), piece.size[2])
            elif piece.kind == "cone":
                piece.size = (piece.size[0] * (1.25 - low / 4), piece.size[1], max(1.4, piece.size[2] * low))
            elif piece.kind == "limb":
                piece.size = (piece.size[0], piece.size[1], max(1, piece.size[2] * low))
        if part.name == "hood" and part is dark and i >= 2:
            continue
        if part is edge and i >= 2:
            continue
        made.append(part)
    if i == 5:
        heap.append(sign("+4812", (0, 19, 20), "white", "leaf", post=10))
    return moved(made, turn(z=(6, 9, 6, 0, 0, 0)[i]), (0, 0, 0)) + heap


# Absolutely Wright: agrees with everything, says sorry at length, then throws the apology at you.

def wright(mode, i):
    eyes = ["  ##      ##  ", "  ##      ##  ", "              ", "  #        #  ", "   ########   "]
    sorry = ["  ##      ##  ", "              ", "  ##      ##  ", "              ", "     ####     ", "    #    #    "]
    hurt = ["  # #    # #  ", "   #      #   ", "  # #    # #  ", "              ", "     ####     ", "     ####     "]
    look = {"walk": eyes, "death": hurt}.get(mode, sorry if i < 2 else eyes)
    head = Part(ball((0, 47, 0), (10.5, 9.6, 9.2), "terra", paint=picture(look, {"#": "ink"}, 0.95, (0, -0.4))),
                ball((0, 45, 9), (1.7, 1.5, 1.7), "terra"), ball((-10.4, 47, 0), 2, "terra"), ball((10.4, 47, 0), 2, "terra"),
                ball((-5, 55.6, 0), (6, 2.6, 5), "wood"), ball((4.6, 55.4, 0), (6.6, 2.8, 5), "wood"), melt=1.2, name="head")
    glasses = Part(ring((-4.3, 48.4, 8.8), 3.6, 0.75, "brass", turn(x=90)), ring((4.3, 48.4, 8.8), 3.6, 0.75, "brass", turn(x=90)),
                   name="head")
    vest = both(where(lambda x, y, z: y < 20, "cream"), where(lambda x, y, z: y < -6.5, "wood"),
                where(lambda x, y, z: (z > 0) & (np.abs(x) < 6.6 + y * 0.1) & (y > -7.5), "navy"),
                where(lambda x, y, z: (z > 0) & (np.abs(x) < (y - 1) * 0.5) & (y > 1), "white"),
                where(lambda x, y, z: (z > 0) & (np.abs(x) < 0.55) & (y < 0) & (y > -9), "wood"),
                where(lambda x, y, z: (z > 0) & (np.abs(x - 2) < 0.8) & (np.abs((y + 1) % 4 - 2) < 0.8) & (y < 0) & (y > -8), "brass"))
    body = Part(ball((0, 28, 0), (13.5, 13.5, 11), "terra", paint=vest), ball((0, 38, 0), (7, 5, 6), "terra"), melt=4, name="body")
    tie = Part(cone((-4, 38.2, 8.6), 3.4, 1, 3, "navy", turn(z=-90)), cone((4, 38.2, 8.6), 3.4, 1, 3, "navy", turn(z=90)),
               ball((0, 38.2, 9.2), 1.7, "navy"), name="tie")
    quill = Part(limb((10, 49, 2), (15.5, 60, -3), 0.7, 0.6, "white"), ball((14, 57, -2), (2.6, 6, 0.9), "white", turn(z=-26)),
                 name="quill")
    torso = [body, tie, head, glasses, quill]

    if mode == "attack":
        bow = (34, 4, -8, 10)[i]
        hands = [((-15, 27, 4), (-7, 30, 12)), ((-17, 42, 2), (-9, 60, 4)), ((-17, 44, -2), (-9, 62, 0)), ((-16, 34, 8), (-8, 34, 19))][i]
        right = [((16, 24, -4), (17, 18, -8)), ((17, 42, 2), (9, 60, 4)), ((17, 44, -2), (9, 62, 0)), ((16, 34, 8), (8, 34, 19))][i]
        torso += [arm((-11.5, 35, 0), *hands, "cream", "terra"), arm((11.5, 35, 0), *right, "cream", "terra")]
        if i in (1, 2):
            big = (0, 5, 9.5)[i]
            bubble = picture(words("SORRY")[0:5], {"#": "ink"}, 1.0, (0, 0)) if i == 2 else None
            torso.append(Part(ball((0, 68, 3), (big * 1.45, big, big), "orange", paint=bubble),
                              *([cone((5, 58.5, 3), 0.2, 2.6, 3, "orange", turn(z=-28))] if i == 2 else []), melt=1, name="ball"))
        if i == 3:
            torso.append(Part(ball((0, 37, 27), (15, 10.5, 9), "orange", paint=picture(words("SORRY"), {"#": "ink"}, 1.15)),
                              ball((0, 40, 20), 5, "fire"), melt=2, name="ball"))
        return legs(0, "wood", "coal", hip=6, high=17, still=True) + moved(torso, turn(x=bow), (0, 17, 0))
    torso += [arm((-11.5, 35, 0), (-17, 27, 2), (-7.5, 29.5, 12), "cream", "terra"),
              arm((11.5, 35, 0), (17, 28, 0), (17.5, 20, 4 * swing(i)[0] + 2), "cream", "terra")]
    if mode == "walk":
        return legs(i, "wood", "coal", hip=6, high=17) + sway(torso, i, 5, 1.6)
    all_ = legs(0, "wood", "coal", hip=6, high=17, still=True) + torso
    if i == 0:
        return moved(all_, turn(x=-12, z=-6))
    if i == 1:
        shake = fallen(all_, 0.45, seed=11, push=3, up=5, spin=24)
        return shake
    dice = np.random.default_rng(5)
    coins = []
    for k in range((0, 0, 9, 15, 19, 21)[i]):
        a = dice.uniform(0, 6.28)
        r = dice.uniform(2, 13)
        fly = (0, 0, 32, 20, 6, 0)[i] * dice.uniform(0.2, 1.3)
        coins.append(token((math.cos(a) * r, 5.4 + k % 3 * 1.7 + fly, 9 + math.sin(a) * r * 0.45),
                           "brass" if k % 4 else "terra", turn(x=dice.uniform(-16, 40) + fly * 6, z=dice.uniform(-25, 25))))
    tray = Part(box((0, 2.2, 9), (19, 1, 9), "wood"), box((0, 3.6, 18), (19.5, 1.9, 0.9), "wood"),
                box((-19.2, 3.6, 9), (0.9, 1.9, 9), "wood"), box((19.2, 3.6, 9), (0.9, 1.9, 9), "wood"), name="tray")
    left = fallen([p for p in all_ if p.name not in (("leg", "arm") if i > 3 else ())], (0, 0, 1.2, 2.3, 3.4, 4)[i], seed=11,
                  push=5.5, up=6, rest=4)
    if i >= 4:
        left = [p for p in left if p.name in ("head", "tie", "quill")]
    made = left + coins + [tray]
    if i >= 4:
        made.append(sign("LIMIT", (0, (0, 0, 0, 0, 15, 23)[i], 2), "white", "cherry", post=10))
    return made


# Choo-Chew: a locomotive that runs on its own rails and bites whatever stands on them.

def choo(mode, i):
    puff = i if mode == "walk" else 0
    gape = (6, 20, 34, 10)[i] if mode == "attack" else 5 + 2 * (i % 2) if mode == "walk" else 14
    face = both(where(lambda x, y, z: (z > 0) & (np.hypot(x, y) > 12.6), "brass"))
    flat = turn(x=90)
    boiler = Part(tube((0, 30, 0), 15, 15, "purple", flat), ball((0, 30, 13), (14, 14, 5), "purple"), melt=1.5, name="boiler")
    bands = Part(*[ring((0, 30, z), 15, 1.1, "brass", flat) for z in (12, 2, -9)], name="bands")
    eyes = Part(ball((-6.2, 36, 16), (4.4, 4.6, 3), "glare", paint=picture(["#"], {"#": "ink"}, 2.4, (1, -0.6))),
                ball((6.2, 36, 16), (4.4, 4.6, 3), "glare", paint=picture(["#"], {"#": "ink"}, 2.4, (-1, -0.6))),
                box((-6.4, 40.6, 17), (5.6, 1.6, 3), "purple", turn(z=-24)), box((6.4, 40.6, 17), (5.6, 1.6, 3), "purple", turn(z=24)),
                name="eyes")
    stack = Part(cone((0, 49, 4), 3.2, 5.8, 6, "coal"), ring((0, 55, 4), 5.6, 1.2, "brass"), name="stack")
    cab = Part(box((0, 34, -19), (13, 15, 6), "purple"), box((0, 50, -19), (15, 1.8, 8), "brass"), name="cab")

    def teeth(y, down, z, wide=5):
        return [cone((x * 4.6, y, z - abs(x) * 1.1), *((0.2, 2.1) if down else (2.1, 0.2)), 3, "white")
                for x in np.arange(wide) - (wide - 1) / 2]

    maw = Part(ball((0, 25, 13), (12, 7.5, 7), "ink"), name="maw")
    upper = Part(box((0, 28.6, 17.4), (12.5, 1.7, 3), "brass", soft=1.4), *teeth(25.4, True, 19.6), name="lip")
    jaw = moved([Part(box((0, 17.5, 14), (13, 2.2, 8), "brass", soft=1.6), *teeth(22, False, 20),
                      *[limb((x * 4.4, 17.5, 20.5), (x * 6.4, 6.5, 26 - abs(x) * 2), 1.3, 1.1, "steel") for x in range(-2, 3)],
                      limb((-13, 6.4, 22), (13, 6.4, 22), 1.4, 1.4, "steel"), name="jaw")], turn(x=gape), (0, 20, 2))
    tongue = Part(ball((0, 20.4, 16), (6, 1.6, 7), "red", turn(x=gape * 0.8)), name="maw")
    rolled = i * 40 if mode == "walk" else 0
    wheels = []
    for side in (-1, 1):
        for z, r in ((9, 8.6), (-10, 8.6)):
            hub = np.array([side * 16.5, r + 0.6, z])
            spokes = [limb(hub, hub + [0, math.sin(a) * (r - 1), math.cos(a) * (r - 1)], 1, 1, "brass")
                      for a in np.arange(5) * 1.257 + math.radians(rolled)]
            wheels.append(Part(ring(hub, r - 1, 1.7, "red", turn(z=90)), *spokes,
                               tube(hub, 2.4, 2.2, "brass", turn(z=90)), name="wheel"))
    rock = swing(i) if mode == "walk" else (0, 0)
    loco = [boiler, bands, eyes, stack, cab, maw, upper, *jaw, tongue]
    smoke = []
    if mode != "death" or i < 2:
        for k in range(3):
            t = (k * 1.0 + puff * 0.25)
            smoke.append(Part(*[ball((math.sin(k * 9 + j) * 2.6 * t, 59 + t * 5.5 + j, 2 - t * 6 + j * 2), 2 + t * 1.5, "stone")
                                for j in range(3)], melt=2, name="smoke"))
    if mode == "attack":
        return wheels + moved(loco, turn(x=(6, -10, -16, 6)[i]), (0, 14, -10), (0, (0, 2, 4, 0)[i], (-3, 0, 8, 2)[i])) + smoke
    if mode == "walk":
        return wheels + moved(loco, turn(z=rock[1] * 3.5), (0, 12, 0), (0, abs(rock[0]) * 2, 0)) + smoke
    if i == 0:
        return moved(wheels + loco, turn(z=16), (12, 0, 0)) + smoke
    if i == 1:
        return moved(wheels + loco, turn(z=34), (14, 0, 0), (0, 2, 0)) + smoke
    lies = moved(loco, turn(z=(0, 0, 58, 84, 90, 90)[i]), (14, 6, 0), ((0, 0, 0, 1, 4, 4)[i], (0, 0, 12, 20, 22, 21)[i], 0))
    lies = [p for p in lies if p.name != "eyes"] + [
        Part(*[gone_out(p) for p in part.pieces]) for part in lies if part.name == "eyes"]
    wheels = fallen(wheels, i - 1, seed=21, push=8, up=9, rest=2.4, spin=60)
    made = lies + wheels
    if i >= 4:
        rows = ["##     ##", " ##   ## ", "  ## ##  ", "   ###   ", "  ## ##  ", " ##   ## ", "##     ##"]
        high = (0, 0, 0, 0, 46, 58)[i]
        made.append(Part(box((-19, high, -6), (12, 2.2, 0.8), "white", turn(z=38), where(lambda x, y, z: np.abs(x) > 9, "red")),
                         box((-19, high, -5), (12, 2.2, 0.8), "white", turn(z=-38), where(lambda x, y, z: np.abs(x) > 9, "red")),
                         tube((-19, high / 2 - 2, -7), 1.3, high / 2 - 2, "wood"), name="sign"))
    return made


def gone_out(piece):
    """An eye that has gone out: a cross where it looked."""
    if piece.mat != "glare":
        return piece
    piece.paint = picture(["# #", " # ", "# #"], {"#": "ink"}, 1.6)
    piece.mat = "cream"
    return piece


# Buzz Region: a fat fly with a luggage tag; it is always in the region you did not pick, until it hits you.

def buzz(mode, i, code="FRA"):
    flap = (52, 8, -30, 8)[i % 4]
    hover = (0, 1.6, 0, -1.6)[i % 4]
    glowing = mode == "attack"
    lens = where(lambda x, y, z: (np.floor(x * 0.8) + np.floor(y * 0.8)) % 2 == 0, "cherry")
    body = Part(ball((0, 20, -4), (9.5, 9, 12), "navy", paint=where(lambda x, y, z: np.abs((z + 40) % 6 - 3) < 0.9, "brass")),
                name="body")
    head = Part(ball((0, 23, 8), (8.5, 7.5, 6), "navy"), ball((-5.4, 26, 11), (5, 5.6, 4.4), "red", paint=lens),
                ball((5.4, 26, 11), (5, 5.6, 4.4), "red", paint=lens), limb((0, 20, 13), (0, 14.5, 17), 1.4, 2.2, "coal"),
                limb((-2, 30, 9), (-5, 36, 12), 0.7, 0.5, "coal"), limb((2, 30, 9), (5, 36, 12), 0.7, 0.5, "coal"), name="head")
    glint = Part(ball((-6.8, 28, 14.8), 1.1, "glow"), ball((4, 28, 14.8), 1.1, "glow"), name="head")
    wings = []
    for side in (-1, 1):
        r = turn(z=side * flap) @ turn(y=side * 16)
        wings.append(Part(ball(np.array([side * 5, 27, -2]) + r @ np.array([side * 10.5, 0, -3]), (11, 0.9, 6), "ice", r),
                          name="wing"))
    feet = Part(*[limb((x * 3.4, 14, z), (x * 6.4, 8.4, z + 2), 0.9, 0.6, "coal") for x in (-1, 1) for z in (-6, 0, 6)], name="feet")
    rows = words(code)
    tag = Part(box((0, 6, 9), (9.4, 5.2, 0.8), "cream", turn(z=(8, -4, -10, 4)[i % 4]), picture(rows, {"#": "ink"}, 1.4)),
               limb((0, 14, 9), (0, 10, 9), 0.5, 0.5, "red"), name="tag")
    long = (9, 13, 10, 14)[i % 4] * (1.9 if glowing else 1)
    jet = Part(ball((0, 21, -15 - long / 2), (5, 4.6, long), "fire"), ball((0, 21, -16), (3.4, 3, 6), "glare"),
               *[ball((x, 25 + long * 0.7 + abs(x) * -0.6, -16), (2.2, 4 + long * 0.25, 2), "ember") for x in (-4, 0, 4)],
               melt=2, name="jet")
    all_ = [body, head, glint, *wings, feet, tag, jet]
    if glowing:
        halo = [Part(limb((math.cos(a) * 15, 21 + math.sin(a) * 14, -6), (math.cos(a) * (20 + i % 2 * 4), 21 + math.sin(a) * (19 + i % 2 * 4), -10),
                          1.6, 0.4, "fire" if k % 2 else "glare")) for k, a in enumerate(np.arange(10) * 0.628 + i * 0.3)]
        return moved(all_ + halo, turn(x=(4, 10, 16, 10)[i]), (0, 20, 0), (0, hover, 0))
    if mode == "walk":
        return moved(all_, by=(0, hover, 0))
    if i == 0:
        return moved(all_, turn(z=14, x=-12), (0, 20, 0))
    if i == 1:
        star = [Part(limb((0, 21, 6), (math.cos(a) * 21, 21 + math.sin(a) * 19, 6), 4.5, 0.4, "glare" if k % 2 else "fire"))
                for k, a in enumerate(np.arange(12) * 0.5236)]
        return star + [Part(ball((0, 21, 14), 8, "glow"))] + fallen(all_[2:7], 0.8, seed=2, push=8, up=8)
    made = fallen([p for p in all_ if p.name not in ("jet", "body", "head")], i - 0.6, seed=2, push=7, up=8, rest=1.6)
    for k, name in enumerate(("PRG", "SIN", "GRU", "CDG", "SYD")):
        made += fallen([Part(box((k * 9 - 18, 21, 8 + k), (9, 5, 0.7), "cream" if k % 2 else "white", None,
                                 picture(words(name), {"#": "ink"}, 1.4, back=True)), name="tag")],
                       i - 0.4, seed=30 + k, push=9, up=9, rest=1.4 + k * 0.9, spin=26)
    return made


# Edge Lord: a polished black head in dark glasses that floats, sneers and spits invoices. It dies of a cold start.

def edge(mode, i):
    hover = (0, 1.5, 0, -1.5)[i % 4]
    open_ = {"attack": (2, 6, 9, 5)[i]}[mode] if mode == "attack" else 0
    skull = Part(ball((0, 36, 0), (22, 21, 20), "coal"), ball((0, 24, 4), (16, 10, 15), "coal"), melt=5, name="skull")
    lens = where(lambda x, y, z: (z > 0) & (np.abs(x * 0.9 + y - 1.5) < 1.1), "glow")
    shades = Part(box((-9.4, 41, 17.6), (8.6, 4.8, 1.8), "ink", turn(y=-20, z=-6), lens, soft=1.5),
                  box((9.4, 41, 17.6), (8.6, 4.8, 1.8), "ink", turn(y=20, z=6), lens, soft=1.5),
                  limb((-3, 43, 20.5), (3, 43, 20.5), 1.1, 1.1, "steel"), limb((-17, 43, 14), (-22, 43, -2), 1, 1, "steel"),
                  limb((17, 43, 14), (22, 43, -2), 1, 1, "steel"), name="shades")
    crest = Part(*[cone((x, 56 - abs(x) * 0.5, -2 - abs(x) * 0.2), 4.4, 0.2, 7, "white", turn(z=-x * 3 - 14, x=-22)) for x in (-10, -5, 0, 5, 10)],
                 melt=1.5, name="crest")
    if open_:
        mouth = Part(ball((0, 25, 15.4), (9.5, 1.5 + open_ * 0.8, 5), "ink"),
                     *[cone((x * 4, 25 + open_ * 0.8, 19.4 - abs(x) * 0.8), 0.2, 1.7, 2, "white") for x in (-1.5, -0.5, 0.5, 1.5)], name="mouth")
    else:
        mouth = Part(limb((-7, 25, 17.8), (3, 24.4, 19.4), 1.2, 1.5, "white"), limb((3, 24.4, 19.4), (11, 29, 15.6), 1.5, 1.2, "white"), name="mouth")
    collar = Part(ring((0, 16, 0), 13, 2.6, "white"), box((-5.5, 13.5, 13), (5, 3.4, 1), "white", turn(z=-28, y=-18)),
                  box((5.5, 13.5, 13), (5, 3.4, 1), "white", turn(z=28, y=18)), ring((0, 11, 0), 10.6, 3.2, "cloth"),
                  *[limb((x, 10, z), (x * 1.25, 2 + abs(x) * 0.3 - (k + i) % 2 * 2, z - 3), 3, 0.5, "cloth")
                    for k, (x, z) in enumerate(((-9, 4), (-4, 9), (3, 10), (9, 4), (-6, -6), (6, -6)))], melt=1.5, name="collar")
    all_ = [skull, shades, crest, mouth, collar]

    if mode == "attack":
        spat = [] if i < 2 else [invoice((0, 24, 26), 6, 10)] if i == 2 else [
            invoice((-4, 22, 34), 9, -12), invoice((9, 33, 30), 5, 25), invoice((-13, 31, 28), 4.4, -30)]
        return moved(all_, turn(x=(-10, -16, 12, 5)[i]), (0, 32, 0), (0, hover, 0)) + spat
    if mode == "walk":
        return moved(all_, turn(z=(0, 3, 0, -3)[i]), (0, 32, 0), (0, hover, 0))
    # Frost creeps over it, it stands as a block of ice, then it lies about in pieces.
    if i < 3:
        level = (12, 32, 90)[i]
        for part in all_:
            for piece in part.pieces:
                if part.name in ("skull", "collar", "crest"):
                    old, up = piece.paint, piece.at[1]
                    piece.paint = both(*([old] if old else []), where(lambda x, y, z, up=up: y + up + np.sin(x * 0.7 + z) * 4 < level, "ice"))
        cold = [Part(*[cone((x * 5.5, 9 - abs(x) % 2 * 2, 9 - abs(x)), 0.2, 1.8, 2 + i * 1.6, "ice") for x in range(-2, 3)])]
        block = [] if i < 2 else [Part(box((0, 3, 0), (25, 3, 16), "ice", soft=2))]
        return moved(all_ + cold, by=(0, (0, -3, -5)[i], 0)) + block
    dice = np.random.default_rng(12)
    shards = []
    for k in range(30):
        a, b = dice.uniform(0, 6.28), dice.uniform(-0.9, 1)
        r = dice.uniform(6, 18)
        size = dice.uniform(2, 6.4)
        shards.append(Part(box((math.cos(a) * r, 32 + b * 17, math.sin(a) * r), (size, size * dice.uniform(0.5, 1), size * 0.6), "ice" if k % 4 else "coal",
                               turn(*dice.uniform(0, 90, 3)), soft=0.3), name="shard"))
    lying = fallen(shards, (0, 0, 0, 0.7, 1.8, 3.4)[i], seed=9, push=7, up=9, rest=2.2)
    pool = [Part(ball((0, 0.6, 6), ((0, 0, 0, 14, 24, 30)[i], 0.9, (0, 0, 0, 5, 9, 11)[i]), "ice"))]
    cool = fallen([shades], (0, 0, 0, 0.8, 2, 4)[i], seed=14, push=2, up=11, rest=6, spin=30)
    return pool + lying + cool


# Sir Sunset: the undertaker of everything he made himself; his advert follows you round every corner.

def sunset(mode, i):
    patch = lambda phase: both(*[where(lambda x, y, z, k=k: ((np.floor((np.arctan2(x, z) * 9 + 40) / 5.2) + 2 * np.floor((y + 40) / 6.5) + phase) % 4) == k, m)
                                 for k, m in enumerate(("suit", "red", "brass", "green"))])
    front = both(patch(0), where(lambda x, y, z: (z > 0) & (np.abs(x) < 3.4), "cloth"),
                 where(lambda x, y, z: (z > 0) & (np.abs(x) < 2.6) & ((y + 40) % 4 < 1.7), "white"))
    chest = Part(cone((0, 40, 0), 8.4, 11, 10, "cloth", paint=front), ball((0, 49, 0), (12, 4, 7), "cloth", paint=patch(1)), melt=2, name="chest")
    pulled = swing(i)[0] if mode == "walk" else 0
    tails = Part(box((-6.5, 23, -5), (5, 10, 1.4), "cloth", turn(z=-8, x=8 + pulled * 14), patch(2), soft=1.2),
                 box((6.5, 23, -5), (5, 10, 1.4), "cloth", turn(z=8, x=8 - pulled * 14), patch(3), soft=1.2), name="tails")
    skull = Part(ball((0, 61, 0), (7.6, 7.6, 7.8), "beige"), box((0, 54.4, 2.6), (4.6, 3, 4), "beige", soft=1.6), melt=2.5, name="skull")
    holes = Part(ball((-3.1, 61, 6.3), (2.3, 2.6, 2), "ink"), ball((3.1, 61, 6.3), (2.3, 2.6, 2), "ink"),
                 cone((0, 57.6, 7.4), 1.2, 0.3, 1.2, "ink"), box((0, 53.9, 6.4), (3.6, 1.3, 0.6), "ink", paint=where(lambda x, y, z: (x + 20) % 1.9 < 1.2, "white")),
                 ball((-3.1, 61, 8.2), 0.8, "cherry"), ball((3.1, 61, 8.2), 0.8, "cherry"), name="skull")
    hat = Part(tube((0, 67, 0), 11, 0.9, "cloth"), cone((0, 74, 0), 7, 7.8, 6.6, "cloth"), tube((0, 69.4, 0), 7.4, 1.5, "orange"), name="hat")

    def spade(hand, lean):
        hand = np.array(hand, float)
        r = turn(z=lean[0], x=lean[1])
        at = lambda y: hand + r @ np.array([0, y, 0])
        return Part(limb(at(-21), at(17), 1.1, 1.1, "wood"), box(at(-26), (5.6, 6.6, 0.9), "steel", r, soft=0.8),
                    limb(at(17) - r @ np.array([3, 0, 0]), at(17) + r @ np.array([3, 0, 0]), 1.3, 1.3, "wood"), name="spade")

    bone = lambda s, e, h: Part(limb(s, e, 3.2, 2.6, "cloth", patch(1)), limb(e, h, 2.4, 1.8, "cloth", patch(2)), ball(h, 2.6, "beige"), name="arm")
    stand = lambda n, still=False: legs(n, "cloth", "coal", hip=4, high=30, step=9, lift=6, thick=(3, 2.2), foot=(3, 2.2, 6), still=still)
    top = [chest, tails, skull, holes, hat]

    if mode == "attack":
        swung = ((-20, 30, 8), (-20, 44, 4), (-19, 46, 6), (-19, 38, 8))[i]
        right = ((18, 40, 3), (16, 60, 6), (15, 58, 14), (17, 50, 16))[i]
        top += [bone((-11, 49, 0), (-17, 40, 0), swung), spade(swung, (8, -10)), bone((11, 49, 0), (17, 45, 0), right)]
        if i == 1:
            top.append(advert((17, 73, 6), 6, 8))
        if i == 2:
            top.append(advert((15, 70, 18), 10, -4))
        if i == 3:
            top += [advert((7, 46, 34), 13, -6), Part(ball((17, 60, 20), 3, "stone"), ball((21, 65, 14), 4, "stone"), melt=2)]
        return stand(0, True) + moved(top, turn(x=(-3, -8, 6, 9)[i]), (0, 28, 0))
    top += [bone((-11, 49, 0), (-17, 40, 1), (-19, 31, 7)), spade((-19, 31, 7), (4, -6 - 10 * pulled)),
            bone((11, 49, 0), (17, 40, 0), (17.5, 30, 3 - 6 * pulled))]
    if mode == "walk":
        return stand(i) + sway(top, i, 3, 1.4)
    all_ = stand(0, True) + top
    if i == 0:
        return moved(all_, turn(x=-9, z=5))
    # He goes down into the hole he dug, and his own stone comes up behind him.
    sunk = (0, 14, 34, 58, 0, 0)[i]
    dice = np.random.default_rng(6)
    dirt = Part(*[ball((math.cos(a) * 17 * dice.uniform(0.7, 1.15), 1.5, 5 + math.sin(a) * 9), dice.uniform(3, 5) * min(1, 0.5 + i / 4), "wood") for a in np.arange(13) * 0.483],
                melt=2, name="dirt")
    made = [dirt]
    if i < 4:
        for part in moved(all_, turn(z=(0, -4, 4, 0)[i]), (0, 0, 0), (0, -sunk, 0)):
            part.pieces = [p for p in part.pieces if p.at[1] > (2 if part.name in ("leg", "tails", "spade", "arm") else -4)]
            made.append(part)
    if i >= 3:
        up = (0, 0, 3, 13, 21, 21)[i]
        rows = words("BETA") + ["", ""] + words("RIP")
        wide = max(len(r) for r in rows)
        stone = picture([r.center(wide, " ") for r in rows], {"#": "ink"}, 1.25, (0, 4))
        made.append(Part(box((0, up - 4, -9), (13, 15, 3), "stone", paint=stone, soft=1), tube((0, up + 8, -9), 13, 2.5, "stone", turn(x=90)), name="stone"))
    if i >= 4:
        made += moved([hat], turn(z=(0, 0, 0, 0, 26, 17)[i]), (0, 67, 0), (22, -(63 - (0, 0, 0, 0, 12, 4)[i]), 10))
    if i == 5:
        made.append(Part(limb((-14, 3, 14), (-14, 9, 15), 0.6, 0.6, "green"), *[ball((-14 + math.cos(a) * 2.4, 11 + math.sin(a) * 2.4, 15.4), 1.5, m) for a, m in
                         zip(np.arange(4) * 1.57, ("red", "brass", "suit", "green"))], ball((-14, 11, 16.4), 1.3, "white"), name="flower"))
    return made


# Triple Tea: a pink pot with three spouts and a headset; streams hot takes without a pause.

def tea(mode, i):
    blush = both(picture(["#      #", "#      #", "        ", "  ####  ", "  #  #  ", "  ####  "] if mode == "attack" else
                         ["##    ##", "##    ##", "        ", " #    # ", "  ####  "], {"#": "ink"}, 1.5, (0, 0)),
                 where(lambda x, y, z: (z > 0) & (np.hypot(np.abs(x) - 10, y + 1.5) < 2.2), "berry"))
    pot = Part(ball((0, 28, 0), (17, 15.5, 15), "pink", paint=blush), tube((0, 13.6, 0), 9, 1.6, "pink"), melt=2, name="pot")
    lid = Part(ball((0, 42, 0), (10.5, 3.8, 10), "pink"), ring((0, 41.4, 0), 10, 1.2, "white"), ball((0, 47, 0), 2.7, "white"), name="lid")
    handle = Part(ring((0, 29, -17), 8, 2, "pink", turn(z=90)), name="handle")
    boom = Part(*[limb((math.cos(a) * 18.6, 30 + math.sin(a) * 19, 0), (math.cos(a + 0.35) * 18.6, 30 + math.sin(a + 0.35) * 19, 0), 1.4, 1.4, "coal")
                  for a in np.arange(9) * 0.35], tube((-18.4, 29, 1), 5, 2.2, "coal", turn(z=90)), tube((18.4, 29, 1), 5, 2.2, "coal", turn(z=90)),
                limb((-18, 26, 4), (-9, 19.4, 16.6), 0.8, 0.8, "coal"), ball((-8, 19, 17), 2.2, "coal"), name="headset")
    spin = {"walk": 0, "attack": (0, 40, 80, 120)[i % 4]}.get(mode, 0)
    spouts, mouths = [], []
    for k, base in enumerate((90, 210, 330)):
        a = math.radians(base + spin)
        if mode == "attack":
            root, end = np.array([math.cos(a) * 9, 28 + math.sin(a) * 9, 9]), np.array([math.cos(a) * 14.5, 28 + math.sin(a) * 14, 25])
        else:
            x = (-1, 0, 1)[k]
            root = np.array([x * 13, 27 + (12 if x == 0 else 0), 0 if x else -6])
            end = root + [x * 11, 13 + (4 if x == 0 else 0), 4 if x else -4]
        mouths.append(end)
        spouts.append(Part(limb(root, (root + end) / 2 + [0, -1.4, 0], 4.4, 3.2, "pink"), limb((root + end) / 2 + [0, -1.4, 0], end, 3.2, 2.7, "pink"),
                           ball(end, 2.9, "white"), melt=1, name="spout"))
    feet = legs(i, "steel", "white", hip=6, high=14, step=6, lift=4, thick=(2, 1.7), foot=(4, 2.4, 5.4), still=mode != "walk")
    steam = lambda n: [Part(*[ball((math.sin(j * 5 + n) * 1.8 + x * (24 + j), 45 + j * 3.6 + (n % 2), 0), 1.4 + j * 0.45, "white") for j in range(3)], melt=1.4, name="steam")
                       for x in (-1, 1)]
    body = [pot, lid, handle, boom, *spouts]
    if mode == "attack":
        for k, end in enumerate(mouths):
            if (k + i) % 3 == 0 or i == 2:
                body.append(Part(ball(end + [0, 0, 3], 4.6, "fire"), ball(end + [0, 0, 6], 3, "glare"),
                                 *[limb(end + [0, 0, 3], end + [math.cos(b) * 9, math.sin(b) * 8, 4], 1.7, 0.3, "fire") for b in np.arange(5) * 1.257 + i], name="burst"))
        return feet + moved(body, turn(x=(0, 3, -3, 2)[i], z=(0, 3, -3, 2)[i]), (0, 14, 0), (0, (0, 1, 0, 1)[i], 0))
    if mode == "walk":
        return feet + sway(body, i, 6, 1.4) + steam(i)
    if i == 0:
        return feet + moved(body, turn(z=9, x=-8), (0, 14, 0)) + moved([lid], turn(z=20), None, (3, 9, 0))
    dice = np.random.default_rng(17)
    shards = []
    for k in range(17):
        a, b = dice.uniform(0, 6.28), dice.uniform(-1, 1)
        d = np.array([math.cos(a) * math.cos(b), math.sin(b), math.sin(a) * math.cos(b)])
        size = dice.uniform(3.4, 6.2)
        shards.append(Part(ball(np.array([0, 28, 0]) + d * [14, 12, 12], (size, size * 0.8, 1.5), "pink", turn(y=math.degrees(math.pi / 2 - a), x=dice.uniform(-40, 40)),
                                where(lambda x, y, z: z < -0.3, "white")), name="shard"))
    t = (0, 0.35, 1.0, 1.9, 2.9, 4.2)[i]
    made = fallen(shards + [lid, handle, *spouts, *feet], t, seed=23, push=5, up=8, rest=2.2)
    made += fallen([boom], t, seed=2, push=1, up=5, rest=7, spin=12)
    r = (0, 5, 13, 21, 27, 30)[i]
    made.append(Part(ball((0, 0.5, 6), (r, 1.1, r * 0.4), "tea"), name="puddle"))
    if i == 1:
        made.append(Part(*[ball((math.cos(a) * 9, 27 + math.sin(a) * 9, 4), 4, "tea") for a in np.arange(7) * 0.9], melt=4))
    if i >= 2:
        bag = np.array([3, (0, 0, 20, 8, 7, 7)[i], 14.0])
        made.append(Part(box(bag, (4.6, 5.6, 1.6), "beige", turn(z=14, x=-14), where(lambda x, y, z: y < -1, "wood"), soft=1.2),
                         limb(bag + [0, 5, 0], bag + [12, 8 - min(4, i), 3], 0.45, 0.45, "white"),
                         box(bag + [14, 7 - min(4, i), 3], (2.6, 2.6, 0.5), "berry", turn(z=20)), name="bag"))
    return made


# Upsy Downsy: works against gravity and lets helpers loose; dying, it is what gravity remembers first.

def little_helper(eyes="# #", wave=0.0, flame=5.0):
    """The one she lets go, in its own size, standing on its flame."""
    return [box((0, 22, 0), (10, 8.5, 7), "orange", None, picture([eyes, "   ", "###"], {"#": "glow"}, 3, (0, -0.5)), soft=3),
            ball((0, 10, 0), (6.5, 6, 5), "white"), limb((0, 30, 0), (0, 37, 0), 1, 1, "steel"), ball((0, 38, 0), 2.6, "cherry"),
            limb((-6, 11, 2), (-13, 17 + wave, 7), 2, 2, "steel"), limb((6, 11, 2), (13, 17 - wave, 7), 2, 2, "steel"),
            ball((0, 1, 0), (3.4, flame, 3.4), "fire")]


def helper(mode, i):
    high = (0, 16, 0)
    if mode != "death":
        rush = mode == "attack"
        body = moved([Part(*little_helper(wave=(5, -5)[i % 2] * (0 if rush else 1), flame=(5, 7)[i % 2] + 3 * rush), name="body")],
                     turn(x=24 if rush else 0, z=(3, -3)[i % 2]), (0, 16, 0), high)
        return body
    if i == 0:
        return moved([Part(*little_helper("###", 6))], turn(z=14), (0, 16, 0), high)
    head, chest, stick, knob, left, right, flame = little_helper("# #")
    pieces = [Part(head, name="head"), Part(chest, name="chest"), Part(stick, knob, name="stick"), Part(left, name="left"), Part(right, name="right")]
    if i < 3:
        pieces.append(Part(flame, ball((0, 18, 8), (6 + 4 * i, 5 + 4 * i, 3), "glare"), name="flame"))
    return fallen(moved(pieces, by=high), (0, 0.5, 1.2, 2.2, 3.4, 4)[i], seed=5, push=4, up=4, rest=3)


def upsy(mode, i, helper=True):
    hover = (0, 2, 0, -2)[i % 4]
    kick = (12, 0, -12, 0)[i % 4]
    stripe = where(lambda x, y, z: np.abs(y - 2) < 1.3, "orange")
    body = Part(ball((0, 34, 0), (13, 14, 11), "white", paint=both(stripe, picture(["####", "#sm#", "#yr#", "####"], {"#": "mute", "s": "blue", "m": "leaf", "y": "sun", "r": "cherry"}, 2, (0, -6)))),
                name="body")
    grin = [" #     # ", " #     # ", "         ", "  #####  ", " #     # "]
    dizzy = ["# #   # #", " #     # ", "# #   # #", "         ", "  ## ##  ", " #  #  # "]
    face = picture(dizzy if mode == "death" else grin, {"#": "glare" if mode != "death" else "glow"}, 1.55, (0, 0.5))
    helmet = Part(ball((0, 15.5, 0), (12, 11.5, 11.5), "white"), name="helmet")
    visor = Part(ball((0, 14.8, 3.4), (9.6, 8.4, 9.4), "navy", paint=face), name="helmet")
    collar = Part(ring((0, 25, 0), 8, 1.8, "steel"), name="helmet")
    up_legs = Part(*[p for side in (-1, 1) for p in (
        limb((side * 6, 45, 0), (side * 9, 53, 3 + side * kick * 0.3), 5, 4, "white"), limb((side * 9, 53, 3 + side * kick * 0.3), (side * 8, 62, side * kick * 0.5 - 1), 4, 3.8, "white"),
        ball((side * 8, 65, side * kick * 0.5 + 1.4), (4.4, 2.8, 6.4), "orange"))], name="legs")
    pack = Part(box((0, 36, -12), (9, 11, 4.4), "steel", soft=1.6), name="pack")
    reach = {"attack": (6, 13, 16, 10)[i % 4]}.get(mode, 2)
    arms = [arm((side * 11, 28, 0), (side * 19, 24 + kick * side * 0.15, 3), (side * (21 - reach * 0.7), 14 + reach * 0.9, 5 + reach), "white", "orange", (4, 3.4), 3.5)
            for side in (-1, 1)]
    all_ = [body, helmet, visor, collar, up_legs, pack, *arms]

    def orbit(angle, wide, high, made):
        a = math.radians(angle)
        return made(np.array([math.cos(a) * wide, high + math.sin(a) * 5, math.sin(a) * 16]))

    mug = lambda at: Part(tube(at, 3, 3.4, "red", turn(z=150)), ring(at + [3.4, 0, 0], 1.7, 0.7, "red", turn(x=90)), name="mug")
    lap = lambda at: Part(box(at, (5.6, 0.7, 4), "steel", turn(z=160, x=20)), box(at + [0, -3.6, -4], (5.6, 4, 0.7), "steel", turn(z=172), picture([" ## ", "### ", " ###"], {"#": "mint"}, 1.6)), name="lap")
    ball_ = lambda at: Part(ball(at, 3.4, "green", paint=where(lambda x, y, z: np.abs(y) < 0.9, "white")), name="ball")
    spin = i * 30 if mode != "death" else 0
    things = [orbit(20 + spin, 27, 40, mug), orbit(150 + spin, 28, 30, lap), orbit(265 + spin, 26, 46, ball_)]
    if mode == "walk":
        return moved(all_, turn(z=(-5, 0, 5, 0)[i]), (0, 32, 0), (0, hover + 2, 0)) + things
    if mode == "attack":
        if i >= 1 and helper:
            size = (0, 0.35, 0.62, 0.85)[i]
            agent = [Part(*little_helper())]
            for part in agent:
                for p in part.pieces:
                    p.at, p.size = p.at * size, tuple(np.array(p.size) * size)
                    if p.paint:
                        p.paint = picture(["# #", "   ", "###"], {"#": "glow"}, 3 * size, (0, 0))
            things += moved(agent, by=(0, (0, 28, 28, 26)[i], (0, 17, 24, 34)[i]))
        return moved(all_, turn(x=(4, -6, -14, -6)[i]), (0, 32, 0), (0, 2, 0)) + things
    if i == 0:
        return moved(all_, turn(z=10), (0, 32, 0), (0, 4, 0)) + things
    t = (0, 0, 0.7, 1.7, 3, 4)[i]
    things = fallen(things, i * 0.8, seed=3, push=3, up=3, rest=3)
    if i == 1:
        return moved(all_, turn(z=40), (0, 32, 0), (0, 8, 0)) + things
    if i == 2:
        return moved(all_, turn(z=100), (0, 32, 0), (0, -2, 0)) + things
    lying = moved(all_, turn(z=(0, 0, 0, 122, 90, 90)[i]), (0, 32, 0), (6, (0, 0, 0, -16, -20.5, -21)[i], 0))
    stars = [Part(ball((-27 + math.cos(a + i) * 13, (0, 0, 0, 34, 28, 27)[i] + math.sin(a + i) * 2.5, math.sin(a + i) * 8), 1.8, "brass"), name="star") for a in (0, 2.1, 4.2)]
    return lying + things + (stars if i >= 4 else [])


# Baron von Billing: a wig like a cloud, a coat of two hundred drawers and an invoice from each.

def baron(mode, i):
    drawer = both(where(lambda x, y, z: ((x + 60) % 5.6 < 0.9) | ((y + 60) % 4.6 < 0.9), "ink"),
                  where(lambda x, y, z: (np.abs((x + 60) % 5.6 - 3.2) < 0.75) & (np.abs((y + 60) % 4.6 - 2.7) < 0.6) & (z > 0), "brass"))
    coat = both(drawer, where(lambda x, y, z: (z > 0) & (np.abs(x) < 1.1), "brass"))
    chest = Part(box((0, 46, 0), (17.5, 13, 9.5), "wood", paint=coat, soft=4), name="chest")
    belly = Part(box((0, 31, 0), (14, 5, 8.5), "wood", paint=coat, soft=3), tube((0, 27, 0), 14, 1.6, "brass"), name="belly")
    guards = Part(ball((-19, 55, 0), (7.4, 5.4, 7), "orange"), ball((19, 55, 0), (7.4, 5.4, 7), "orange"),
                  *[limb((s * (15 + k * 3), 52, 5), (s * (15.6 + k * 3.2), 47, 6), 0.8, 0.6, "brass") for s in (-1, 1) for k in range(3)], name="guards")
    angry = ["##      ##", " ###  ### ", "  ##  ##  ", "          ", "          ", "  ######  ", " #      # "]
    calm = ["###    ###", "  ##  ##  ", "  #    #  ", "          ", "          ", "          ", "  ######  "]
    head = Part(ball((0, 66, 1), (8.4, 9, 8.4), "cream", paint=picture(calm if mode == "walk" else angry, {"#": "ink"}, 1.2, (0, -0.5))),
                ball((0, 64.4, 9.6), (1.9, 2.4, 1.9), "cream"), melt=1, name="head")
    glass = Part(ring((4, 66.6, 8.8), 3.2, 0.8, "brass", turn(x=90)), limb((7, 65, 8), (9.6, 54, 9.4), 0.45, 0.45, "brass"), name="head")
    wig = Part(*[ball(at, r, "white") for at, r in (((0, 75, 0), 7.5), ((-7, 73.4, 0), 6), ((7, 73.4, 0), 6), ((-11, 67, -1), 5), ((11, 67, -1), 5), ((-12, 60.6, -1), 4.4),
                                                    ((12, 60.6, -1), 4.4), ((0, 70, -6), 8), ((-3.6, 79.4, -1), 4.6), ((4.4, 79, -1), 4.4))], melt=2.2, name="wig")
    ruff = Part(*[ball((math.cos(a) * 7.6, 57.4, math.sin(a) * 6 + 2), 2.5, "white") for a in np.arange(11) * 0.571], melt=1, name="ruff")

    def big(shoulder, elbow, hand):
        return Part(limb(shoulder, elbow, 5.6, 4.6, "wood", drawer), limb(elbow, hand, 4.6, 4, "wood", drawer), ball(np.array(hand), 4.4, "cream"),
                    ball((np.array(hand) * 0.86 + np.array(elbow) * 0.14), 4.9, "white"), name="arm")

    def receipt(points, wide=5.4):
        """A paper ribbon through the points, with its prices."""
        made = []
        for a, b in zip(points, points[1:]):
            a, b = np.array(a, float), np.array(b, float)
            y = (b - a) / np.linalg.norm(b - a)
            x = np.cross(y, [0.0, 0.3, 1.0]); x /= np.linalg.norm(x)
            r = np.stack([x, y, np.cross(x, y)], 1)
            made.append(box((a + b) / 2, (wide, np.linalg.norm(b - a) / 2 + 0.5, 0.5), "white", r,
                            both(where(lambda px, py, pz: ((py + 30) % 2.6 < 1.1) & (px > -wide * 0.75) & (px < wide * 0.1), "mute"),
                                 where(lambda px, py, pz: ((py + 30) % 2.6 < 1.1) & (px > wide * 0.35) & (px < wide * 0.8), "cherry")), soft=0.3))
        return Part(*made, name="receipt")

    stand = lambda n, still=False: legs(n, "cream", "coal", hip=7, high=27, step=8, lift=5.5, thick=(6.6, 4.6), foot=(5, 3, 7.4), still=still)
    top = [chest, belly, guards, head, glass, wig, ruff]
    if mode == "attack":
        hand = ((23, 40, 4), (25, 66, -4), (21, 72, 6), (13, 46, 22))[i]
        elbow = ((25, 46, 0), (29, 55, -5), (28, 58, 2), (24, 48, 10))[i]
        top += [big((-19, 53, 0), (-25, 42, 2), (-20, 33, 9)), big((19, 53, 0), elbow, hand)]
        if i in (1, 2):
            h = np.array(hand, float)
            top += [Part(ball(h + [0, 8, 2], (0, 5, 8)[i], "green", paint=picture(words("$"), {"#": "glare"}, (0, 1.2, 2)[i])), *[
                limb(h + [0, 8, 2], h + [math.cos(a) * 14, 8 + math.sin(a) * 13, 0], 2, 0.3, "mint") for a in np.arange(7) * 0.9 + i], name="bolt")]
        if i == 3:
            top += [Part(ball((3, 45, 38), 10.5, "green", paint=picture(words("$"), {"#": "glare"}, 2.6)), *[
                limb((3, 45, 36), (3 + math.cos(a) * 19, 45 + math.sin(a) * 17, 30), 3, 0.3, "mint") for a in np.arange(8) * 0.785], name="bolt")]
        return stand(0, True) + moved(top, turn(x=(-2, -10, -8, 12)[i], y=(0, 10, 6, -8)[i]), (0, 28, 0))
    top += [big((-19, 53, 0), (-25, 42, 1), (-23, 31, 6 + 4 * swing(i)[0])), big((19, 53, 0), (25, 42, 1), (23, 31, 6 - 4 * swing(i)[0]))]
    if mode == "walk":
        return stand(i) + sway(top + [receipt([(23, 32, 11), (24, 22, 13), (26, 12, 11), (25, 3, 14)], 3.6)], i, 3, 1.4)
    all_ = stand(0, True) + top
    if i == 0:
        return moved(all_, turn(x=-9, z=-5))
    drawers = []
    dice = np.random.default_rng(31)
    for k in range((0, 7, 15, 18, 18, 18)[i]):
        drawers.append(Part(box((dice.uniform(-16, 16), dice.uniform(32, 58), 10), (3.4, 2.4, 4), "wood", None, picture(["###", "#o#", "###"], {"o": "brass"}, 1.6), soft=0.4), name="drawer"))
    tape = {1: [(0, 48, 11), (3, 40, 17), (-3, 32, 19)], 2: [(0, 40, 12), (7, 30, 18), (-6, 20, 21), (5, 8, 22), (-8, 2, 26)],
            3: [(0, 26, 10), (10, 18, 16), (-8, 11, 20), (12, 5, 24), (-16, 2, 26), (4, 2, 32)],
            4: [(0, 18, 8), (12, 12, 14), (-10, 7, 18), (16, 3, 23), (-20, 2, 24), (-30, 2, 30), (0, 2, 33)],
            5: [(0, 16, 8), (12, 11, 14), (-10, 6, 18), (18, 3, 22), (32, 2, 26), (16, 2, 31), (-14, 2, 26), (-34, 2, 32)]}[i]
    if i == 1:
        return moved(all_, turn(x=-14, z=6)) + fallen(drawers, 0.5, seed=5, push=6, up=6) + [receipt(tape)]
    gone = fallen([p for p in all_ if p.name not in ("head", "wig", "ruff")], (0, 0, 0.7, 1.6, 2.8, 4)[i], seed=41, push=5, up=5, rest=4, spin=44)
    drop = (0, 0, 16, 36, 50, 53)[i]
    crown = moved([p for p in all_ if p.name in ("head", "wig", "ruff")], turn(z=(0, 0, -8, 10, 16, 14)[i]), (0, 60, 0), (0, -drop, 2))
    made = gone + crown + fallen(drawers, i - 0.6, seed=5, push=9, up=8, rest=2.4) + [receipt(tape)]
    if i == 5:
        made.append(sign("$$$$$", (-22, 19, 12), "white", "cherry", post=10))
    return made


# What they throw and what falls out of them: two frames on its way, three where it lands.

def token(at, mat="brass", turned=None):
    return Part(tube(at, 3.4, 0.9, mat, turned, picture([" # ", "###", " # "], {"#": "rust"}, 1.2, face="y")), name="token")


def invoice(at, size, z=0.0):
    rows = ["         ", " ### $$  ", "         ", " ####### ", " #####   ", " ####### ", "         ", "    $$$$ "]
    return Part(box(at, (size, size * 1.15, size * 0.16), "white", turn(z=z, x=-12), picture(rows, {"#": "mute", "$": "cherry"}, size / 4.6, back=True)),
                name="bill")


def advert(at, big, z=0.0):
    rows = ["#############", "#ooooooooooo#", "#ooo#oo##ooo#", "#oo#o#o#o#oo#", "#oo###o#o#oo#", "#oo#o#o##ooo#", "#ooooooooooo#", "#############"]
    return Part(box(at, (big * 1.35, big * 0.9, 1), "brass", turn(z=z), picture(rows, {"#": "cherry", "o": "glare"}, big * 0.205)),
                ball(np.array(at) - [0, 0, 4], (big * 1.2, big, 4), "fire"), name="advert")


def scattered(mats, i, size):
    """Three frames of something that burst: a flash, then its pieces going out."""
    dice = np.random.default_rng(8)
    flash = [Part(ball((0, 0, 0), size * (0.9, 0.5, 0)[i], "glare"))] if i < 2 else []
    pieces = []
    for k in range(11):
        a, far = k * 0.571 + dice.uniform(-0.2, 0.2), size * (0.8, 1.5, 2.1)[i] * dice.uniform(0.6, 1.1)
        half = size * (0.3, 0.24, 0.15)[i]
        pieces.append(Part(box((math.cos(a) * far, math.sin(a) * far, 1), (half, half * 0.8, 0.6), mats[k % len(mats)],
                               turn(z=dice.uniform(0, 90)), soft=0.2)))
    return flash + pieces


def sorry(mode, i):
    if mode == "burst":
        return scattered(("white", "cream", "orange"), i, 9)
    rows = words("SORRY")
    return [Part(ball((0, 0, 0), (14, 8.6, 7), "orange", paint=picture(rows, {"#": "ink"}, 1.1)),
                 cone((-7, -8, 0), 0.2, 2.8, 3, "orange", turn(z=(20, 34)[i])), melt=1)]


def bill(mode, i):
    return scattered(("white", "white", "cherry"), i, 9) if mode == "burst" else [invoice((0, 0, 0), 9, (-14, 14)[i])]


def dollar(mode, i):
    if mode == "burst":
        return scattered(("green", "mint", "glare"), i, 11)
    rays = [limb((0, 0, -3), (math.cos(a) * 15, math.sin(a) * 15, -6), 3, 0.3, "mint") for a in np.arange(7) * 0.9 + i * 0.45]
    return [Part(ball((0, 0, 0), 9.5, "green", paint=picture(words("$"), {"#": "glare"}, 2.4))), Part(*rays)]


def chaser(mode, i):
    return scattered(("brass", "cherry", "fire"), i, 12) if mode == "burst" else [advert((0, 0, 4), 10, (-7, 7)[i])]


def tokens(mode, i):
    """In the place of blood: a few tokens drop out."""
    spots = [[(0, 0)], [(-3, 1), (4, -2)], [(-6, 2), (0, 5), (6, 1), (1, -3)]][i]
    return [token((x, y, 0), turned=turn(x=70 - 25 * (k % 2), z=30 * k)) for k, (x, y) in enumerate(spots)]


def heap(mode, i):
    dice = np.random.default_rng(3)
    return [token((dice.uniform(-15, 15) * (1 - k / 40), 1 + k * 0.28, dice.uniform(-5, 5)), turned=turn(x=dice.uniform(-25, 25), z=dice.uniform(-25, 25)))
            for k in range(26)]
