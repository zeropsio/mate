import { expect, it } from "vite-plus/test";

import { serviceNotAdded } from "./place.logic";

const REASON = "Mate can't build mailer from git.test/mailer.";
const LEFT_OUT = { state: "failed", refused: true, reason: REASON, setup: "same" } as const;
const REFUSED = { state: "failed", refused: true, reason: "The import was refused." } as const;
const UNBUILDABLE = { reason: REASON, code: "service_not_buildable" };

const says = (input: Partial<Parameters<typeof serviceNotAdded>[0]>) =>
  serviceNotAdded({
    notCreated: undefined,
    refused: undefined,
    mayAdd: true,
    fixer: true,
    ...input,
  });

// witness: apps/web/src/components/zerops/place/place.logic.ts | input.mayAdd ? presses.filter( → true ? presses.filter(
it("PDR-NOTADDEDREADER: A person who may not add a service reads why it is missing and gets no button; breaks: a reader presses Add and is refused", () => {
  expect(says({ notCreated: LEFT_OUT, mayAdd: false })).toEqual({
    line: `Not added. ${REASON}`,
    presses: [],
  });
});

// witness: apps/web/src/components/zerops/place/place.logic.ts | refused === undefined && notCreated?.setup === "same" → false
it("PDR-NOTADDEDAGAIN: A service nobody can build as the setup files stand offers only the Mate that can fix them, before and after a press, and Add once they changed; breaks: Add stands there to be refused again, or never comes back", () => {
  const asks = { line: `Not added. ${REASON}`, presses: ["ask"] };
  expect(says({ notCreated: LEFT_OUT })).toEqual(asks);
  expect(says({ notCreated: LEFT_OUT, fixer: false })?.presses).toEqual([]);
  const changed = { ...LEFT_OUT, setup: "changed" } as const;
  expect(says({ notCreated: changed })).toEqual({
    line: "Not added yet. The setup files changed since Mate last tried.",
    presses: ["add"],
  });
  expect(says({ notCreated: changed, refused: UNBUILDABLE })).toEqual(asks);
});

// witness: apps/web/src/components/zerops/place/place.logic.ts | refused?.reason ?? notCreated?.reason → notCreated?.reason ?? refused?.reason
it("PDR-NOTADDEDSTEP: A service that was not added says the last press's refusal before its creation's, and offers the step that can help first; breaks: a refused Add ends in silence", () => {
  expect(says({})).toBeUndefined();
  expect(says({ notCreated: REFUSED })?.presses).toEqual(["ask", "add"]);
  expect(says({ notCreated: { ...REFUSED, refused: false } })?.presses).toEqual(["add", "ask"]);
  const unresolved = {
    state: "not-known",
    refused: false,
    reason: "Check it in Platform.",
  } as const;
  expect(says({ notCreated: unresolved })).toEqual({
    line: unresolved.reason,
    presses: ["add", "ask"],
  });
  expect(says({ notCreated: REFUSED, refused: { reason: "Try later." } })?.line).toBe(
    "Not added. Try later.",
  );
});

// witness: apps/web/src/components/zerops/place/place.logic.ts | if (notCreated?.unread === true) return → if (false) return
it("PDR-NOTADDEDUNREAD: A service whose creation this build cannot read says so and offers no press; breaks: Add creates it again while it is being created", () => {
  const unread = {
    state: "not-known",
    refused: false,
    reason: "Reload to update it.",
    unread: true,
  } as const;
  expect(says({ notCreated: unread })).toEqual({ line: "Reload to update it.", presses: [] });
});
