import { expect, it } from "@effect/vitest";

import { conversationIn } from "../../providerThread.ts";
import { makeGoAhead } from "./host/goAhead.ts";
import { pickWindow } from "./host/window.ts";
import { readKey, readSteps } from "./steps.ts";

const steps = (...words: string[]) => readSteps(words).map(({ step }) => step);

// witness: apps/server/src/zerops/computer/steps.ts | text: next('type takes the text in one pair of quotes: type "Hello".') → text: next("").slice(2)
it("YC-STEPS: Steps joined by then are read as they were said, with a text taken whole whatever stands in it; breaks: a word of the person's text is done as a step, or half of it is typed", () => {
  expect(
    steps(
      ..."open com.google.Chrome https://example.com/a then wait 500ms then wait Done 30".split(
        " ",
      ),
      ...["then", "fill", "@e5", "--device", "then", "type", "then"],
      ..."then press --double 490 337 then scroll up 2 then snapshot -i".split(" "),
    ),
  ).toEqual([
    { do: "open", app: "com.google.Chrome", url: "https://example.com/a" },
    { do: "wait", seconds: 0.5 },
    { do: "wait", text: "Done", seconds: 30 },
    { do: "fill", target: { ref: 5 }, text: "--device" },
    { do: "type", text: "then" },
    { do: "press", target: { x: 490, y: 337 }, clicks: 2, right: false },
    { do: "scroll", by: -2 },
    { do: "snapshot", only: true },
  ]);
});

// witness: apps/server/src/zerops/computer/steps.ts | throw new Unread("Nothing was done: a step is missing after the last then."); → break;
it("YC-STEPSWHOLE: A command with one step nobody can read does none of them; breaks: the first half of it is clicked on the person's Mac and the rest is a guess", () => {
  for (const [words, why] of [
    [["press", "Save", "then"], "a step is missing"],
    [["press", "Save", "then", "tap", "OK"], 'no step "tap"'],
    [["type", "Hello", "world"], "in one pair of quotes"],
    [["open", "Google", "Chrome"], "in quotes"],
    [["open", "Safari", "file:///etc/hosts"], "in quotes"],
  ] as const) {
    expect(() => readSteps(words)).toThrow(why);
  }
});

// witness: apps/server/src/zerops/computer/steps.ts | if (barred(key)) { → if (false) {
it("YC-KEYS: A key, a shortcut and a key held are what a keyboard sends, and none locks the Mac or ends its session; breaks: a Mate logs its person out, or a game never gets the code typed into it", () => {
  expect(steps("key", "w", "2s", "cmd+shift+T", "enter")).toEqual([
    {
      do: "key",
      keys: [
        { name: "w", text: "w", flags: 0, us: 13, seconds: 2 },
        { name: "cmd+shift+T", text: "t", flags: 0x120000, us: 17 },
        { name: "enter", code: 36, flags: 0 },
      ],
    },
  ]);
  for (const key of ["cmd+ctrl+q", "cmd+shift+q", "shift+cmd+opt+Q", "cmd+opt+esc", "ctrl+f2"]) {
    expect(() => readKey(key), key).toThrow("never pressed");
  }
  expect(() => readKey("power")).toThrow("There is no key");
});

// witness: apps/server/src/zerops/computer/host/goAhead.ts | now() - ago > endedAt → true
it("YC-GOAHEAD: The person's word to go on holds while it is said again, and none said before their Stop comes back; breaks: a Mate types on a computer whose person has just stopped it, on a yes from before", () => {
  let now = 1_000_000;
  const goAhead = makeGoAhead(() => now);
  const holds = () => goAhead.table().yes.length > 0;
  const say = (id: string, said: number, seconds = 90) =>
    goAhead.asked({ id, seconds, ago: now - said });
  // Older than this program, which knows nothing of what was stopped before it.
  expect(say("a", now - 1)).toBe(false);
  now += 10_000;
  const said = now;
  expect(say("a", said)).toBe(true);
  now += 80_000;
  expect(say("a", said)).toBe(true);
  now += 80_000;
  expect(holds()).toBe(true);
  now += 11_000;
  expect(holds()).toBe(false);
  expect(say("a", said)).toBe(true);
  goAhead.end();
  expect(holds()).toBe(false);
  now += 5_000;
  expect(say("a", said)).toBe(false);
  expect(say("b", said)).toBe(false);
  expect(holds()).toBe(false);
  expect(say("c", now - 10)).toBe(true);
  expect(say("c", now - 10, 0)).toBe(false);
  expect(goAhead.asked({} as never)).toBe(false);
  expect(holds()).toBe(false);
});

// witness: apps/server/src/zerops/computer/host/window.ts | const among = whole.length > 0 ? whole : usable; → const among = usable;
it("YC-BAR: The bar an app floats over the screen is never taken for its window; breaks: the picture of a browser that shares the screen is 132 by 40 pixels", () => {
  const window = (number: number, width: number, height: number) => ({
    number,
    layer: 0,
    onscreen: true,
    standing: true,
    bounds: { x: 0, y: 0, width, height },
  });
  const [bar, page] = [window(1, 132, 48), window(2, 980, 638)];
  expect(pickWindow([bar, page])).toBe(page);
  expect(pickWindow([bar])).toBe(bar);
});

// witness: apps/server/src/providerThread.ts | env[THREAD_VARIABLE]?.replace(/\/s\/\d+$/u, "") → env[THREAD_VARIABLE]
it("YC-WHOASKS: A command names the conversation its person wrote in, whichever agent runs it; breaks: they write yes, and the Mate's own commands are not let by it", () => {
  const claude = { MATE_THREAD: "chat-1/s/2", CLAUDE_CODE_SESSION_ID: "own" };
  expect(conversationIn(claude)).toBe("chat-1");
  expect(conversationIn({ MATE_THREAD: "chat-1/s/3", CODEX_THREAD_ID: "own" })).toBe("chat-1");
  expect(conversationIn({ CODEX_THREAD_ID: "own" })).toBe("own");
  expect(conversationIn({})).toBeUndefined();
});
