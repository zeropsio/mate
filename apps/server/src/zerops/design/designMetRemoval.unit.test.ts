import * as NodeServices from "@effect/platform-node/NodeServices";
import type { OpStep } from "@t3tools/shared/design/ops";
import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";

import { EMPTY_RECORD, type DesignRecord, makeDesignRecords } from "./designRecord.ts";
import { keptName, metRemoval } from "./designSteps.ts";

const PAGE = "<!doctype html>\n<html><body><p>Our plans</p></body></html>\n";
const ANA = { kind: "person" as const, id: "u-ana", name: "Ana" };
const MIRA = { kind: "mate" as const, id: "id-Mira", name: "Mira" };

/**
 * Juno's agent (c1) wrote plans.html whole, taken here at `wrote` as its step 27 on the page it
 * held; a removal of the page (`drop`) by Mira's agent or Ana, numbered `clock`, taken in here at
 * `heard`; optionally a page made at that name after it.
 */
const world = (drop: {
  readonly clock: number;
  readonly heard: number;
  readonly by?: typeof ANA | typeof MIRA;
  readonly remade?: true;
}): Pick<DesignRecord, "log" | "theirs" | "mine" | "folder" | "copies"> => {
  const step = (seat: string, clock: number, ops: OpStep["ops"]): OpStep => ({
    seat,
    clock,
    file: "plans.html",
    ops,
  });
  return {
    ...EMPTY_RECORD,
    log: [
      { step: step("git-1", 1, [{ op: "make", file: "plans.html", text: PAGE }]), at: 0 },
      {
        step: step("id-Juno", 27, [
          { op: "text", id: "c:1:1", from: "Our plans", to: "Plans of mine" },
        ]),
        at: 100,
        conversation: "c1",
      },
      {
        step: step("id-Mira", drop.clock, [{ op: "drop", file: "plans.html", was: PAGE }]),
        at: drop.heard,
        by: drop.by ?? MIRA,
      },
      ...(drop.remade === true
        ? [
            {
              step: step("id-Mira", 40, [{ op: "make", file: "plans.html", text: "<p>new</p>" }]),
              at: 300,
              by: MIRA,
            },
          ]
        : []),
    ],
    folder: drop.remade === true ? { "plans.html": { id: "new", ids: [] } } : {},
    copies: {
      c1: {
        files: { "plans.html": { id: "w", ids: [] } },
        read: { "plans.html": { id: "w", ids: [] } },
        readAt: {},
        at: 20,
        named: 0,
      },
    },
  };
};
const held = new Map([["plans.html", "w"]]);

// witness: apps/server/src/zerops/design/designSteps.ts |       return free && drop.step.clock < own.step.clock && (drop.at ?? 0) > (own.at ?? Infinity) → return free && drop.step.clock < own.step.clock
it("DG-METREMOVAL: Juno's agent's whole write of plans.html, taken while the page still stood here, met Mira's agent's or Ana's removal numbered before it that came in only afterwards: its copy's page is taken again at the next put-in, also with the name taken by a page made since; never for a removal that came in before the write was taken, one numbered after it (a page written long ago taken away), or once the copy no longer holds that write; breaks: the agent's page goes into no save and is lost without a word, or a page lawfully taken away comes back", () => {
  const met = (record: ReturnType<typeof world>, files = held) => [
    ...metRemoval(record, "c1", files),
  ];
  assert.deepStrictEqual(
    [
      met(world({ clock: 25, heard: 200 })),
      met(world({ clock: 25, heard: 200, by: ANA })),
      met(world({ clock: 25, heard: 200, remade: true })),
      met(world({ clock: 25, heard: 50 })),
      met(world({ clock: 30, heard: 200 })),
      met(world({ clock: 25, heard: 200 }), new Map([["plans.html", "other"]])),
      met(world({ clock: 25, heard: 200 }), new Map()),
    ],
    [["plans.html"], ["plans.html"], ["plans.html"], [], [], [], []],
  );
});

// witness: apps/server/src/zerops/design/designSteps.ts |   return !isDesignTextFile(key) && held(key) ? key : null; →   return !isDesignTextFile(key) ? key : null;
it("DG-KEPTNAME: A word kept for an agent is said by the name its page has now, a picture by its own name where its copy holds it, and a key of a page that is gone by no name at all; breaks: the agent reads “git-161f19610a1b:1:6aab9a367c1d did not go in”", () => {
  const pages = [["home.html", "id-Juno:4:aaaa"]] as const;
  const copy = new Set(["assets/logo.png"]);
  const name = (key: string) => keptName(key, pages, (file) => copy.has(file));
  assert.deepStrictEqual(
    [
      name("id-Juno:4:aaaa"),
      name("assets/logo.png"),
      name("git-161f19610a1b:1:6aab9a367c1d"),
      name("assets/gone.png"),
    ],
    ["home.html", "assets/logo.png", null, null],
  );
});

// witness: apps/server/src/zerops/design/designSteps.ts |       if (one.id === null || held.get(file) !== one.id || copy.read[file]?.id !== one.id) return []; →       return [];
it.effect(
  "DG-METREMOVALRESTART: Juno's Mate stops after it heard Mira's agent's removal that its agent's whole write of plans.html met, and before the put-in that takes the write again; started again, its record as kept on disk still says that write met the removal, and nothing at the start gives the copy the design before it is asked; breaks: a release's restart in the middle of an agent's turn leaves its page in no save and in no copy, said to nobody",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const state = yield* fs.makeTempDirectoryScoped();
      const kept = { ...EMPTY_RECORD, ...world({ clock: 25, heard: 200 }) } as DesignRecord;
      yield* (yield* makeDesignRecords(state)).write("shop", kept);
      const read = yield* (yield* makeDesignRecords(state)).read("shop");
      assert.strictEqual(read._tag, "record");
      if (read._tag !== "record") return;
      assert.deepStrictEqual([...metRemoval(read.record, "c1", held)], ["plans.html"]);
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);
