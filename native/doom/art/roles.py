"""Which character plays which monster, and its pictures under the names the engine looks for."""

from concurrent.futures import ProcessPoolExecutor

import numpy as np

import cast
import clay
import wad

# The sprite's name and its character, then for each letter of the monster's frames the drawing in its place.
# The engine pairs these names with the monsters' own in ai.c.
W, X, D = "walk", "attack", "death"


def frames(walk, attack, pain, death):
    return [(W, i) for i in walk] + [(X, i) for i in attack] + [(D, 0)] * pain + [(D, i) for i in death]


SLOW_DEATH = (1, 2, 3, 4, 5, 5, 5)
ROLES = {
    "REBO": (cast.reboot, frames(range(4), (1, 2), 1, SLOW_DEATH * 2)),
    "DIFF": (cast.diff, frames(range(4), (1, 2), 1, SLOW_DEATH * 2)),
    "WRIG": (cast.wright, frames(range(4), (1, 2, 3), 1, (1, 2, 3, 4, 5, 1, 2, 3, 4, 5, 5, 5, 5))),
    "CHOO": (cast.choo, frames(range(4), (1, 2, 3), 1, (1, 2, 3, 4, 5, 5))),
    "BUZZ": (cast.buzz, frames((0, 1), (0, 2), 1, (1, 2, 3, 4, 5, 5))),
    "EDGE": (cast.edge, frames((0,), (1, 2, 3), 2, (1, 2, 3, 4, 5, 5))),
    "SUNS": (cast.sunset, frames((0, 1, 1, 2, 3, 3), (0, 1, 3, 1, 3), 1, (1, 2, 3, 4, 5))),
    "TRIT": (cast.tea, frames(range(4), (1, 2), 1, (1, 2, 3, 4, 5, 5, 5, 1, 2, 3, 4, 5, 5))),
    "UPSY": (cast.upsy, frames(range(3), (1, 2, 3), 1, (1, 2, 3, 4, 5, 5))),
    "BARO": (cast.baron, frames(range(4), (1, 2, 3), 1, (1, 2, 3, 4, 5, 5, 5))),
    "HLPR": (cast.helper, frames((0, 1), (0, 1), 1, (1, 2, 3, 4, 5, 5))),
}
B = "burst"
FLYING = [("fly", 0), ("fly", 1), (B, 0), (B, 1), (B, 2)]
THINGS = {
    "SORR": (cast.sorry, FLYING),
    "BILL": (cast.bill, FLYING),
    "DOLR": (cast.dollar, FLYING),
    "ADVT": (cast.chaser, FLYING[:2]),
    "ADVX": (cast.chaser, FLYING[2:]),
    "TOKN": (cast.tokens, [("", 0), ("", 1), ("", 2)]),
    "HEAP": (cast.heap, [("", 0)]),
}
# The five directions drawn, from the front to the back, each with the letter of its mirror.
TURNS = ((1, 0, None), (2, -45, 8), (3, -90, 7), (4, -135, 6), (5, 180, None))
SIZE, FOOT = (190, 156), 128
UNDER_FLOOR = 3


def drawn(job):
    model, mode, i, yaw, standing = job
    px = clay.shot(model(mode, i), yaw, SIZE, FOOT if standing else SIZE[1] // 2)
    rows, cols = np.where(px != wad.EMPTY)
    top, bottom, left, right = rows.min(), rows.max() + 1, cols.min(), cols.max() + 1
    over = FOOT + UNDER_FLOOR if standing else SIZE[1] // 2 + 8
    return wad.packed(px[top:bottom, left:right], int(SIZE[0] // 2 - left), int(over - top))


def sprites():
    """Name and picture of every sprite the mode adds. A character that falls apart looks alike from all sides."""
    names, jobs = [], []
    for name, (model, letters) in {**ROLES, **THINGS}.items():
        standing = name in ROLES or name == "HEAP"
        for k, (mode, i) in enumerate(letters):
            letter = chr(ord("A") + k)
            turns = TURNS if mode in (W, X) or (mode == D and i == 0) else ((0, 0, None),)
            for turn, yaw, mirror in turns:
                names.append(f"{name}{letter}{turn}" + (f"{letter}{mirror}" if mirror else ""))
                jobs.append((model, mode, i, yaw, standing))
    wanted = list(dict.fromkeys(jobs))
    with ProcessPoolExecutor() as pool:
        made = dict(zip(wanted, pool.map(drawn, wanted, chunksize=4)))
    return [(name, made[job]) for name, job in zip(names, jobs)]
