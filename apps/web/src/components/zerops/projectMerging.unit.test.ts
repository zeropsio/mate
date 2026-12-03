import { expect, it } from "vite-plus/test";

import { saveMergingDraft } from "./projectMerging/projectMerging.logic";

// witness: apps/web/src/components/zerops/projectMerging/projectMerging.logic.ts | if (await save(draftSends(draft))) onClose(); → if (!(await save(draftSends(draft)))) onClose();
it("MN394: Saving who can merge closes the dialog once HQ takes the draft and keeps it open while waiting or after a refusal", async () => {
  const draft = { limited: true, people: ["riley"] };
  const receipt = Promise.withResolvers<boolean>();
  let open = true;
  const close = () => {
    open = false;
  };

  const saving = saveMergingDraft(draft, () => receipt.promise, close);
  expect(open).toBe(true);
  receipt.resolve(false);
  await saving;
  expect(open).toBe(true);

  await saveMergingDraft(draft, async () => true, close);
  expect(open).toBe(false);
});
