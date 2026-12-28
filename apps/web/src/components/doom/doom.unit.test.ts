import { describe, expect, it } from "vite-plus/test";

import { keyedCheat, writtenCheat } from "./doom";

const written = (steps: ReadonlyArray<string>) => {
  const read = writtenCheat();
  return steps.map((now, i) => read(steps[i - 1] ?? "", now)).at(-1);
};
const letters = (text: string) => [...text].map((_, i) => text.slice(0, i + 1));

describe("doom", () => {
  // witness: apps/web/src/components/doom/doom.ts |   CHEATS.find((cheat) => cheat === text.toLowerCase()) ?? null; →   CHEATS.find((cheat) => text.toLowerCase().includes(cheat)) ?? null;
  it("DOOM-WRITTEN: A cheat typed as the whole message opens the game in any case of letters, and inside a longer message it stays a message; breaks: a message to a Mate vanishes from the box", () => {
    const typed = (text: string) => written(letters(text));
    expect(["iddqd", "IdKfA", "idkai", "please iddqd", "iddqdd"].map(typed)).toEqual([
      "iddqd",
      "idkfa",
      "idkai",
      null,
      null,
    ]);
  });

  // witness: apps/web/src/components/doom/doom.ts |     if (now.length >= before.length + LENGTH) typed = false; →     if (now.length > before.length + 1) typed = false;
  it("DOOM-HURRIED: Letters a busy page takes in two at a time still open the game; breaks: the cheat stays in the box and is sent to the Mate", () => {
    expect(written(["", "i", "idd", "iddqd"])).toBe("iddqd");
  });

  // witness: apps/web/src/components/doom/doom.ts |     if (now.length >= before.length + LENGTH) typed = false; →     if (false) typed = false;
  it("DOOM-PASTED: A pasted cheat is a message, also with its last letter typed anew, until the box is emptied; breaks: text of others that a person pastes vanishes", () => {
    expect(written(["", "iddqd"])).toBe(null);
    expect(written(["", "iddqd", "iddq", "iddqd"])).toBe(null);
    expect(written(["iddqdx", "iddqd"])).toBe(null);
    expect(written(["iddqd", "", ...letters("iddqd")])).toBe("iddqd");
  });

  // witness: apps/web/src/components/doom/doom.ts |     if (cheat !== null) keyed = ""; →     if (cheat === null) keyed = "";
  it("DOOM-KEYED: The last five letters pressed outside a field open the game once, and another key between them starts over; breaks: the game never opens from an open page", () => {
    const read = keyedCheat();
    expect([..."xIDDQDd"].map(read)).toEqual([null, null, null, null, null, "iddqd", null]);
    expect(["i", "d", "Enter", "k", "f", "a"].map(read).at(-1)).toBe(null);
  });
});
