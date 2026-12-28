"""Where the characters stand: each level's own things with other monsters in the monsters' places."""

import math
import struct

THING, LINE, SIDE, VERTEX, SECTOR = "<5h", "<7h", "<2h8s8s8sh", "<2h", "<2h8s8s3h"
REBOOT, DIFF, TEA, SUNSET, UPSY = 3004, 9, 65, 66, 71
WRIGHT, CHOO, GHOST, BARON, EDGE, BUZZ = 3001, 3002, 58, 3003, 3005, 3006
SHOTGUN, CHAINGUN, SHELLS = 2001, 2002, 2008
# How much room each takes: its radius and its height.
ROOM = {REBOOT: (20, 56), DIFF: (20, 56), TEA: (20, 56), SUNSET: (20, 56), UPSY: (31, 56), WRIGHT: (20, 56),
        CHOO: (30, 56), GHOST: (30, 56), BARON: (24, 64), EDGE: (31, 56), BUZZ: (16, 56)}
# Who comes in turn where a level has one of these.
TURNS = {REBOOT: (REBOOT, TEA, REBOOT), DIFF: (DIFF, DIFF, TEA), WRIGHT: (WRIGHT, BUZZ, SUNSET, WRIGHT, UPSY),
         CHOO: (CHOO, EDGE, CHOO, BARON)}
EVERY_SKILL = 7
# The game's bloody remains, which this mode has none of; its dead monsters lie there as ours.
REMAINS = {10, 12, 15, 25, 26, 27, 28, 29, 49, 50, 51, 52, 53, 59, 60, 61, 62, 63, 73, 74, 75, 76, 77, 78, 79, 80, 81}
# The first level introduces them one by one: x, y, where it looks, who.
FIRST_LEVEL = [
    (-216, 256, 180, REBOOT), (-80, 400, 180, SHOTGUN), (112, 396, 180, DIFF), (480, 256, 180, BUZZ),
    (752, 336, 180, WRIGHT), (704, 288, 180, CHAINGUN), (816, 448, 225, TEA), (800, 400, 180, REBOOT),
    (944, -224, 90, CHOO), (848, -576, 45, SUNSET), (1360, -288, 180, UPSY), (624, 780, 0, EDGE),
    (848, 1056, 270, WRIGHT), (736, 1056, 270, TEA), (848, 1168, 270, BUZZ), (1424, 1408, 225, BARON),
    (752, 1728, 270, SUNSET),
]


def records(form, raw):
    size = struct.calcsize(form)
    return [struct.unpack(form, raw[at:at + size]) for at in range(0, len(raw), size)]


class Level:
    def __init__(self, parts):
        self.things = records(THING, parts["THINGS"])
        corners, sides = records(VERTEX, parts["VERTEXES"]), records(SIDE, parts["SIDEDEFS"])
        self.sectors = [(low, high) for low, high, *_ in records(SECTOR, parts["SECTORS"])]
        self.lines = [(corners[a], corners[b], flags, *(sides[side][5] if side >= 0 else None for side in both))
                      for a, b, flags, _, _, *both in records(LINE, parts["LINEDEFS"])]

    def sector(self, x, y):
        nearest = None
        for (ax, ay), (bx, by), _, front, back in self.lines:
            if (ay > y + 0.1) == (by > y + 0.1):
                continue
            at = ax + (y + 0.1 - ay) * (bx - ax) / (by - ay)
            if at > x and (nearest is None or at < nearest[0]):
                nearest = at, back if by > ay else front
        return nearest and nearest[1]

    def fits(self, x, y, who):
        radius, tall = ROOM[who]
        here = self.sector(x, y)
        if here is None or self.sectors[here][1] - self.sectors[here][0] < tall:
            return False
        for (ax, ay), (bx, by), flags, front, back in self.lines:
            along = max(0, min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2)))
            if math.hypot(ax + along * (bx - ax) - x, ay + along * (by - ay) - y) > radius * 1.42:
                continue
            if front is None or back is None or flags & 3:
                return False
            (low, high), (other_low, other_high) = self.sectors[front], self.sectors[back]
            if min(high, other_high) - max(low, other_low) < tall or abs(low - other_low) > 24:
                return False
        return True


def placed(name, parts):
    level = Level(parts)
    turn = dict.fromkeys(TURNS, 0)
    taken = {(x, y) for x, y, *_ in FIRST_LEVEL} if name == "E1M1" else set()
    things = []
    for x, y, angle, kind, options in level.things:
        if (x, y) in taken or kind in REMAINS:
            continue
        if kind in TURNS:
            who = TURNS[kind][turn[kind] % len(TURNS[kind])]
            turn[kind] += 1
            kind = who if level.fits(x, y, who) else kind
        things.append((x, y, angle, kind, options))
    if name == "E1M1":
        for x, y, angle, kind in FIRST_LEVEL:
            if kind in ROOM and not level.fits(x, y, kind):
                raise SystemExit(f"{name}: no room for {kind} at {x}, {y}")
            things.append((x, y, angle, kind, EVERY_SKILL))
    return b"".join(struct.pack(THING, *thing) for thing in things)
