import { expect, it } from "vite-plus/test";

import {
  boardHeadingsOf,
  boardHeadingView,
  headingAcceptOf,
  type HeadingFacts,
} from "./work/boardHeadings.ts";

const facts = (fields: Partial<HeadingFacts>): HeadingFacts => ({
  queued: 0,
  progress: 0,
  changes: {},
  automated: [],
  own: [],
  creditOut: false,
  signedOut: [],
  topFor: null,
  accepts: {},
  ...fields,
});
const ADD = { addMates: true };
const NO_ADD = { addMates: false };
const words = (fields: Partial<HeadingFacts>, offers = NO_ADD) =>
  Object.fromEntries(
    Object.entries(boardHeadingsOf(facts(fields))).map(([lane, heading]) => [
      lane,
      boardHeadingView(heading, offers).words,
    ]),
  );

// witness: packages/client-runtime/src/data/projections/work/boardHeadings.ts |             : `${either(heading.takers)} takes the top one next`, →             : `${heading.takers[0] ?? ""} takes the top one next`,
it("PJ351: The Backlog's heading says who takes its top task next: its automated Mates by name, that nobody takes them by themselves where it has none (with Add an automated Mate for who may add one), and that they wait for credit while the organization is out of it; breaks: a queued task reads as taken in turn while no Mate will take it, or one of two Mates is left out", () => {
  expect(words({ queued: 2, automated: ["Ines", "Raya"] }).queued).toBe(
    "Ines or Raya takes the top one next",
  );
  expect(words({ queued: 1, automated: ["Hana"] }).queued).toBe("Hana takes the top one next");
  expect(words({ queued: 1, automated: ["Hana"], creditOut: true }).queued).toBe(
    "waits until there is credit again",
  );
  const [none] = Object.values(boardHeadingsOf(facts({ queued: 3, own: ["Kai"] })));
  if (none === undefined) throw new Error("no heading");
  expect(boardHeadingView(none, ADD)).toMatchObject({
    words: "Nobody takes these by themselves",
    press: { act: "addMates", label: "Add an automated Mate" },
  });
  expect(boardHeadingView(none, NO_ADD).press).toBeNull();
  expect(words({ automated: ["Hana"] }).queued).toBeUndefined();
});

// witness: packages/client-runtime/src/data/projections/work/boardHeadings.ts |       if (heading.named !== null) →       if (heading.named === "")
it("PJ366: A Backlog whose top task is named for one Mate says that Mate takes it next, the automated Mates only where the top task is any Mate's; breaks: the Backlog says Auto takes the top one next while its top task waits for p2-git alone", () => {
  expect(words({ queued: 2, automated: ["Auto"], topFor: "p2-git" }).queued).toBe(
    "p2-git takes it next",
  );
  expect(words({ queued: 1, own: ["Kai"], topFor: "Kai" }).queued).toBe("Kai takes it next");
  expect(words({ queued: 1, automated: ["Auto"], topFor: "Kai", creditOut: true }).queued).toBe(
    "waits until there is credit again",
  );
  expect(words({ queued: 1, automated: ["Auto"] }).queued).toBe("Auto takes the top one next");
});

// witness: packages/client-runtime/src/data/projections/work/boardHeadings.ts |   if (facts.progress === 0 && !facts.creditOut && mates.length > 0) →   if (facts.progress === 0 && mates.length > 0)
it("PJ352: In progress with nothing in it stands with its Mates free, the automated ones where the application has them, else the reader's own, and not while the organization is out of credit or anything is in progress; breaks: the Board hides that a Mate is free to take work, or says it is free while Zerops has stopped it", () => {
  const free = boardHeadingsOf(facts({ automated: ["Ines", "Raya"], own: ["Kai"] })).progress;
  if (free === undefined) throw new Error("no heading");
  expect(boardHeadingView(free, NO_ADD)).toEqual({
    words: "nothing · Ines and Raya are free",
    tone: "neutral",
    press: null,
    standsEmpty: true,
  });
  expect(words({ own: ["Kai"] }).progress).toBe("nothing · Kai is free");
  expect(words({ own: ["Kai"], progress: 1 }).progress).toBeUndefined();
  expect(words({ automated: ["Hana"], creditOut: true }).progress).toBeUndefined();
  expect(words({}).progress).toBeUndefined();
});

// witness: packages/client-runtime/src/data/projections/work/boardHeadings.ts |       mates: mates.filter((name) => !facts.signedOut.includes(name)), →       mates,
it("PJ365: A Mate in progress's empty heading names is free only while it is signed in; one waiting for its sign-in is said to need it; breaks: the Board says a Mate is free while it can take nothing until someone signs it in", () => {
  expect(words({ automated: ["Yan"], signedOut: ["Yan"] }).progress).toBe(
    "nothing · Yan needs sign-in",
  );
  expect(words({ automated: ["Ines", "Raya"], signedOut: ["Raya"] }).progress).toBe(
    "nothing · Ines is free · Raya needs sign-in",
  );
});

// witness: packages/client-runtime/src/data/projections/work/boardHeadings.ts |       headings[lane] = { h: "blocked" }; →       headings.progress = { h: "blocked" };
it("PJ353: A phase holding a change GitHub's lost connection holds says once, in its heading and in the failed ink, that it cannot merge until GitHub is reconnected, and a phase holding none says nothing of it; breaks: In review gives no sign why its changes stand still, or another phase claims the blocker", () => {
  const headings = boardHeadingsOf(
    facts({
      progress: 1,
      changes: { review: [{ s: "blocked" }], progress: [{ s: "working" }] },
    }),
  );
  expect(headings.progress).toBeUndefined();
  if (headings.review === undefined) throw new Error("no heading");
  expect(boardHeadingView(headings.review, NO_ADD)).toMatchObject({
    words: "Can't merge until GitHub is reconnected",
    tone: "danger",
  });
});

// witness: packages/client-runtime/src/data/projections/work/boardHeadings.ts |     if (accepts.length >= 2) headings[lane] = { h: "allOnYou", accepts }; →     if (accepts.length >= 1) headings[lane] = { h: "allOnYou", accepts };
it("PJ357: Where two or more Drafts of a phase wait on the reader's Accept, its heading offers Accept all N…, each Accept pinned to the revision HQ holds ready and to HQ's first Accept (with merge where HQ puts that first), and a change HQ offers no Accept or no ready revision is not among them; breaks: one Draft's Accept is offered twice over, the press accepts text HQ no longer holds, or merges where HQ offered Accept alone", () => {
  const draft = (number: number, may: ReadonlyArray<"accept" | "accept-merge" | "merge">) =>
    headingAcceptOf("app", {
      may,
      revision: { head: `h${String(number)}`, text: `text ${String(number)}`, state: "ready" },
      repository: "shop",
      number,
      title: `Draft ${String(number)}`,
    });
  const merges = draft(12, ["accept-merge", "accept"]);
  const accepts = draft(14, ["accept"]);
  expect(merges).toEqual({
    number: "#12",
    title: "Draft 12",
    link: { appId: "app", repo: "shop", number: 12 },
    expectedHead: "h12",
    expectedText: "text 12",
    wish: "merge",
  });
  expect(accepts?.wish).toBe("change");
  expect(draft(15, ["merge"])).toBeNull();
  expect(
    headingAcceptOf("app", {
      may: ["accept"],
      revision: { head: "h16", text: "", state: "working" },
      repository: "shop",
      number: 16,
      title: "Draft 16",
    }),
  ).toBeNull();
  if (merges === null || accepts === null) throw new Error("no accept");
  const all = boardHeadingsOf(facts({ progress: 2, accepts: { progress: [merges, accepts] } }));
  if (all.progress === undefined) throw new Error("no heading");
  expect(boardHeadingView(all.progress, NO_ADD)).toEqual({
    words: null,
    tone: "neutral",
    press: { act: "acceptAll", label: "Accept all 2…", accepts: [merges, accepts] },
    standsEmpty: false,
  });
  expect(
    boardHeadingsOf(facts({ progress: 1, accepts: { progress: [accepts] } })).progress,
  ).toBeUndefined();
  expect(
    boardHeadingsOf(
      facts({
        progress: 2,
        changes: { review: [{ s: "blocked" }] },
        accepts: { review: [merges, accepts] },
      }),
    ).review,
  ).toEqual({ h: "blocked" });
});
