import { expect, it } from "vite-plus/test";
import { activityWord } from "./activityReport.logic.ts";

const SHOWN = {
  visible: true,
  focused: true,
  scopes: [{ type: "provider-status" }],
  idleMs: 7_411,
  observedAtMs: 7_411,
};

// witness: apps/web/src/lib/activityReport.logic.ts | report.observedAtMs - report.idleMs, → report.observedAtMs,
it("WL-ACTIVITYONCE: A report that only says the same interaction later is the word its socket already heard, and a change of shown, focus, scopes or a newer interaction is a new word; breaks: one open sends its Mate the same activity report twice, or a real change is never told", () => {
  const word = activityWord(SHOWN);
  expect(activityWord({ ...SHOWN, idleMs: 7_416, observedAtMs: 7_416 })).toBe(word);
  expect(
    [
      { ...SHOWN, visible: false },
      { ...SHOWN, focused: false },
      { ...SHOWN, scopes: [...SHOWN.scopes, { type: "vcs-status", cwd: "/var/www" }] },
      { ...SHOWN, idleMs: 0, observedAtMs: 20_000 },
    ].map((report) => activityWord(report) === word),
  ).toEqual([false, false, false, false]);
});
