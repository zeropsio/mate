import { expect, it } from "vite-plus/test";

import {
  AHEAD_AGAIN_AFTER_MS,
  likelyConversations,
  likelyKept,
  makeConversationsAhead,
  type AheadConversation,
} from "./conversationsAhead.logic";

const mate = (key: string, more: Partial<AheadConversation> = {}): AheadConversation => ({
  key,
  projectId: key,
  mine: false,
  waits: false,
  said: "",
  ...more,
});

/** The reader over a hand clock: which reads began, and the end of the one under way. */
const rig = () => {
  let now = 0;
  const held = new Set<string>();
  const began: string[] = [];
  const stopped: string[] = [];
  let finish: (brought: boolean) => void = () => undefined;
  const ahead = makeConversationsAhead({
    now: () => now,
    held: (key) => held.has(key),
    read: (key) => {
      began.push(key);
      return {
        done: new Promise<boolean>((resolve) => {
          finish = (brought) => {
            if (brought) held.add(key);
            resolve(brought);
          };
        }),
        stop: () => void stopped.push(key),
      };
    },
  });
  return {
    ahead,
    began,
    stopped,
    pass: (ms: number) => void (now += ms),
    finish: async (brought = true) => {
      finish(brought);
      await Promise.resolve();
      await Promise.resolve();
    },
  };
};

// witness: apps/web/src/zerops/conversationsAhead.logic.ts | (a, b) => Number(b.waits) - Number(a.waits) || place(a.projectId) - place(b.projectId), → (a, b) => place(a.projectId) - place(b.projectId),
it("CDS-AHEADWHICH: The conversations read ahead are the few that wait on the person, then those opened last, then their other Mates, never a colleague's they do not open; breaks: a morning with a hundred Mates reads the wrong ones, or all", () => {
  const mates = [
    mate("colleague"),
    mate("mine", { mine: true }),
    mate("lately"),
    mate("last"),
    mate("answered", { mine: true, waits: true }),
  ];
  expect(likelyConversations(mates, ["last", "lately"]).map(({ key }) => key)).toEqual([
    "answered",
    "last",
    "lately",
  ]);
});

// witness: apps/web/src/zerops/conversationsAhead.logic.ts | if (closed || current !== null) return; → if (closed) return;
it("CDS-AHEADONE: Conversations are read ahead one at a time and only on a quiet page, one rested on before the others; breaks: reading ahead slows the page the person is on", async () => {
  const { ahead, began, stopped, finish } = rig();
  const likely = [mate("ada"), mate("bea")];
  ahead.see(likely, false);
  expect(began).toEqual([]);
  ahead.see(likely, true);
  ahead.see(likely, true);
  expect(began).toEqual(["ada"]);
  ahead.intend("opal");
  expect([began, stopped]).toEqual([["ada", "opal"], ["ada"]]);
  await finish();
  expect(began).toEqual(["ada", "opal", "ada"]);
});

// witness: apps/web/src/zerops/conversationsAhead.logic.ts | return before.said !== said && since >= AHEAD_AGAIN_AFTER_MS; → return since >= AHEAD_AGAIN_AFTER_MS;
it("CDS-AHEADAGAIN: A conversation read ahead is read again only once its Mate says something new, and no sooner than its wait; breaks: every open tab asks HQ and each Mate again and again", async () => {
  const { ahead, began, pass, finish } = rig();
  ahead.see([mate("ada")], true);
  await finish();
  pass(AHEAD_AGAIN_AFTER_MS);
  ahead.see([mate("ada")], true);
  expect(began).toEqual(["ada"]);
  ahead.see([mate("ada", { said: "Done" })], true);
  expect(began).toEqual(["ada", "ada"]);
  await finish();
  ahead.see([mate("ada", { said: "Done, twice" })], true);
  expect(began).toEqual(["ada", "ada"]);
});

// witness: apps/web/src/zerops/conversationsAhead.logic.ts | const still = kept.filter(({ key }) => mates.some((mate) => mate.key === key)); → const still: AheadConversation[] = [];
it("CDS-LIKELYKEPT: Usage keeps the Mates it reads limits from while they may be opened, and only a freed place goes to the next likely one; breaks: a card's Mate is let go, and its connection made anew, whenever another Mate asks something", () => {
  const mates = [mate("ada"), mate("bea"), mate("cid"), mate("dan", { waits: true })];
  const opened = ["ada", "bea", "cid", "dan"];
  const kept = likelyKept([mate("ada"), mate("bea"), mate("cid")], mates, opened);
  expect(kept.map(({ key }) => key)).toEqual(["ada", "bea", "cid"]);
  const asleep = mates.filter(({ key }) => key !== "bea");
  expect(likelyKept(kept, asleep, opened).map(({ key }) => key)).toEqual(["ada", "cid", "dan"]);
});
