"""Draws characters to one picture for the eye: python3 sheet.py <out.png> <freedoom.wad> <name>..."""
import sys, struct
from concurrent.futures import ProcessPoolExecutor
import numpy as np
from PIL import Image
import cast, clay

PURPLE = {250: (196, 160, 246), 251: (152, 106, 222), 252: (112, 70, 178), 253: (76, 44, 128), 254: (44, 24, 78)}

def palette(path):
    d = open(path, "rb").read(); n, t = struct.unpack("<ii", d[4:12])
    for i in range(n):
        a, s, m = struct.unpack("<ii8s", d[t + 16 * i:t + 16 * i + 16])
        if m.rstrip(b"\0") == b"PLAYPAL":
            pal = np.array(list(d[a:a + 768])).reshape(256, 3)
            for k, v in PURPLE.items(): pal[k] = v
            return pal

def one(job):
    name, mode, i, yaw, size = job
    return clay.shot(getattr(cast, name)(mode, i), yaw, size, size[1] - 18)

if __name__ == "__main__":
    out, wad, *names = sys.argv[1:]
    pal = palette(wad)
    size = (116, 108)
    jobs = [(n, m, i, 0, size) for n in names for m, k in (("walk", 4), ("attack", 4), ("death", 6)) for i in range(k)] 
    side = [(n, "walk", 0, y, size) for n in names for y in (45, 90, 180)]
    with ProcessPoolExecutor() as pool: shots = list(pool.map(one, jobs + side))
    cols = 17
    im = np.zeros((size[1] * len(names), size[0] * cols, 3), np.uint8); im[:] = (70, 66, 62)
    for r, n in enumerate(names):
        for c, s in enumerate(shots[r * 14:r * 14 + 14] + shots[len(jobs) + r * 3:len(jobs) + r * 3 + 3]):
            y, x = np.where(s >= 0); im[r * size[1] + y, c * size[0] + x] = pal[s[y, x]]
    im = Image.fromarray(im); im = im.resize((im.width * 2, int(im.height * 2.4)), Image.NEAREST); im.save(out)
