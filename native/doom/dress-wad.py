"""Puts our signs on the game's walls and adds the other mode's characters: python3 dress-wad.py <in.wad> <freedoom2.wad> <out.wad> <brand.ts> <shapes.json>

shapes.json holds the Mates' outlines, name to path, as brand.ts computes them.
"""

import json
import os
import re
import sys

import numpy as np

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "art"))
import places  # noqa: E402
import roles  # noqa: E402
import wad  # noqa: E402
import walls  # noqa: E402

# The few pixels of the game in these take the nearest colour it has.
PURPLE = {250: (196, 160, 246), 251: (152, 106, 222), 252: (112, 70, 178), 253: (76, 44, 128), 254: (44, 24, 78)}
# Colours no picture of the game uses then, given our own.
OURS = {walls.TEAL: (69, 162, 154), **PURPLE}
# The page writes the Mate's face into these (page.js, FACE_COLORS).
FACE = (168, 190, 191, 208, 224, 240)
SIGNED = ("SHAWN1", "SHAWN2", "BIGDOOR2", "COMPUTE1", "COMPUTE4", "CRATE1", "CRATE2", "CRATE3", "CRATELIT",
          "CRATWIDE", "CRAWHBP", "COMP2", "AQCOMP01", "BIGDOOR1", "CR128LB", "CR64HBBP", "CR64HBRM", "MTNT1", "SHAWN3",
          "SMGLASS1", "PLANET1")
LIGHTS = 32


def tint(palette):
    """What the game mixes into each of its 14 palettes: a wound, a find, a suit."""
    if palette == 0:
        return (0, 0, 0), 0
    if palette < 9:
        return (255, 0, 0), palette / 9
    if palette < 13:
        return (215, 186, 69), (palette - 8) / 8
    return (0, 256, 0), 1 / 8


def with_our_colors(lumps):
    palettes, maps = bytearray(lumps["PLAYPAL"]), bytearray(lumps["COLORMAP"])
    game = np.frombuffer(bytes(palettes[:768]), np.uint8).reshape(256, 3).astype(float)
    all_colors = game.copy()
    for slot, color in OURS.items():
        all_colors[slot] = color
        for palette in range(14):
            toward, share = tint(palette)
            at = 768 * palette + 3 * slot
            palettes[at:at + 3] = bytes(int(part + (to - part) * share) for part, to in zip(color, toward))
    shown = [i for i in range(256) if i not in FACE]
    for slot, color in OURS.items():
        for light in range(LIGHTS):
            # A lit screen stays lit in the dark.
            if light == 0 or slot == walls.TEAL:
                maps[256 * light + slot] = slot
                continue
            wanted = np.array(color) * (LIGHTS - light) / LIGHTS
            maps[256 * light + slot] = shown[int(np.argmin(((all_colors[shown] - wanted) ** 2).sum(1)))]
        gray = 255 - np.dot(color, [0.3, 0.59, 0.11])
        maps[256 * LIGHTS + slot] = int(np.argmin(np.abs(game - gray).sum(1)))
    return {"PLAYPAL": bytes(palettes), "COLORMAP": bytes(maps)}, all_colors


def without_purple(raw, colors):
    """The same picture with the game's own purples moved to their neighbours."""
    made = bytearray(raw)
    for x in range(int.from_bytes(raw[:2], "little")):
        at = int.from_bytes(raw[8 + 4 * x:12 + 4 * x], "little")
        while raw[at] != 255:
            for pixel in range(at + 2, at + raw[at + 1] + 4):
                made[pixel] = colors.get(raw[pixel], raw[pixel])
            at += raw[at + 1] + 4
    return bytes(made)


def main(source, second_part, target, brand, shapes):
    lumps = wad.read(source)
    new, colors = with_our_colors(dict(lumps))
    game = np.frombuffer(dict(lumps)["PLAYPAL"][:768], np.uint8).reshape(256, 3).astype(float)
    free = [i for i in range(256) if i not in OURS and i not in FACE]
    neighbour = {slot: free[int(np.argmin(((game[free] - game[slot]) ** 2).sum(1)))] for slot in PURPLE}
    section = None
    for i, (name, data) in enumerate(lumps):
        if name.endswith(("_START", "_END")):
            section = name[0] if name in ("S_START", "P_START") else None if name in ("S_END", "P_END") else section
        elif section or name.startswith("STKEYS"):
            lumps[i] = name, without_purple(data, neighbour)
    textures = wad.Textures(lumps)
    art = walls.outlines(brand, json.load(open(shapes)))
    signs, gone, tables = textures.replaced(walls.paint({name: textures.drawn(name) for name in SIGNED}, art, colors))
    new.update(tables)

    kept = []
    for name, data in lumps:
        if name in gone:
            continue
        if name == "P_END":
            kept += signs.items()
        if name == "S_END":
            kept += roles.sprites()
        kept.append((name, new.get(name, data)))
    levels = [i for i, (name, _) in enumerate(lumps) if re.fullmatch(r"E1M\d", name)]
    # The other mode's things of each level, under the name ai.c asks for.
    kept += [(lumps[i][0].replace("E", "A"), places.placed(lumps[i][0], dict(lumps[i + 1:i + 11]))) for i in levels]
    # Two monsters of the mode live in the second part of Freedoom, and so do their voices.
    kept += [lump for lump in wad.read(second_part) if re.match("DS(SKE|PE[SDP])", lump[0])]
    wad.write(target, kept)


if __name__ == "__main__":
    main(*sys.argv[1:])
