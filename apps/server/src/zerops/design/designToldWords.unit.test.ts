import type { Op } from "@t3tools/shared/design/ops";
import { assert, it } from "@effect/vitest";

import { agentCalled, keptLines, wroteWhole } from "./designSteps.ts";

const PART = "parts/button.html";
const BUTTON = "s:id-Juno:13:1";
const nameOf = (key: string) => (key === "k" ? PART : null);

// witness: apps/server/src/zerops/design/designSteps.ts |   ops.some((op) => op.op === "delete" || op.op === "drop"); →   ops.length > 0;
it("DG-CHANGEDTOLD: An agent's page another's agent changed without reading it, every element left standing (one class of a component), is told as changed since it wrote it; one that took elements away is told as written whole; breaks: an agent told its page was written whole in place of its own writes it again over the other's one-class change", () => {
  const oneClass: ReadonlyArray<Op> = [
    { op: "class", id: BUTTON, name: "rounded-full", to: true, from: false },
    { op: "class", id: BUTTON, name: "rounded-md", to: false, from: true },
  ];
  const takenAway = [
    { op: "delete", id: BUTTON, was: "<button></button>", ids: [], parent: "body", after: null },
  ] as unknown as ReadonlyArray<Op>;
  assert.deepStrictEqual([wroteWhole(oneClass), wroteWhole(takenAway)], [false, true]);
  assert.deepStrictEqual(
    keptLines(
      { k: { who: [], cut: false, removal: false, changed: ["another Mate's agent"] } },
      nameOf,
    ),
    [
      "Another Mate's agent changed parts/button.html since you wrote it. Read it before you write it again.",
    ],
  );
});

// witness: apps/server/src/zerops/design/designSteps.ts |           `On ${page} your write changed what ${over.join(" and ")} changed there, and yours stands. If you meant to keep theirs, put it back.`, →           `On ${page} your write changed what ${over.join(" and ")} changed after you read the page, and yours stands. If you meant to keep theirs, put it back.`,
it("DG-OVERUNREAD: An agent whose write changed what another's agent changed is told so without a reading it may never have made; breaks: an agent that never read the page is told it read it, and trusts a reading it does not have", () => {
  assert.deepStrictEqual(
    keptLines({ k: { who: [], cut: false, removal: false, over: ["Mira's agent"] } }, nameOf),
    [
      "On parts/button.html your write changed what Mira's agent changed there, and yours stands. If you meant to keep theirs, put it back.",
    ],
  );
});

// witness: apps/server/src/zerops/design/designSteps.ts | ): string => (mate === own ? OWN_CONVERSATION : `${called.get(mate) ?? "another Mate"}'s agent`); → ): string => (mate === own ? OWN_CONVERSATION : `${called.get(mate) ?? "Another Mate"}'s agent`);
it("DG-AGENTCALLED: Another's agent is named to an agent by its Mate's name where known here, as another conversation of its own for this Mate's, else as another Mate's in the middle of a sentence; breaks: a line says “what Another Mate's agent changed”", () => {
  const called = new Map([["id-Mira", "Mira"]]);
  assert.deepStrictEqual(
    [
      agentCalled("id-Mira", "id-Juno", called),
      agentCalled("id-Juno", "id-Juno", called),
      agentCalled("id-Elsewhere", "id-Juno", called),
    ],
    ["Mira's agent", "another conversation of yours", "another Mate's agent"],
  );
  assert.deepStrictEqual(
    keptLines(
      {
        k: {
          who: [],
          cut: false,
          removal: false,
          over: [agentCalled("id-Elsewhere", "id-Juno", called)],
        },
      },
      nameOf,
    ),
    [
      "On parts/button.html your write changed what another Mate's agent changed there, and yours stands. If you meant to keep theirs, put it back.",
    ],
  );
});
