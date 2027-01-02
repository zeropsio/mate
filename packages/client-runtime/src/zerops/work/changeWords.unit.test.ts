import { expect, it } from "vite-plus/test";
import { wordsOfChange } from "../changeWords.ts";

import { handDraft, handOffers, now } from "@t3tools/shared/__fixtures__/changeOffers";
import { changeReviewActions } from "../changeAct.ts";
import { changeReviewLook } from "../draftLook.ts";
const subject = { appId: "app", mateId: "m", link: "link", number: 2 };
const context = { reader: "a", mate: "Mate", person: (id: string) => id, now: 0, subject };
const acts = ["accept", "accept-merge", "force-merge", "send-back"] as const;
const said = handOffers(...acts);
const seen = "2026-12-30T12:00:00Z";

// witness: packages/client-runtime/src/zerops/changeWords.ts | || act === "force-merge" → || act === "merge"
it("WSA-ACCEPTHOLD: An observed active Mate dims every Accept route with its reason.", () => {
  for (const [at, line] of [
    ["changing", "Mate is changing it. Accept it when it stops."],
    ["holds", "Waits for Mate. It is on other work here."],
    ["paused", "Mate waits for its usage limit to end."],
    ["asking", "Mate asks you."],
  ] as const) {
    const mateWork = { at, seen, asks: "a" };
    const change = { ...handDraft, said, mateWork, may: acts };
    const actions = changeReviewActions(change, changeReviewLook(change, undefined), context);
    expect(actions.map((action) => ("held" in action ? action.held : action.press))).toEqual([
      line,
      line,
      line,
      "send-back",
    ]);
    const reading = wordsOfChange({ said, mateWork }, context);
    expect(reading?.now.line).toBe(line);
    expect(reading?.seat).toBe("accept");
    expect(reading?.may).toEqual([
      ...acts.slice(0, 3).map((act) => ({ act, not: "mate-works", line })),
      said.may[3],
    ]);
  }
  const blocked = {
    ...said,
    now: { ...now, word: "github-off" },
    facts: { side: "change", repos: ["api"] },
    beside: now,
    besideFacts: said.facts,
    seat: null,
  };
  const stopped = { ...said, now: { ...now, word: "ready-stopped" } };
  for (const [view, at, cause] of [
    [blocked, "changing", "is changing it"],
    [stopped, "paused", "usage limit"],
  ] as const) {
    const reading = wordsOfChange({ said: view, mateWork: { at, seen } }, context);
    expect
      .soft(reading?.may, at)
      .toEqual([
        ...acts
          .slice(0, 3)
          .map((act) => ({ act, not: "mate-works", line: expect.stringContaining(cause) })),
        said.may[3],
      ]);
    expect(reading?.now.word).toBe(view.now.word);
  }
  const mateWork = { at: "asking", asks: "b", seen };
  expect(wordsOfChange({ said, mateWork }, context)?.now.line).toBe("Mate asks b.");
  expect(wordsOfChange({ said, mateWork }, { ...context, person: () => undefined })?.now.line).toBe(
    "Mate waits for an answer.",
  );
  const held = { at: "holds", seen };
  expect(
    wordsOfChange(
      { said: { ...said, may: [] }, mateWork: held },
      { ...context, offline: true, time: () => "14:05" },
    )?.now,
  ).toMatchObject({
    line: "Waits for Mate. It is on other work here. Last report 14:05.",
    moving: false,
  });
  const direct = { ...subject, work: { at: "idle", seen: "2026-12-30T12:01:00Z" } };
  expect(wordsOfChange({ said, mateWork }, { ...context, direct })?.may).toEqual(said.may);
  for (const other of [{ appId: "other" }, { link: "other" }, { mateId: "other" }, { number: 3 }]) {
    expect(
      wordsOfChange({ said, mateWork }, { ...context, direct: { ...direct, ...other } })?.now.line,
    ).toBe("Mate asks b.");
  }
  expect(wordsOfChange({ said }, context)?.may).toEqual(said.may);
  expect(wordsOfChange({ said, mateWork: { at: "asking", seen } }, context)?.may).toEqual([
    ...acts.slice(0, 3).map((act) => ({
      act,
      not: "mate-works",
      line: "Mate waits for an answer.",
    })),
    said.may[3],
  ]);
});

// witness: packages/client-runtime/src/zerops/changeWords.ts | : { ...so(`${mate} hasn’t finished it yet`), moving: false }; → : so(`${mate} is making it`);
it("WSA-ATWORK: A sentence says a Mate works on a change only while it is known to; breaks: a Draft left unfinished overnight says its Mate is making it", () => {
  const says = (word: string, side: "draft" | "change", at?: string, offline = false) => {
    const reading = wordsOfChange(
      {
        said: { ...said, now: { ...now, word, moving: true }, facts: { side }, may: [] },
        ...(at && { mateWork: { at, seen } }),
      },
      { ...context, offline, time: () => "14:05" },
    );
    return [reading?.now.line, reading?.now.moving, reading?.now.word === word];
  };
  const unfinished = ["Mate hasn’t finished it yet.", false, true];
  expect(says("making", "draft", "changing")).toEqual(["Mate is making it.", true, true]);
  expect(says("making", "draft")).toEqual(unfinished);
  expect(says("making", "draft", "idle")).toEqual(unfinished);
  expect(says("making", "draft", "changing", true)).toEqual(unfinished);
  expect(says("making", "draft", "holds")).toEqual([
    "Waits for Mate. It is on other work here.",
    false,
    true,
  ]);
  for (const [word, doing, waits] of [
    ["failed-mate", "Mate is fixing it.", "Waits for Mate to fix it."],
    ["github-ahead-mate", "Mate takes in a push.", "Waits for Mate to take in a push."],
  ] as const) {
    expect(says(word, "change", "changing")[0]).toContain(doing);
    expect(says(word, "change")[0]).toContain(doing);
    expect(says(word, "change", "idle")[0]).toContain(waits);
    expect(says(word, "change", "idle")[1]).toBe(false);
  }
});

// witness: packages/client-runtime/src/zerops/changeWords.ts | atIt === true && → false &&
it("WSA-ASKEDFIX: A failure handed to people reads as its Mate's repair while the Mate is seen at it again, and as people's once it stops; breaks: asked to fix it, the card still offers the same black press while its steps say the Mate works", () => {
  const says = (word: string, side: "draft" | "change", at: string, offline = false) => {
    const reading = wordsOfChange(
      {
        said: {
          ...handOffers("send-back"),
          now: { ...now, word, tone: "danger", moving: false },
          facts: { side },
        },
        next: { who: ["a"], move: "review", why: "checks_failed" },
        mateWork: { at, seen },
      },
      { ...context, offline, time: () => "14:05" },
    );
    return [reading?.now.word, reading?.now.tone, reading?.now.moving, reading?.next?.who];
  };
  for (const [people, mate, side] of [
    ["failed-people", "failed-mate", "draft"],
    ["recheck-failed-people", "recheck-failed-mate", "change"],
    ["clash-people", "clash-mate", "draft"],
    ["clash-handed", "clash-mate", "change"],
    ["github-checks-people", "github-checks-mate", "change"],
  ] as const) {
    expect.soft(says(people, side, "changing")).toEqual([mate, "info", true, "mate"]);
    expect.soft(says(people, side, "idle")).toEqual([people, "danger", false, ["a"]]);
    expect.soft(says(people, side, "changing", true)).toEqual([people, "danger", false, ["a"]]);
  }
});
