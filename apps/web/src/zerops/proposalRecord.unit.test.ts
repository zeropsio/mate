import type { PlatformSignal } from "@t3tools/client-runtime/zerops/knowledge";
import type { HqProposalDecision } from "@t3tools/client-runtime/zerops/hq";
import { expect, it } from "vite-plus/test";

import { makeProposalRecord } from "./proposalRecord";

const DONE: HqProposalDecision = {
  id: "mcp-flora",
  projectId: "p-1",
  decision: "approved",
  outcome: "done",
  words: null,
  by: "u-1",
  at: "2026-12-17T02:49:53.830Z",
  operation: null,
};

/** HQ's read: it does not answer the first `misses` calls, then answers `records`. */
const hqThatMisses = (misses: number, records: ReadonlyArray<HqProposalDecision>) => {
  const asked: string[][] = [];
  return {
    asked,
    at: {
      read: async (ids: ReadonlyArray<string>) => {
        asked.push([...ids]);
        if (asked.length <= misses) throw new Error("HQ did not answer");
        return records.filter((record) => ids.includes(record.id));
      },
      decide: async () => DONE,
      approve: async () => undefined,
    },
  };
};

/** The tab's signals, told by hand: `tell` reaches every listener heard now. */
const tab = () => {
  const hearing = new Set<(signal: PlatformSignal) => void>();
  return {
    listen: (hear: (signal: PlatformSignal) => void) => {
      hearing.add(hear);
      return () => {
        hearing.delete(hear);
      };
    },
    tell: (signal: PlatformSignal) => {
      for (const hear of hearing) hear(signal);
    },
  };
};

const entryOf = (record: ReturnType<typeof makeProposalRecord>, id: string) => {
  const { known, unread, decision } = record.entry(id);
  return { known, unread, state: decision?.state };
};

// witness: apps/web/src/zerops/proposalRecord.ts | if (missed) unread.set(id, batch.at); → if (missed) unread.delete(id);
it("CDS-DECISIONUNREAD: A decision read HQ does not answer leaves its cards unread, not reading, and a card's Try again asks HQ again and draws the decision it then holds; breaks: one unreadable read holds every card of the conversation on Reading what was decided until a reload", async () => {
  const hq = hqThatMisses(1, [DONE]);
  const record = makeProposalRecord(tab().listen);
  await record.read(hq.at, ["mcp-flora", "mcp-other"]);
  const missed = [entryOf(record, "mcp-flora"), entryOf(record, "mcp-other")];
  await record.read(hq.at, ["mcp-flora"]);
  expect({ missed, again: entryOf(record, "mcp-flora"), asked: hq.asked }).toEqual({
    missed: [
      { known: false, unread: true, state: undefined },
      { known: false, unread: true, state: undefined },
    ],
    again: { known: true, unread: false, state: "done" },
    asked: [["mcp-flora", "mcp-other"], ["mcp-flora"]],
  });
});

// witness: apps/web/src/zerops/proposalRecord.ts | if (signal.type !== "wake" || !signal.visible) return; → if (signal.type !== "wake" || signal.visible) return;
it("CDS-DECISIONWAKE: The tab's visible wake asks HQ again every decision it left unread, a hidden wake asks nothing, and once HQ answered a wake asks nothing more; breaks: a card whose read failed while offline stays undecidable after the tab is back online or shown again", async () => {
  const hq = hqThatMisses(1, [DONE]);
  const signals = tab();
  const record = makeProposalRecord(signals.listen);
  await record.read(hq.at, ["mcp-flora"]);
  // A read asked in the same task as a wake goes in the wake's one call: what it shows is what the
  // wake asked.
  signals.tell({ type: "wake", visible: false, cause: "resume" });
  await record.read(hq.at, ["mcp-hidden"]);
  signals.tell({ type: "wake", visible: true, cause: "online" });
  await record.read(hq.at, ["mcp-shown"]);
  const woken = entryOf(record, "mcp-flora");
  signals.tell({ type: "wake", visible: true, cause: "shown" });
  await record.read(hq.at, ["mcp-later"]);
  expect({ woken, asked: hq.asked }).toEqual({
    woken: { known: true, unread: false, state: "done" },
    asked: [["mcp-flora"], ["mcp-hidden"], ["mcp-flora", "mcp-shown"], ["mcp-later"]],
  });
});

// witness: apps/web/src/zerops/proposalRecord.ts | now.state !== "running" || → true ||
it("CDS-DECISIONTAKENBACK: An approval HQ held running and answers no more is dropped at the next read, and its card is undecided again; breaks: an approved value that was never written holds its card on running until a reload", async () => {
  const running: HqProposalDecision = {
    ...DONE,
    outcome: null,
    operation: { id: "op-1", phase: "accepted", ended: null },
  } as never;
  const held = [running];
  const at = { ...hqThatMisses(0, []).at, read: async () => [...held] };
  const record = makeProposalRecord(tab().listen);
  await record.reread(at, "mcp-flora");
  const before = entryOf(record, "mcp-flora");
  held.pop();
  await record.reread(at, "mcp-flora");
  expect([before, entryOf(record, "mcp-flora")]).toEqual([
    { known: true, unread: false, state: "running" },
    { known: true, unread: false, state: undefined },
  ]);
});

// witness: apps/web/src/zerops/proposalRecord.ts | if (again !== null && again.at === at) { → if (false) {
it("CDS-DECISIONHEARD: A decision heard has every undecided card of the conversation read HQ in one call, and the next one heard reads again; breaks: each open card asks HQ apart at every decision, in every open tab", async () => {
  const hq = hqThatMisses(0, [DONE]);
  const record = makeProposalRecord(tab().listen);
  await Promise.all([record.reread(hq.at, "mcp-flora"), record.reread(hq.at, "mcp-other")]);
  await record.reread(hq.at, "mcp-other");
  expect({ flora: entryOf(record, "mcp-flora"), asked: hq.asked }).toEqual({
    flora: { known: true, unread: false, state: "done" },
    asked: [["mcp-flora", "mcp-other"], ["mcp-other"]],
  });
});

// witness: apps/web/src/zerops/proposalRecord.ts | const first = !heardAt.has(id); → const first = true;
it("CDS-DECISIONAWAY: A card that waits reads HQ again when the Mate's decisions moved while it was off the screen, and one that is decided, or heard nothing new, does not; breaks: a colleague's decision made while another conversation was open leaves the card offering Approve", async () => {
  const held: HqProposalDecision[] = [];
  const hq = hqThatMisses(0, held);
  const record = makeProposalRecord(tab().listen);
  await record.read(hq.at, ["mcp-flora"]);
  await record.heard(hq.at, "mcp-flora", "t-1");
  held.push(DONE);
  // Drawn again: nothing heard yet, then the decision that came meanwhile.
  await record.heard(hq.at, "mcp-flora", "t-1");
  const before = entryOf(record, "mcp-flora").state;
  await record.heard(hq.at, "mcp-flora", "t-2");
  const after = entryOf(record, "mcp-flora").state;
  await record.heard(hq.at, "mcp-flora", "t-3");
  expect({ before, after, asked: hq.asked.length }).toEqual({
    before: undefined,
    after: "done",
    asked: 2,
  });
});

// witness: apps/web/src/zerops/proposalRecord.ts | ...ids.map((id) => heard(at, id, decided)) →
it("CDS-DECISIONFOLLOWED: Whatever HQ corrects or takes back after a conversation's one read is what its card shows, drawn before it or first after it; breaks: a card scrolled to later says an approval failed that HQ since corrected, and offers it again", async () => {
  const running = { ...DONE, outcome: null, operation: { id: "op-1" } } as never;
  const failed: HqProposalDecision = { ...DONE, outcome: "failed", words: "No answer yet." };
  const cells = [
    { was: null, now: DONE, shows: "done" },
    { was: running, now: DONE, shows: "done" },
    { was: running, now: failed, shows: "failed" },
    { was: running, now: null, shows: undefined },
    { was: failed, now: DONE, shows: "done" },
    { was: DONE, now: DONE, shows: "done" },
  ] as const;
  for (const drawn of ["before", "after"] as const)
    for (const { was, now, shows } of cells) {
      const held: HqProposalDecision[] = was === null ? [] : [was];
      const hq = hqThatMisses(0, held);
      const record = makeProposalRecord(tab().listen);
      const card = (decided: string) =>
        Promise.all([record.read(hq.at, [DONE.id]), record.heard(hq.at, DONE.id, decided)]);
      await Promise.all([
        drawn === "before" ? card("t-1") : null,
        record.follow(hq.at, [DONE.id, "mcp-other"], "t-1"),
      ]);
      held.splice(0, 1, ...(now === null ? [] : [now]));
      // The Mate's detail moves: the drawn card hears it, and so does the conversation.
      await Promise.all([
        drawn === "before" ? card("t-2") : null,
        record.follow(hq.at, [DONE.id, "mcp-other"], "t-2"),
      ]);
      await card("t-2");
      expect({ drawn, was, shows: entryOf(record, DONE.id).state, asked: hq.asked.length }).toEqual(
        { drawn, was, shows, asked: 2 },
      );
    }
});

// witness: apps/web/src/zerops/proposalRecord.ts | if (answered.has(id)) void reread(at, id); → if (answered.has(id)) continue;
it("CDS-DECISIONMISSED: A decision heard that HQ did not answer is read again when the tab wakes, once; breaks: a phone that lost its connection as a colleague decided offers Approve until the next decision", async () => {
  const held: HqProposalDecision[] = [];
  const hq = hqThatMisses(0, held);
  let down = false;
  const at = {
    ...hq.at,
    read: async (ids: ReadonlyArray<string>) => {
      if (down) throw new Error("HQ did not answer");
      return hq.at.read(ids);
    },
  };
  const signals = tab();
  const record = makeProposalRecord(signals.listen);
  await record.follow(at, [DONE.id], "t-1");
  held.push(DONE);
  down = true;
  await record.follow(at, [DONE.id], "t-2");
  const before = entryOf(record, DONE.id);
  down = false;
  for (const cause of ["online", "shown"] as const) {
    signals.tell({ type: "wake", visible: true, cause });
    // HQ answers at once here, so the read again is over within a few promise turns.
    for (let turn = 0; turn < 20; turn++) await Promise.resolve();
    expect(entryOf(record, DONE.id)).toEqual({ known: true, unread: false, state: "done" });
  }
  expect({ before: before.state, asked: hq.asked.length }).toEqual({ before: undefined, asked: 2 });
});

// witness: apps/web/src/zerops/proposalRecord.ts | done: 3, → done: 2,
it("CDS-DECISIONCORRECTED: When HQ corrects a failed approval to done, the open card shows done without a reload", async () => {
  const held: HqProposalDecision[] = [{ ...DONE, outcome: "failed", words: "No answer yet." }];
  const hq = hqThatMisses(0, held);
  const record = makeProposalRecord(tab().listen);
  await record.read(hq.at, [DONE.id]);
  await record.heard(hq.at, DONE.id, "t-1");
  const before = entryOf(record, DONE.id).state;
  held[0] = DONE;
  await record.heard(hq.at, DONE.id, "t-2");
  expect({ before, after: entryOf(record, DONE.id).state, asked: hq.asked.length }).toEqual({
    before: "failed",
    after: "done",
    asked: 2,
  });
});
