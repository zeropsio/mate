import { expect, it } from "vite-plus/test";
import { heldPressGoesAlone, heldPressStep } from "./heldPress.logic";

const pressed = {
  pressedAt: 0,
  nowMs: 100_000,
  keptMs: 600_000,
  goesAlone: true,
  live: true,
  begunElsewhere: false,
};

// witness: apps/web/src/components/zerops/heldPress.logic.ts | if (input.begunElsewhere) return "elsewhere"; → if (input.begunElsewhere) return "send";
it("MN-PRESS-AWAY: A Send left waiting on another page goes once its Mate is read, never into a conversation begun elsewhere and never past its ten minutes; breaks: it waits for a return nobody makes, or lands where the person did not write", () => {
  const rows = [
    [{}, "send"],
    [{ live: false }, "wait"],
    [{ goesAlone: false }, "wait"],
    [{ begunElsewhere: true }, "elsewhere"],
    [{ begunElsewhere: true, live: false }, "wait"],
    [{ nowMs: 600_001 }, "late"],
    [{ nowMs: 600_001, live: false }, "late"],
  ] as const;
  for (const [facts, step] of rows) expect(heldPressStep({ ...pressed, ...facts })).toBe(step);
});

// witness: apps/web/src/components/zerops/heldPress.logic.ts | !words.startsWith("/") && → words !== "/" &&
it("MN-PRESS-ALONE: Only words, pictures and files go while the person is elsewhere; breaks: a command or a chip that needs its open conversation is sent as plain words", () => {
  const draft = {
    prompt: "Hello",
    images: [],
    files: [],
    terminalContexts: [],
    reviewComments: [],
  };
  expect(heldPressGoesAlone(draft)).toBe(true);
  expect(heldPressGoesAlone({ ...draft, prompt: "", images: [{}] })).toBe(true);
  expect(heldPressGoesAlone({ ...draft, prompt: " " })).toBe(false);
  expect(heldPressGoesAlone({ ...draft, prompt: "/compact" })).toBe(false);
  expect(heldPressGoesAlone({ ...draft, reviewComments: [{}] })).toBe(false);
});
