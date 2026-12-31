/**
 * The keys of a text being placed: from the press of the Text tool until the text's own frame
 * takes the keys, every key is that text's, wherever the focus is meanwhile (nowhere while a loose
 * text's frame is made, where the room's "typing goes to the chat" would take it). Its letters, ⌫
 * and an Escape, in their order: kept until its field is asked, then said to its frame for its
 * design id (`text-insert`, `text-delete`), which types them in as the field stands.
 */
import type { ToFrame } from "../frame/protocol";

/** A key as the canvas reads it: its name and whether a modifier was down. */
export interface PlacingKey {
  readonly key: string;
  readonly modified: boolean;
  readonly shift: boolean;
  readonly composing: boolean;
}

type Kept = { readonly words: string } | { readonly back: true } | { readonly end: true };

export interface TextKeys {
  /**
   * A key pressed: whether it is the text's (and goes nowhere else). `left`: an Escape before any
   * letter, which makes the text and chooses it with its field not opened; `done`: the keys after
   * it are the canvas's.
   */
  readonly press: (key: PlacingKey) => "taken" | "left" | "done" | "not";
  /** Its field is asked for: what was kept goes to `post`, and so does what comes. */
  readonly aim: (post: (message: ToFrame) => void, id: string | undefined) => void;
  /**
   * A press outside the canvas (the chat box, a field of the panel): the keys after it are
   * wherever she pressed; what was typed before stays the text's.
   */
  readonly elsewhere: () => void;
}

export function textKeys(): TextKeys {
  const kept: Array<Kept> = [];
  let say: ((key: Kept) => void) | null = null;
  const send = (key: Kept) => {
    if (say !== null) {
      say(key);
      return;
    }
    const last = kept.at(-1);
    if ("words" in key && last !== undefined && "words" in last)
      kept[kept.length - 1] = { words: last.words + key.words };
    else kept.push(key);
  };
  let any = false;
  let gone = false;
  return {
    press: ({ key, modified, shift, composing }) => {
      if (gone || composing || modified) return "not";
      if (key === "Escape" || key === "Tab" || (key === "Enter" && !shift)) {
        if (!any) return "left";
        send({ end: true });
        return "done";
      }
      if (key === "Backspace") send({ back: true });
      else if (key.length === 1) send({ words: key });
      else return "not";
      any = true;
      return "taken";
    },
    aim: (post, id) => {
      const own = id === undefined ? {} : { for: id };
      say = (key) =>
        post(
          "words" in key
            ? { kind: "text-insert", words: key.words, ...own }
            : "back" in key
              ? { kind: "text-delete", forward: false, ...own }
              : { kind: "text-insert", words: "", ends: true, ...own },
        );
      for (const key of kept.splice(0)) say(key);
    },
    elsewhere: () => {
      gone = true;
    },
  };
}
