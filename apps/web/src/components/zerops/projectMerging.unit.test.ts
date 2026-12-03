import { expect, it } from "vite-plus/test";

import { finishMergingPicks, whoDecidesChoice } from "./projectMerging/projectMerging.logic";

// witness: apps/web/src/components/zerops/projectMerging/projectMerging.logic.ts | if (sameMergers(current, people) || (await apply(people))) onClose(); → if (sameMergers(current, people) || !(await apply(people))) onClose();
it("MN394: Done closes the merge policy picker once HQ takes the selection and keeps it open while waiting or after a refusal", async () => {
  const people = ["riley"];
  const receipt = Promise.withResolvers<boolean>();
  let open = true;
  const close = () => {
    open = false;
  };

  const saving = finishMergingPicks(null, people, () => receipt.promise, close);
  expect(open).toBe(true);
  receipt.resolve(false);
  await saving;
  expect(open).toBe(true);

  await finishMergingPicks(null, people, async () => true, close);
  expect(open).toBe(false);
});

// witness: apps/web/src/components/zerops/projectMerging/projectMerging.logic.ts | if (value === "everyone" && current !== null) return { kind: "apply", people: null } as const; → if (value === "everyone" && current === null) return { kind: "apply", people: null } as const;
it("MN413: Choosing who decides applies without Save", () => {
  expect(whoDecidesChoice(["riley"], "everyone")).toEqual({ kind: "apply", people: null });
  expect(whoDecidesChoice([], "everyone")).toEqual({ kind: "apply", people: null });
  expect(whoDecidesChoice(null, "limited")).toEqual({ kind: "pick" });
  expect(whoDecidesChoice(null, "everyone")).toEqual({ kind: "keep" });
});
