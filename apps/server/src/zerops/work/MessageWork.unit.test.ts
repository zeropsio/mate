import { expect, it } from "@effect/vitest";
import type { MateMessage } from "@t3tools/contracts";

import { toldOf } from "./MessageWork.ts";

const message = (kind: "ask" | "answer" | "follow-up") =>
  ({
    id: "m-1",
    chainId: "m-1",
    kind,
    hop: 1,
    from: { projectId: "p-b", projectName: "Notes", mateName: "Bee" },
    words: "Done, the new heading is on the Draft.",
    sentAt: "2026-12-21T10:00:00.000Z",
  }) satisfies MateMessage;

const OWNER = "u-ana";

// witness: apps/server/src/zerops/work/MessageWork.ts | end your answer with its preview address → end your answer
it("WM-PREVIEW-ASK: a Mate asked by another ends its answer with its Draft's preview address", () => {
  expect(toldOf(message("ask"), OWNER)).toContain("end your answer with its preview address");
});

// witness: apps/server/src/zerops/work/MessageWork.ts | give it to your owner as a link → give it to your owner
it("WM-PREVIEW-LINK: an answer's or follow-up's preview address goes on to the owner as a link", () => {
  for (const kind of ["answer", "follow-up"] as const)
    expect(toldOf(message(kind), OWNER)).toContain("give it to your owner as a link");
});

// witness: apps/server/src/zerops/work/MessageWork.ts | : by === ownerUserId → : by !== undefined
it("WM-APPROVER: An approved ask tells the asked Mate who approved it: its owner, or another person by their Zerops user id, or a person where HQ names none; breaks: a colleague's approval reads as the owner's", () => {
  const approved = (by?: string) =>
    toldOf(
      { ...message("ask"), approval: { id: "op-1", ...(by === undefined ? {} : { by }) } },
      OWNER,
    );
  expect(approved(OWNER)).toContain("Your owner approved sending this message.");
  expect(approved("u-bob")).toContain(
    "A person other than your owner (Zerops user u-bob) approved sending this message.",
  );
  expect(approved()).toContain("A person approved sending this message.");
  expect(approved("u-bob")).not.toContain("Your owner approved");
});

// witness: apps/server/src/zerops/work/MessageWork.ts | || message.fromOwner === ownerUserId → || true
it("WM-ASKER-OWNER: An ask is another Mate of the owner's only where HQ names this Mate's owner as the asker's when it was sent; breaks: an ask sent before a handover reads as the new owner's own Mate", () => {
  expect(toldOf({ ...message("ask"), fromOwner: OWNER }, OWNER)).toContain(
    'Bee (the Mate of the project "Notes"), another Mate of your owner, sends you this message:',
  );
  expect(toldOf({ ...message("ask"), fromOwner: "u-bob" }, OWNER)).toContain(
    "a Mate another person owned when it sent this (Zerops user u-bob), sends you this message:",
  );
});
