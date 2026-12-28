"""Reads and writes the game's data: its lumps, its pictures and its table of wall textures."""

import struct

import numpy as np

EMPTY = -1


def text(raw):
    return raw.split(b"\0")[0].decode("ascii").upper()


def name8(name):
    return name.encode("ascii").ljust(8, b"\0")


def read(path):
    data = open(path, "rb").read()
    count, table = struct.unpack("<ii", data[4:12])
    lumps = []
    for i in range(count):
        at, size, name = struct.unpack("<ii8s", data[table + 16 * i:table + 16 * i + 16])
        lumps.append((text(name), data[at:at + size]))
    return lumps


def write(path, lumps):
    """Equal lumps share their bytes, as trim-wad.py leaves them."""
    parts, directory, seen, at = [], b"", {}, 12
    for name, data in lumps:
        if data not in seen:
            seen[data] = at
            parts.append(data)
            at += len(data)
        directory += struct.pack("<ii8s", seen[data], len(data), name8(name))
    with open(path, "wb") as out:
        out.write(b"IWAD" + struct.pack("<ii", len(lumps), at) + b"".join(parts) + directory)


def picture(raw):
    """A picture's colours, EMPTY where it has none, and its offsets."""
    wide, tall, left, top = struct.unpack("<4h", raw[:8])
    px = np.full((tall, wide), EMPTY)
    for x in range(wide):
        at = struct.unpack("<i", raw[8 + 4 * x:12 + 4 * x])[0]
        while raw[at] != 255:
            start, count = raw[at], raw[at + 1]
            run = np.frombuffer(raw, np.uint8, count, at + 3)[:max(0, tall - start)]
            px[start:start + len(run), x] = run
            at += count + 4
    return px, left, top


def packed(px, left=0, top=0):
    tall, wide = px.shape
    columns = []
    for x in range(wide):
        column, y = bytearray(), 0
        while y < tall:
            start = y
            while y < tall and px[y, x] != EMPTY and y - start < 128:
                y += 1
            if y == start:
                y += 1
                continue
            run = bytes(px[start:y, x].astype(np.uint8))
            column += bytes([start, len(run), run[0]]) + run + run[-1:]
        columns.append(bytes(column) + b"\xff")
    at, offsets = 8 + 4 * wide, []
    for column in columns:
        offsets.append(at)
        at += len(column)
    return struct.pack("<4h", wide, tall, left, top) + struct.pack(f"<{wide}i", *offsets) + b"".join(columns)


class Textures:
    """The wall textures: each a name and the patches it is put together from."""

    def __init__(self, lumps):
        self.lumps = dict(lumps)
        names = self.lumps["PNAMES"]
        self.patches = [text(names[at:at + 8]) for at in range(4, len(names), 8)]
        table = self.lumps["TEXTURE1"]
        self.records = {}
        for i in range(struct.unpack("<i", table[:4])[0]):
            at = struct.unpack("<i", table[4 + 4 * i:8 + 4 * i])[0]
            count = struct.unpack("<h", table[at + 20:at + 22])[0]
            parts = [struct.unpack("<3h", table[k:k + 6]) for k in range(at + 22, at + 22 + 10 * count, 10)]
            self.records[text(table[at:at + 8])] = (
                table[at:at + 20], [(x, y, self.patches[patch]) for x, y, patch in parts])

    def drawn(self, name):
        head, parts = self.records[name]
        wide, tall = struct.unpack("<2h", head[12:16])
        px = np.zeros((tall, wide), int)
        for left, top, patch in parts:
            part = picture(self.lumps[patch])[0]
            for (y, x), color in np.ndenumerate(part):
                if color != EMPTY and 0 <= y + top < tall and 0 <= x + left < wide:
                    px[y + top, x + left] = color
        return px

    def replaced(self, painted):
        """The lumps' new contents, and the patches nothing uses any more."""
        made = {f"SIGN{i:02}": packed(px) for i, px in enumerate(painted.values())}
        for sign, name in zip(made, painted):
            self.records[name] = (self.records[name][0], [(0, 0, sign)])
        used = {patch for _, parts in self.records.values() for *_, patch in parts}
        gone = set(self.patches) - used
        order = [name for name in self.patches + list(made) if name in used]
        table, offsets = b"", []
        for head, parts in self.records.values():
            offsets.append(4 + 4 * len(self.records) + len(table))
            table += head + struct.pack("<h", len(parts))
            table += b"".join(struct.pack("<5h", x, y, order.index(patch), 1, 0) for x, y, patch in parts)
        return made, gone, {
            "TEXTURE1": struct.pack(f"<{1 + len(offsets)}i", len(offsets), *offsets) + table,
            "PNAMES": struct.pack("<i", len(order)) + b"".join(map(name8, order)),
        }
