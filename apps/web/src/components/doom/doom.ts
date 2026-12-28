import { create } from "zustand";

const CHEATS = ["iddqd", "idkfa", "idkai"] as const;
export type Cheat = (typeof CHEATS)[number];

const LENGTH = CHEATS[0].length;

const cheatIn = (text: string): Cheat | null =>
  CHEATS.find((cheat) => cheat === text.toLowerCase()) ?? null;

/** Reads keys pressed one after another outside every field. */
export function keyedCheat(): (key: string) => Cheat | null {
  let keyed = "";
  return (key) => {
    keyed = key.length === 1 ? (keyed + key).slice(-LENGTH) : "";
    const cheat = cheatIn(keyed);
    if (cheat !== null) keyed = "";
    return cheat;
  };
}

/** Reads the message box: a cheat is its whole text, and was typed. */
export function writtenCheat(): (before: string, now: string) => Cheat | null {
  let typed = true;
  return (before, now) => {
    if (before === "" || now === "") typed = true;
    // A busy page takes in several fast letters at once; only a paste brings the whole word.
    if (now.length >= before.length + LENGTH) typed = false;
    return typed && now.length > before.length ? cheatIn(now) : null;
  };
}

/** The game on, by the cheat that opened it. */
export const useDoom = create<{ readonly cheat: Cheat | null }>(() => ({ cheat: null }));

export const openDoom = (cheat: Cheat): void => useDoom.setState({ cheat });
export const closeDoom = (): void => useDoom.setState({ cheat: null });
