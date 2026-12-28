"""Cuts Freedoom's first game down to its first episode: python3 trim-wad.py <in.wad> <out.wad>

Lumps keep their bytes and their order; the texture tables are written anew, for the textures the
kept maps, the switches and the animations name, and one door of the first level becomes a wall.
"""

import re
import struct
import sys

MAP_PARTS = {"THINGS", "LINEDEFS", "SIDEDEFS", "VERTEXES", "SEGS", "SSECTORS", "NODES", "SECTORS",
             "REJECT", "BLOCKMAP"}
# Pictures and sounds of the other episodes and of the second game.
DROP = re.compile(
    r"DEMO\d|TITLEPIC|HELP\d|VICTORY2|PFUB\d|ENDPIC|END\d|BOSSBACK|WIMAP[12]|WIA[12]\d+|WILV[123]\d"
    r"|INTERPIC|CWILV\d+|DP\w+|DMXGUS\w*|GENMIDI2|D_(E[234]M\d|RUNNIN|DM\w+)|ENDOOM"
    r"|DS(BOS|KNT|SKE|VIL|MAN|CYB|SPI|SSS|SSD|KEE|FLA|PE[SDP]|BSP|DBO|DBL|DBC|GETPOW2|HOOF|METAL)\w*$")
SPRITES_GONE = {"VILE", "FIRE", "FATB", "FBXP", "SKEL", "MANF", "FATT", "CPOS", "BOS2", "SPID", "BSPI",
                "APLS", "APBX", "CYBR", "PAIN", "SSWV", "KEEN", "BBRN", "BOSF", "SHT2", "SGN2", "MEGA"}
# First and last name of each run the engine animates; a run is kept whole or not at all.
RUNS = [("BLODGR1", "BLODGR4"), ("SLADRIP1", "SLADRIP3"), ("BLODRIP1", "BLODRIP4"),
        ("FIREWALA", "FIREWALL"), ("GSTFONT1", "GSTFONT3"), ("FIRELAV3", "FIRELAVA"),
        ("FIREMAG1", "FIREMAG3"), ("FIREBLU1", "FIREBLU2"), ("ROCKRED1", "ROCKRED3"),
        ("BFALL1", "BFALL4"), ("SFALL1", "SFALL4"), ("WFALL1", "WFALL4"), ("DBRAIN1", "DBRAIN4"),
        ("NUKAGE1", "NUKAGE3"), ("FWATER1", "FWATER4"), ("SWATER1", "SWATER4"), ("LAVA1", "LAVA4"),
        ("BLOOD1", "BLOOD3"), ("RROCK05", "RROCK08"), ("SLIME01", "SLIME04"), ("SLIME05", "SLIME08"),
        ("SLIME09", "SLIME12")]


JOKE_DOOR = 1162


def text(raw):
    return raw.split(b"\0")[0].decode("ascii").upper()


def read(path):
    data = open(path, "rb").read()
    count, table = struct.unpack("<ii", data[4:12])
    lumps = []
    for i in range(count):
        at, size, name = struct.unpack("<ii8s", data[table + 16 * i:table + 16 * i + 16])
        lumps.append((text(name), data[at:at + size]))
    return lumps


def without_joke_door(lumps):
    """In the first level a door opens onto a crate no one can pass, which looks like a fault: it is a wall."""
    first = [name for name, _ in lumps].index("E1M1")
    lines, sides = bytearray(lumps[first + 2][1]), bytearray(lumps[first + 3][1])
    door = 14 * JOKE_DOOR
    flags, special, tag, front = struct.unpack("<4h", lines[door + 4:door + 12])
    side = 30 * front
    if special != 117 or text(sides[side + 4:side + 12]) != "DOOR1":
        sys.exit("the first level's joke door is not where it was")
    struct.pack_into("<h", lines, door + 6, 0)
    sides[side + 4:side + 12] = b"AQMETL32"
    lumps[first + 2], lumps[first + 3] = ("LINEDEFS", bytes(lines)), ("SIDEDEFS", bytes(sides))
    return lumps


def with_runs(used, order):
    kept = set(used)
    for first, last in RUNS:
        if first in order and last in order:
            run = order[order.index(first):order.index(last) + 1]
            if kept & set(run):
                kept |= set(run)
    return kept


def main(source, target):
    lumps = without_joke_door(read(source))
    by_name = dict(lumps)
    used_textures, used_flats = set(), {"F_SKY1", "FLOOR4_8", "FLOOR7_2"}

    level, section, chosen = None, None, []
    for name, data in lumps:
        if re.fullmatch(r"E\dM\d", name):
            level = name
        elif name not in MAP_PARTS:
            level = None
        if level is not None:
            if level[1] != "1":
                continue
            if name == "SIDEDEFS":
                for at in range(0, len(data), 30):
                    for part in (4, 12, 20):
                        used_textures.add(text(data[at + part:at + part + 8]))
            if name == "SECTORS":
                for at in range(0, len(data), 26):
                    used_flats.add(text(data[at + 4:at + 12]))
                    used_flats.add(text(data[at + 12:at + 20]))
        elif re.fullmatch(r"[SPF]\d?_(START|END)", name):
            section = name[0] if name.endswith("START") else None if name[1] == "_" else section
        elif section is None and (name == "TEXTURE2" or DROP.match(name)):
            continue
        chosen.append((name, data, section))

    patches = [text(by_name["PNAMES"][4 + 8 * i:12 + 8 * i])
               for i in range(struct.unpack("<i", by_name["PNAMES"][:4])[0])]
    textures = []
    for table in (by_name[name] for name in ("TEXTURE1", "TEXTURE2") if name in by_name):
        for i in range(struct.unpack("<i", table[:4])[0]):
            at = struct.unpack("<i", table[4 + 4 * i:8 + 4 * i])[0]
            size = 22 + 10 * struct.unpack("<h", table[at + 20:at + 22])[0]
            textures.append((text(table[at:at + 8]), table[at:at + size]))
    names = [name for name, _ in textures]
    used_textures |= {"SKY1", names[0]} | {name for name in names if re.match(r"SW[12]", name)}
    used_textures = with_runs(used_textures, names)
    kept_textures = [(name, record) for name, record in textures if name in used_textures]
    missing = used_textures - set(names) - {"-", ""}
    if missing:
        sys.exit(f"the maps name textures that are not there: {sorted(missing)}")
    used_patches = sorted({struct.unpack("<h", record[at + 4:at + 6])[0]
                           for _, record in kept_textures for at in range(22, len(record), 10)})
    place = {old: new for new, old in enumerate(used_patches)}
    patch_names = {patches[i] for i in used_patches}

    records, offsets = b"", []
    for _, record in kept_textures:
        offsets.append(4 + 4 * len(kept_textures) + len(records))
        body = bytearray(record)
        for at in range(22, len(body), 10):
            struct.pack_into("<h", body, at + 4, place[struct.unpack("<h", body[at + 4:at + 6])[0]])
        records += bytes(body)
    texture_lump = struct.pack("<i", len(offsets)) + b"".join(struct.pack("<i", at) for at in offsets) + records
    patch_lump = struct.pack("<i", len(used_patches)) + b"".join(
        patches[i].encode("ascii").ljust(8, b"\0") for i in used_patches)
    flat_order = [name for name, _, part in chosen if part == "F"]
    used_flats = with_runs(used_flats, flat_order)

    kept = []
    for name, data, part in chosen:
        marker = name.endswith(("_START", "_END"))
        if part == "P" and not marker and name not in patch_names:
            continue
        if part == "F" and not marker and name not in used_flats:
            continue
        if part == "S" and not marker and name[:4] in SPRITES_GONE:
            continue
        data = {"TEXTURE1": texture_lump, "PNAMES": patch_lump}.get(name, data)
        kept.append((name, data))
    # Its name alone tells the engine this is the whole game: every weapon works, and its end is drawn from CREDIT.
    kept.append(("E4M1", b""))

    body, directory, seen = b"", b"", {}
    parts = []
    at = 12
    for name, data in kept:
        where = seen.get(data)
        if where is None:
            where = at
            seen[data] = at
            parts.append(data)
            at += len(data)
        directory += struct.pack("<ii8s", where, len(data), name.encode("ascii"))
    body = b"".join(parts)
    open(target, "wb").write(b"IWAD" + struct.pack("<ii", len(kept), at) + body + directory)


main(sys.argv[1], sys.argv[2])
