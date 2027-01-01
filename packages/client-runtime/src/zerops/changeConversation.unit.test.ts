import { HqChangeComment } from "@t3tools/shared/hqChanges";
import * as Schema from "effect/Schema";
import { expect, it } from "vite-plus/test";

import { conversationRows } from "./changeConversation.ts";
import { discussionLiterals as D } from "./standingLiterals.ts";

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

// witness: packages/client-runtime/src/zerops/changeConversation.ts | mate: mateName(told.mateProjectId) → mate: by
it("ZV349: A comment names the Mate HQ told, even if the change moves to a different Mate; breaks: the fold credits the wrong handoff.", () => {
  const comment = decodeComment(D.toldComment);
  const rows = conversationRows([comment], names);
  expect(rows[0]).toMatchObject({ by: "Sam R.", told: { mate: "Wren" } });
});

// witness: packages/client-runtime/src/zerops/changeConversation.ts | told === undefined ? {} : { told: { mate: mateName(told.mateProjectId) } } → told === undefined && authorUserId === null ? {} : { told: { mate: mateName(told?.mateProjectId ?? "") } }
it("ZV350: A colleague's comment without a handoff has no told Mate; breaks: the fold claims delivery before HQ hands over the words.", () => {
  const rows = conversationRows([D.pendingComment], names);
  expect(rows[0]?.told).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/changeConversation.ts | ? mateName(authorMateProjectId) → ? "Mate"
it("ZV351: A Mate reply is credited to that Mate without a handoff; breaks: the Mate's own speech is presented as a message sent to it.", () => {
  const rows = conversationRows([D.mateReply], names);
  expect(rows[0]?.by).toBe("Wren");
  expect(rows[0]?.told).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/changeConversation.ts | return comments.map → return comments.filter((comment) => comment.authorMateProjectId === null).map
it("ZV355: Authors and colleagues read the same HQ conversation in order, including the Mate's reply; breaks: a colleague cannot read the response to their comment.", () => {
  const rows = conversationRows(D.comments, names);
  expect(rows.map((row) => row.comment)).toEqual(D.comments);
});

// witness: packages/client-runtime/src/zerops/changeConversation.ts | return `${mate} wasn't told: its task was stopped`; → return `${mate} was told`;
it("ZV-UNTOLD: A comment its Mate's agent does not have says so and why, never that it was told; breaks: a person waits for an answer to words that reached nobody.", () => {
  const wordsOf = (because: string) => {
    const comment = decodeComment({
      ...D.untoldComment,
      untold: { mateProjectId: "wren", because },
    });
    const [row] = conversationRows([comment], names);
    expect(row?.told).toBeUndefined();
    return row?.untold;
  };
  expect(wordsOf("stopped")).toBe("Wren wasn't told: its task was stopped");
  expect(wordsOf("queued")).toBe("Wren wasn't told yet: the task is back in line");
  expect(wordsOf("elsewhere")).toBe("Wren wasn't told: someone else has the task");
  expect(wordsOf("no-task")).toBe("Wren wasn't told: it has no task here");
  expect(wordsOf("refused")).toBe("Wren couldn't take this");
  // A reason a later HQ adds.
  expect(wordsOf("asleep")).toBe("Wren wasn't told");
});
