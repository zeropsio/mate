import { expect, it } from "vite-plus/test";

import { classifyExit } from "./CrewChecks.ts";

const TAIL = " RUN  v3.2.4 /var/www/.crew/main-sol\n ✓ src/app.test.ts (12 tests) 840ms\n";

// witness: apps/server/src/zerops/crew/CrewChecks.ts | ? elapsed > limit → ? elapsed < limit
it("CM-KILLATTIMEOUT: A check `timeout` had to KILL after its TERM (exit 137, past the limit) is a timeout, and a signal before the limit is a kill, both with the output they printed; breaks: a check that ran out its ten minutes reads as killed, which everyone takes for the host running out of memory", () => {
  expect([classifyExit(137, TAIL, 605, 600), classifyExit(137, TAIL, 240, 600)]).toEqual([
    { _tag: "timed-out", tail: TAIL },
    { _tag: "killed", signal: 9, tail: TAIL },
  ]);
});
