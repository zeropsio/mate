import { expect, it, vi } from "vite-plus/test";

import { fileNow, idsOf, type OpStep } from "./ops.ts";
import { layWords } from "./words.ts";

// Every laying of a typing goes through `layWords`: counted, the words unchanged.
vi.mock("./words.ts", async (importOriginal) => {
  const words = await importOriginal<typeof import("./words.ts")>();
  return { ...words, layWords: vi.fn(words.layWords) };
});

const FILE = "home.html";
const page = `<!doctype html>\n<html>\n<head><title>Home</title></head>\n<body>\n  <p>Our story</p>\n</body>\n</html>\n`;
const base = { text: page, ids: idsOf(page, "c0") };
const line = [...base.ids.values()][0]!;
const WORDS = ["harbour", "bakery", "morning", "traveller", "roasted", "lighthouse", "breakfast"];
const typing = (seat: string, clock: number, from: string, to: string): OpStep => ({
  seat,
  clock,
  file: FILE,
  ops: [{ op: "runs", id: line, from: [from], to: [to] }],
});
const wordsOf = (text: string) => /<p>(.*)<\/p>/u.exec(text)![1];

// witness: packages/shared/src/design/ops.ts | if (line.bytes <= LAID_BYTES_AT_MOST) LAID.push(line); → if (line.bytes < 0) LAID.push(line);
it("DSG-OPS-LONGLINE: A line Juno, Mira and Ana typed into 454 times, every eighth typing on the line as it stood one step before, takes one more typing by laying that one alone, and its words are the words a fold that knows nothing earlier lays; breaks: every heard step lays the whole day's typing again, and a box nudged on that page reaches the others seconds late", () => {
  const seats = ["juno.a", "mira.b", "ana.c"];
  const steps: Array<OpStep> = [];
  const typed = ["Our story"];
  for (let clock = 1; clock <= 454; clock += 1) {
    // Now and then a typer has not heard the last word yet: theirs is laid as the change it is.
    const from = clock % 8 === 0 ? typed.at(-2)! : typed.at(-1)!;
    const to = `${from} ${WORDS[clock % WORDS.length]!}${String(clock)}`;
    steps.push(typing(seats[clock % 3]!, clock, from, to));
    typed.push(to);
  }
  const before = fileNow(FILE, base, steps).file!;
  const last = wordsOf(before.text)!;
  const next = [...steps, typing("ana.c", 455, last, `${last} quietly`)];
  const laid = vi.mocked(layWords).mock.calls.length;
  const after = fileNow(FILE, base, next).file!;
  expect(vi.mocked(layWords).mock.calls.length - laid).toBe(1);
  expect(wordsOf(after.text)).toBe(`${last} quietly`);
  // The same steps as new lists (a Mate just started): laid from the first typing, to the same words.
  const fresh = fileNow(FILE, base, structuredClone(next)).file!;
  expect(fresh.text).toBe(after.text);
  expect([...fresh.ids]).toEqual([...after.ids]);
});
