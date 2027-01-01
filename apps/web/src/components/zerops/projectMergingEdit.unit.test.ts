import { expect, it } from "vite-plus/test";

import {
  draftPicked,
  mergingAnswered,
  mergingDraft,
  mergingEdited,
  mergingFollowed,
  mergingPressed,
  mergingRequest,
  mergingShown,
  mergingUnedited,
  type MergingEditing,
} from "./projectMerging/projectMerging.logic";

const limit = (minute: number, ...people: ReadonlyArray<string>) => ({
  people,
  setAt: `2027-01-01T10:0${String(minute)}:00Z`,
});

const ADA = limit(1, "u-ada");
const SAM = limit(2, "u-sam");

/** Somebody starts from Ada alone and picks Lee beside her. */
const leeToo = (over = ADA) =>
  mergingEdited(
    mergingUnedited("o1:a1"),
    over,
    draftPicked(mergingDraft(over.people), "u-lee", true),
  );

const answered = (pressed: MergingEditing, answer: Parameters<typeof mergingAnswered>[2]) =>
  mergingAnswered(pressed, pressed.press, answer);

// witness: apps/web/src/components/zerops/projectMerging/projectMerging.logic.ts | return { ...now, edit: { ...edit, at: held } }; → return { ...now, edit: { ...edit, at: held, from: held } };
it("MN-MERGERS-FIRST: A choice being edited sends the list it began from, however that list moves meanwhile; breaks: the page quietly starts from a colleague's newer choice and Save overwrites it", () => {
  const edit = mergingFollowed(leeToo(), SAM);
  expect(mergingRequest(edit)).toEqual({ seen: ["u-ada"], people: ["u-ada", "u-lee"] });
  const again = mergingEdited(edit, SAM, draftPicked(mergingShown(edit, SAM).draft, "u-kim", true));
  expect(mergingRequest(again)?.seen).toEqual(["u-ada"]);
  const unlimited = mergingEdited(mergingUnedited("o1:a1"), null, { limited: true, people: [] });
  expect(mergingRequest(mergingFollowed(unlimited, ADA))).toEqual({ seen: null, people: [] });
});

// witness: apps/web/src/components/zerops/projectMerging/projectMerging.logic.ts | edit: answer.code === "changed_since_seen" ? null : edit, → edit,
it("MN-MERGERS-CHANGED: A list changed meanwhile drops the draft, shows the list as it stands and asks for a new pick; any other refusal keeps the draft; breaks: Save stays refused forever, or a failed Save loses the picks", () => {
  const pressed = mergingPressed(leeToo(), 1);
  const refused = answered(pressed, {
    kind: "refused",
    words: "Someone else changed it.",
    code: "changed_since_seen",
  });
  expect(mergingRequest(refused)).toBeNull();
  expect(mergingShown(refused, SAM).people).toEqual(["u-sam"]);
  const followed = mergingFollowed(refused, SAM);
  expect(followed.press).toEqual({ kind: "refused", words: "Someone else changed it." });
  expect(mergingRequest(mergingEdited(followed, SAM, mergingDraft(null)))).toEqual({
    seen: ["u-sam"],
    people: null,
  });
  const lost = answered(pressed, { kind: "refused", words: "No answer.", code: undefined });
  expect(mergingRequest(lost)?.people).toEqual(["u-ada", "u-lee"]);
});

// witness: apps/web/src/components/zerops/projectMerging/projectMerging.logic.ts | if (edit.moved) return mergingUnedited(target); →
it("MN-MERGERS-LATE: What HQ answered stands in only until its navigation moves, before or after the answer; breaks: a colleague's newer choice is covered by this page's older one", () => {
  const taken = { kind: "saved", mergers: limit(3, "u-ada", "u-lee") } as const;
  const pressed = mergingPressed(leeToo(), 1);
  const saved = answered(pressed, taken);
  expect(mergingShown(saved, ADA).people).toEqual(["u-ada", "u-lee"]);
  expect(mergingRequest(saved)).toBeNull();
  expect(mergingShown(mergingFollowed(saved, SAM), SAM).people).toEqual(["u-sam"]);
  const overtaken = answered(mergingFollowed(pressed, SAM), taken);
  expect(mergingShown(overtaken, SAM)).toEqual({
    people: ["u-sam"],
    draft: mergingDraft(["u-sam"]),
  });
});

// witness: apps/web/src/components/zerops/projectMerging/projectMerging.logic.ts | if (now.press !== press || edit === null) return now; → if (edit === null) return now;
it("MN-MERGERS-OWN: An answer ends only the Save it belongs to; breaks: the answer to one project's Save, come late, replaces what the person edits in another", () => {
  const first = mergingPressed(leeToo(), 1);
  const other = mergingEdited(mergingUnedited("o1:a2"), null, { limited: true, people: ["u-kim"] });
  expect(mergingAnswered(other, first.press, { kind: "saved", mergers: null })).toBe(other);
});

// witness: apps/web/src/components/zerops/projectMerging/projectMerging.logic.ts | sameMergers(sends, peopleNamed(held)) || →
it("MN-MERGERS-LANDED: Once the navigation says the very list a lost Save sent, the draft and its failure are gone; breaks: the page says nothing was heard over a list that holds", () => {
  const landed = limit(3, "u-ada", "u-lee");
  const pressed = mergingPressed(leeToo(), 1);
  const lost = { kind: "refused", words: "No answer.", code: undefined } as const;
  expect(mergingFollowed(answered(pressed, lost), landed)).toEqual(mergingUnedited("o1:a1"));
  expect(answered(mergingFollowed(pressed, landed), lost)).toEqual(mergingUnedited("o1:a1"));
});
