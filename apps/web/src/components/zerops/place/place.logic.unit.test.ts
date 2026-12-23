import { expect, it } from "vite-plus/test";

import { serviceNotAdded } from "./place.logic";

const NOT_CREATED = { refused: true, reason: "HQ cannot build mailer" };
const UNBUILDABLE = { reason: "Mate can't build it.", code: "service_not_buildable" };

// witness: apps/web/src/components/zerops/place/place.logic.ts | if (!input.mayAdd) return []; → if (false) return [];
it("ZV-NOTADDEDREADER: A person who may not add a service reads why it is missing and gets no button; breaks: a reader presses Add and is refused", () => {
  expect(
    serviceNotAdded({ notCreated: NOT_CREATED, refused: undefined, mayAdd: false, fixer: true }),
  ).toEqual({ line: "Not added. HQ cannot build mailer", presses: [] });
});

// witness: apps/web/src/components/zerops/place/place.logic.ts | refused?.reason ?? notCreated?.reason → notCreated?.reason ?? refused?.reason
it("ZV-NOTADDEDSTEP: A service that was not added says the last press's refusal before its creation's, and offers the step that can help first; breaks: a refused Add ends in silence, or offers the same refused press again", () => {
  const says = (input: Partial<Parameters<typeof serviceNotAdded>[0]>) =>
    serviceNotAdded({
      notCreated: undefined,
      refused: undefined,
      mayAdd: true,
      fixer: true,
      ...input,
    });
  expect(says({})).toBeUndefined();
  expect(says({ notCreated: NOT_CREATED })?.presses).toEqual(["ask", "add"]);
  expect(says({ notCreated: { ...NOT_CREATED, refused: false } })?.presses).toEqual(["add", "ask"]);
  expect(says({ notCreated: NOT_CREATED, refused: UNBUILDABLE })).toEqual({
    line: "Not added. Mate can't build it.",
    presses: ["ask"],
  });
  expect(says({ refused: UNBUILDABLE, fixer: false })?.presses).toEqual(["add"]);
});
