import { HqChangeComment } from "@t3tools/shared/hqChanges";
import * as Schema from "effect/Schema";
import { expect, it } from "vite-plus/test";

import { conversationRows } from "./changeConversation.ts";
import { discussionLiterals as D, taskStandingLiterals as T } from "./standingLiterals.ts";

const decodeComment = Schema.decodeUnknownSync(HqChangeComment);

const names = {
  nameOf: (id: string) =>
    new Map([
      ["dana", "Dana"],
      ["sam", "Sam R."],
    ]).get(id),
  mateNameOf: (id: string) =>
    new Map([
      ["wren", "Wren"],
      ["pax", "Pax"],
    ]).get(id),
};

// witness: packages/client-runtime/src/zerops/changeConversation.ts | mate: mateName(told.mateProjectId) → mate: mateName(change.mateProjectId)
it("ZV349: A comment names the Mate HQ told, even if the change moves to a different Mate; breaks: the fold credits the wrong handoff.", () => {
  const comment = decodeComment(D.toldComment);
  for (const userId of ["dana", "sam"]) {
    const { rows } = conversationRows(
      [comment],
      { ...names, userId },
      { ...D.change, mateProjectId: "pax" },
    );
    expect(rows[0]).toMatchObject({ by: "Sam R.", told: { mate: "Wren" } });
  }
});

// witness: packages/client-runtime/src/zerops/changeConversation.ts | told === undefined ? {} : { told: { mate: mateName(told.mateProjectId) } } → told === undefined && authorUserId === null ? {} : { told: { mate: mateName(told?.mateProjectId ?? change.mateProjectId) } }
it("ZV350: A colleague's comment without a handoff has no told Mate; breaks: the fold claims delivery before HQ hands over the words.", () => {
  const { rows } = conversationRows([D.pendingComment], { ...names, userId: "dana" }, D.change);
  expect(rows[0]?.told).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/changeConversation.ts | told === undefined ? {} : { told: { mate: mateName(told.mateProjectId) } } → told === undefined && authorMateProjectId === null ? {} : { told: { mate: mateName(told?.mateProjectId ?? change.mateProjectId) } }
it("ZV351: A Mate reply is credited to that Mate without a handoff; breaks: the Mate's own speech is presented as a message sent to it.", () => {
  const { rows } = conversationRows([D.mateReply], { ...names, userId: "sam" }, D.change);
  expect(rows[0]?.by).toBe("Wren");
  expect(rows[0]?.told).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/changeConversation.ts | authorUserId == null || authorUserId === reader.userId → authorUserId == null || authorUserId !== reader.userId
it("ZV352: A colleague's comment field names the author and the Mate; breaks: the comment leaves the colleague unaware that the author reads it.", () => {
  expect(conversationRows([], { ...names, userId: "sam" }, D.change).field.to).toEqual([
    "Dana",
    "Wren",
  ]);
});

// witness: packages/client-runtime/src/zerops/changeConversation.ts | authorUserId === reader.userId → authorUserId === undefined
it("ZV353: The author addresses their Mate; breaks: the comment field says the author is writing to themselves.", () => {
  expect(conversationRows([], { ...names, userId: "dana" }, D.change).field.to).toEqual(["Wren"]);
});

// witness: packages/client-runtime/src/zerops/changeConversation.ts | authorUserId == null || authorUserId === reader.userId → authorUserId === reader.userId
it("ZV354: An automated Mate's comment field names that Mate alone; breaks: the field adds a person to a change with no human author.", () => {
  expect(conversationRows([], { ...names, userId: "sam" }, T.mergeableMerger).field.to).toEqual([
    "Pax",
  ]);
});

// witness: packages/client-runtime/src/zerops/changeConversation.ts | const rows = comments.map → const rows = comments.filter((comment) => reader.userId === change.authorUserId || comment.authorMateProjectId === null).map
it("ZV355: Authors and colleagues read the same HQ conversation in order, including the Mate's reply; breaks: a colleague cannot read the response to their comment.", () => {
  for (const userId of ["dana", "sam"]) {
    const { rows } = conversationRows(D.comments, { ...names, userId }, D.change);
    expect(rows.map((row) => row.comment)).toEqual(D.comments);
  }
});
