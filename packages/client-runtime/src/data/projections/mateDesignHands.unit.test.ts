import { expect, it } from "vite-plus/test";
import { RunId, type Item } from "@t3tools/contracts";
import {
  callItem,
  engineRow,
  engineRun,
  personItem,
  workItem,
} from "../__fixtures__/mateEngine.ts";
import { engineConversationScopes, engineFactId, engineRowsScope } from "../families/mateEngine.ts";
import { emptyAccount, type AccountState } from "../model.ts";
import { reduceAccount, type AccountInput, type Row } from "../reducer.ts";
import { readsOfState } from "../store.ts";
import { recordedMateFace } from "../../zerops/mateTints.ts";
import { designScreenInCopy, designScreenOf, designWriters } from "../../zerops/designHands.ts";
import { mateDesignHands, turnDesignFolders } from "./mateDesignHands.ts";

const ENV = "env-ada";
const revision = { kind: "mate-conversation", environmentId: ENV, epoch: 1, seq: 1 } as const;
const key = {
  environmentId: ENV,
  path: "app/design/checkout",
  root: "/var/www",
  orgId: null,
  projectId: null,
};

function held(rows: ReadonlyArray<Row>): AccountState {
  const scopes = [
    engineRowsScope(ENV),
    ...Object.values(engineConversationScopes({ environmentId: ENV, conversationId: "mine" })),
    ...Object.values(engineConversationScopes({ environmentId: ENV, conversationId: "crew" })),
  ];
  const inputs: ReadonlyArray<AccountInput> = [
    ...scopes.map((scope): AccountInput => ({
      kind: "stream",
      key: scope,
      now: 0,
      event: { kind: "demand", demanded: true },
    })),
    {
      kind: "delivery",
      via: "mate-direct",
      scopes: scopes.map((scope) => ({ scope, generation: 0 })),
      reset: true,
      partial: true,
      rows,
      removals: [],
    },
  ];
  return inputs.reduce((state, input) => reduceAccount(state, input).state, emptyAccount);
}
const rowOf = (conversationId: string, runId: string, agent?: object): Row => ({
  family: "mateEngineRow",
  id: engineFactId(ENV, conversationId),
  value: {
    ...engineRow(ENV, conversationId, {
      activeRunId: RunId.make(runId),
      state: { kind: "working", since: 0, waitsOnHelpers: false },
      ...(agent === undefined ? {} : { agent: agent as never }),
    }),
    environmentId: ENV,
  },
  revision,
});
const itemRow = (item: ReturnType<typeof callItem>): Row => ({
  family: "mateEngineItem",
  id: engineFactId(ENV, item.id),
  value: { ...item, environmentId: ENV },
  revision,
});
const callOf = (
  runId: string,
  ordinal: number,
  state: "running" | "done",
  path: string,
  helperId?: string,
): Row => {
  const item = callItem(runId, ordinal, {
    step: "edit",
    tool: { name: "Write" },
    state,
    shows: { files: [{ path }] },
    ...(helperId === undefined ? {} : { by: { kind: "helper" as const, helperId } }),
  });
  return {
    family: "mateEngineItem",
    id: engineFactId(ENV, item.id),
    value: { ...item, environmentId: ENV },
    revision,
  };
};

// witness: packages/client-runtime/src/zerops/designHands.ts | for (const item of items.toSorted((a, b) => a.seq - b.seq)) { → for (const item of items.toSorted((a, b) => b.seq - a.seq)) {
it("PJ-DESIGNHANDS: A running turn that wrote the design is one hand resting on the screen it wrote last, writing only while that call runs, a crewmate's under its own name; a write outside the design moves no hand", () => {
  const state = held([
    rowOf("mine", "mine/r/1"),
    rowOf("crew", "crew/r/1", {
      instanceId: "claude",
      driver: "claude",
      model: null,
      profile: { kind: "crewmate", id: "ana", name: "Ana" },
    }),
    callOf("mine/r/1", 1, "running", "/var/www/app/design/checkout/home.html"),
    callOf("mine/r/1", 2, "done", "/var/www/app/design/checkout/cart.html"),
    callOf("mine/r/1", 3, "running", "/var/www/app/src/main.ts"),
    callOf("crew/r/1", 1, "running", "app/design/checkout/parts/button.html"),
  ]);
  const hands = mateDesignHands.derive(readsOfState(state), key);
  expect(hands.map(({ name, screen, writing }) => ({ name, screen, writing }))).toEqual([
    { name: "Your Mate", screen: "cart.html", writing: false },
    { name: "Ana", screen: "parts/button.html", writing: true },
  ]);
});

// witness: packages/client-runtime/src/zerops/designHands.ts | copy: !own, → copy: false,
it("PJ-DESIGNCOPY: A call writing the same design in another copy of the code shows as a hand on that screen, marked as in another copy; another design's file shows none", () => {
  const state = held([
    rowOf("crew", "crew/r/1", {
      instanceId: "claude",
      driver: "claude",
      model: null,
      profile: { kind: "crewmate", id: "ana", name: "Ana" },
    }),
    callOf("crew/r/1", 1, "running", "/var/www/.crew/ana-1/app/design/onboarding/home.html"),
    callOf("crew/r/1", 2, "running", "/var/www/.crew/ana-1/app/design/checkout/cart.html"),
  ]);
  const hands = mateDesignHands.derive(readsOfState(state), key);
  expect(hands.map(({ name, screen, copy }) => ({ name, screen, copy }))).toEqual([
    { name: "Ana", screen: "cart.html", copy: true },
  ]);
  expect(designScreenOf("/var/www/app/design/checkout/home.html", key.path, key.root)).toBe(
    "home.html",
  );
  expect(designScreenInCopy("design/checkout/home.html", key.path)).toBe("home.html");
});

// witness: packages/client-runtime/src/data/projections/mateDesignHands.ts | : handNameIn(helper.words, path), → : name,
it("PJ-DESIGNSUBAGENT: A subagent's open call shows as a hand of its own on the screen it writes, named by what it was started for, in a tint other than its Mate's", () => {
  const state = held([
    rowOf("mine", "mine/r/1"),
    itemRow(workItem("mine/r/1", 1, { work: "w-2", title: "Home · Centred story" })),
    itemRow(workItem("mine/r/1", 2, { work: "w-3", title: "Home · Shelf first" })),
    callOf("mine/r/1", 3, "running", "/var/www/app/design/checkout/home.v2.html", "w-2"),
    callOf("mine/r/1", 4, "running", "/var/www/app/design/checkout/home.v3.html", "w-3"),
  ]);
  const hands = mateDesignHands.derive(readsOfState(state), key);
  expect(hands.map(({ name, screen, by, of }) => ({ name, screen, by, of }))).toEqual([
    { name: "Home · Centred story", screen: "home.v2.html", by: "subagent", of: "Your Mate" },
    { name: "Home · Shelf first", screen: "home.v3.html", by: "subagent", of: "Your Mate" },
  ]);
  const mate = recordedMateFace(undefined).tint;
  expect(new Set([mate, ...hands.map((hand) => hand.face)]).size).toBe(3);
});

// witness: packages/client-runtime/src/zerops/designHands.ts | return SHELL_WRITES.test(words.replace(HEREDOC_BODY, "$1")) || SCRIPT_WRITES.test(words); → return SCRIPT_WRITES.test(words);
it("PJ-DESIGNSHELL: A shell command naming a screen's file puts its writer's hand there, writing while it runs; a look at a screen's address puts it there looking, not writing; a running turn whose message pointed at the design but whose calls named nothing of it is no hand there", () => {
  const command = (runId: string, ordinal: number, words: string, helperId?: string): Row =>
    itemRow(
      callItem(runId, ordinal, {
        state: "running",
        shows: { command: words },
        ...(helperId === undefined ? {} : { by: { kind: "helper" as const, helperId } }),
      }),
    );
  const state = held([
    rowOf("mine", "mine/r/1"),
    rowOf("crew", "crew/r/1", {
      instanceId: "codex",
      driver: "codex",
      model: null,
      profile: { kind: "crewmate", id: "ana", name: "Ana" },
    }),
    itemRow(personItem("crew/r/1", 1, "Make it warmer\n\nDesign: app/design/checkout")),
    itemRow(workItem("mine/r/1", 1, { work: "w-2", title: "Home · V2" })),
    command("mine/r/1", 2, "cat > /var/www/app/design/checkout/cart.html <<'EOF'"),
    command(
      "mine/r/1",
      3,
      "open http://127.0.0.1:3773/api/mate/design/screen?design=app%2Fdesign%2Fcheckout&screen=home.html",
      "w-2",
    ),
  ]);
  const hands = mateDesignHands.derive(readsOfState(state), key);
  expect(
    hands.map(({ name, screen, writing, looking }) => ({ name, screen, writing, looking })),
  ).toEqual([
    { name: "Your Mate", screen: "cart.html", writing: true, looking: false },
    { name: "Home · V2", screen: "home.html", writing: false, looking: true },
  ]);
});

// witness: packages/client-runtime/src/zerops/designHands.ts | if (item.status === "running" || item.status === "waiting") runs.add(item.runId); → if (false) runs.add(item.runId);
it("PJ-DESIGNBACKGROUND: A subagent whose work is open keeps its hand whichever run started it: after its turn ended, and beside the next turn the person started meanwhile; on the screen it writes, stoppable alone where its work says so; none for a subagent that ended, nor for a Mate whose turn is over; breaks: Claude's subagents fill the pages with no hand, plate or stop on the canvas", () => {
  const raku = workItem("mine/r/1", 1, { work: "w-raku", title: "Raku", stoppable: true });
  const ended: Row = {
    family: "mateEngineRow",
    id: engineFactId(ENV, "mine"),
    value: {
      ...engineRow(ENV, "mine", {
        activeRunId: null,
        latestRun: { id: RunId.make("mine/r/1"), end: { kind: "completed" }, endedAt: 20_000 },
      } as never),
      environmentId: ENV,
    },
    revision,
  };
  const state = held([
    ended,
    itemRow(raku),
    itemRow(workItem("mine/r/1", 2, { work: "w-oribe", title: "Oribe" })),
    itemRow(workItem("mine/r/1", 3, { work: "w-slip", title: "Slip", status: "completed" })),
    callOf("mine/r/1", 4, "done", "/var/www/app/design/checkout/index.html"),
    callOf("mine/r/1", 5, "running", "/var/www/app/design/checkout/raku.html", "w-raku"),
    callOf("mine/r/1", 6, "running", "/var/www/app/design/checkout/oribe.html", "w-oribe"),
    callOf("mine/r/1", 7, "done", "/var/www/app/design/checkout/slip.html", "w-slip"),
  ]);
  const hands = mateDesignHands.derive(readsOfState(state), key);
  expect(hands.map(({ name, screen, by, alone }) => ({ name, screen, by, alone }))).toEqual([
    { name: "Raku", screen: "raku.html", by: "subagent", alone: raku.id },
    { name: "Oribe", screen: "oribe.html", by: "subagent", alone: null },
  ]);
  // The person writes again while they draw: the new turn's Mate comes, the subagents stay.
  const next = held([
    rowOf("mine", "mine/r/2"),
    itemRow(raku),
    itemRow(workItem("mine/r/1", 2, { work: "w-oribe", title: "Oribe" })),
    callOf("mine/r/1", 5, "running", "/var/www/app/design/checkout/raku.html", "w-raku"),
    callOf("mine/r/1", 6, "running", "/var/www/app/design/checkout/oribe.html", "w-oribe"),
    callOf("mine/r/2", 1, "running", "/var/www/app/design/checkout/index.html"),
  ]);
  expect(
    mateDesignHands.derive(readsOfState(next), key).map(({ name, screen }) => ({ name, screen })),
  ).toEqual([
    { name: "Your Mate", screen: "index.html" },
    { name: "Raku", screen: "raku.html" },
    { name: "Oribe", screen: "oribe.html" },
  ]);
});

// witness: packages/client-runtime/src/zerops/designHands.ts | else if (item.stoppable === true) alone.set(item.work, item.id); → else alone.set(item.work, item.id);
it("PJ-DESIGNALONE: A subagent's hand can be stopped alone only where its work says its agent can, by that work, and its Mate's own hand never; breaks: a press on one subagent is sent to an agent that would stop everything", () => {
  const farms = workItem("mine/r/1", 1, { work: "w-2", title: "Farms", stoppable: true });
  const state = held([
    rowOf("mine", "mine/r/1"),
    itemRow(farms),
    itemRow(workItem("mine/r/1", 2, { work: "w-3", title: "Shops" })),
    callOf("mine/r/1", 3, "done", "/var/www/app/design/checkout/design.json"),
    callOf("mine/r/1", 4, "running", "/var/www/app/design/checkout/farms.html", "w-2"),
    callOf("mine/r/1", 5, "running", "/var/www/app/design/checkout/shops.html", "w-3"),
  ]);
  const hands = mateDesignHands.derive(readsOfState(state), key);
  expect(hands.map(({ name, alone }) => ({ name, alone }))).toEqual([
    { name: "Your Mate", alone: null },
    { name: "Farms", alone: farms.id },
    { name: "Shops", alone: null },
  ]);
});

// witness: packages/client-runtime/src/data/projections/mateDesignHands.ts | drewHere: drew.length > 0, → drewHere: drew.length >= 0,
it("PJ-DESIGNWHERE: An agent stands in a design only while its running turn's own calls touch it: one that wrote here in an earlier turn and now works on something else is not in, nor one whose message carries the design's Design: line while no call of its own named it; breaks: a crewmate on a docs task stands in the bar of a design its earlier turn drew, with a Stop", () => {
  const ended = "mine/r/1";
  const rows = (now: ReadonlyArray<Row>) => [
    rowOf("mine", "mine/r/2"),
    callOf(ended, 1, "done", "/var/www/app/design/checkout/home.html"),
    itemRow(
      personItem("mine/r/2", 1, "Check the docs site's contrast\n\nDesign: app/design/checkout"),
    ),
    ...now,
  ];
  const names = (now: ReadonlyArray<Row>) =>
    mateDesignHands.derive(readsOfState(held(rows(now))), key).map(({ name }) => name);
  const docs = itemRow(
    callItem("mine/r/2", 2, {
      state: "running",
      shows: { command: "zcp run docspool-6 -- npm run check" },
    }),
  );
  expect([names([]), names([docs])]).toEqual([[], []]);
});

// witness: packages/client-runtime/src/zerops/designHands.ts | if (calls.length > CALLS_KEPT) calls.shift(); → if (calls.length > CALLS_KEPT * 4) calls.shift();
it("PJ-DESIGNLASTCALLS: An agent is in a design while one of its own last 8 calls touched it, its pointer on the page of that touch: one read and 7 calls elsewhere keep it, an 8th sends it out; a count of calls, no clock; breaks: a docs crewmate that read one page for its words stands on that page, working, for twenty minutes", () => {
  const read = itemRow(
    callItem("mine/r/1", 1, { shows: { command: "cat /var/www/app/design/checkout/home.html" } }),
  );
  const elsewhere = (count: number) =>
    Array.from({ length: count }, (_, at) =>
      itemRow(
        callItem("mine/r/1", 2 + at, { shows: { command: `zcp run docspool-6 -- check ${at}` } }),
      ),
    );
  const hands = (rows: ReadonlyArray<Row>) =>
    mateDesignHands
      .derive(readsOfState(held([rowOf("mine", "mine/r/1"), read, ...rows])), key)
      .map(({ name, screen }) => ({ name, screen }));
  expect([hands(elsewhere(7)), hands(elsewhere(8))]).toEqual([
    [{ name: "Your Mate", screen: "home.html" }],
    [],
  ]);
});

// witness: packages/client-runtime/src/zerops/designHands.ts | const placed = writesHere || touching; → const placed = true;
it("PJ-DESIGNDREWFACE: A turn the design took something from (its run's drawn files, the design's own record) keeps its writer's face and Stop in the design until the run ends, with no pointer once its own last 8 calls are elsewhere; breaks: an agent that drew a section and went on to the docs hangs its pointer on that page for the rest of its run", () => {
  const row = engineRow(ENV, "mine", {
    activeRunId: RunId.make("mine/r/1"),
    state: { kind: "working", since: 0, waitsOnHelpers: false },
  });
  const items = [
    callItem("mine/r/1", 1, {
      shows: { command: "sed -i 's/Hi/Hello/' /var/www/app/design/checkout/home.html" },
    }),
    ...Array.from({ length: 8 }, (_, at) =>
      callItem("mine/r/1", 2 + at, { shows: { command: `zcp run docspool-6 -- check ${at}` } }),
    ),
  ];
  const writers = (drewHere: boolean) =>
    designWriters({ row, items, path: key.path, root: key.root, drewHere }).map(
      ({ writer, screen, reading }) => ({ writer, screen, reading }),
    );
  expect([writers(true), writers(false)]).toEqual([
    [{ writer: "", screen: null, reading: null }],
    [],
  ]);
});

// witness: packages/client-runtime/src/zerops/designHands.ts | helper === null && ((row.state.kind === "working" && row.state.waitsOnHelpers) || helping), → helper === null && row.state.kind === "working" && row.state.waitsOnHelpers,
it("PJ-DESIGNWAITS: A turn's own hand waits while a subagent it started works, though its run is not waiting on background work, and works again once its subagents ended; breaks: the Mate's pointer stands idle beside its three helpers' pointers while they draw", () => {
  const waits = (rows: ReadonlyArray<Row>) =>
    mateDesignHands
      .derive(readsOfState(held(rows)), key)
      .filter((hand) => hand.by === "mate")
      .map((hand) => hand.waiting);
  const turn = [
    rowOf("mine", "mine/r/1"),
    callOf("mine/r/1", 1, "done", "/var/www/app/design/checkout/theme.css"),
  ];
  expect(
    waits([...turn, itemRow(workItem("mine/r/1", 2, { work: "w-home", title: "Draw Home" }))]),
  ).toEqual([true]);
  expect(
    waits([
      ...turn,
      itemRow(workItem("mine/r/1", 2, { work: "w-home", title: "Draw Home", status: "completed" })),
    ]),
  ).toEqual([false]);
});

// witness: packages/client-runtime/src/zerops/designHands.ts | running.set(writer, reads ? → running.set("", reads ?
it("PJ-DESIGNSTEP: A subagent's hand says the kind of the call it runs now, wherever that call reads or writes, and nothing once it ends; breaks: a helper that reads the guide before its first write stands with a plate that says nothing, or says the Mate's own step", () => {
  const steps = (rows: ReadonlyArray<Row>) =>
    mateDesignHands
      .derive(readsOfState(held(rows)), key)
      .map(({ by, step }) => ({ by, step: step ?? null }));
  const read = (state: "running" | "done") => {
    const item = callItem("mine/r/1", 2, {
      step: "read",
      tool: { name: "Read" },
      state,
      shows: { files: [{ path: "/var/www/app/design/guide.md" }] },
      by: { kind: "helper" as const, helperId: "w-home" },
    });
    return itemRow(item);
  };
  const turn = [
    rowOf("mine", "mine/r/1"),
    itemRow(workItem("mine/r/1", 1, { work: "w-home", title: "Draw checkout Home" })),
    // It read its page first: it works in the design.
    itemRow(
      callItem("mine/r/1", 3, {
        step: "read",
        tool: { name: "Read" },
        input: "/var/www/app/design/checkout/home.html",
        by: { kind: "helper" as const, helperId: "w-home" },
      }),
    ),
  ];
  expect(steps([...turn, read("running")])).toEqual([{ by: "subagent", step: "read" }]);
  expect(steps([...turn, read("done")])).toEqual([{ by: "subagent", step: null }]);
});

// witness: packages/client-runtime/src/zerops/designHands.ts | const writesHere = writesNow && writer === writesNowBy; → const writesHere = false;
it("PJ-DESIGNWRITESNOW: A running turn whose call the Mate says writes in the design now is its hand there, writing, before any of its calls names a file of it; without that word a turn that named nothing there has no hand on it; breaks: the agent writes a new design's first page for 20 s and its canvas shows nobody at work", () => {
  const row = engineRow(ENV, "mine", {
    activeRunId: RunId.make("mine/r/1"),
    state: { kind: "working", since: 0, waitsOnHelpers: false },
  });
  const path = "app-designs/design/old-pier";
  expect(designWriters({ row, items: [], path, root: "/var/www" })).toEqual([]);
  expect(
    designWriters({ row, items: [], path, root: "/var/www", writesNow: true }).map(
      ({ writer, screen, writing }) => ({ writer, screen, writing }),
    ),
  ).toEqual([{ writer: "", screen: null, writing: true }]);
});

// witness: packages/client-runtime/src/data/projections/mateDesignHands.ts | if (latest !== null && !working.has(latest) && sentFrom(latest)) runs.add(latest); → if (false) runs.add(latest);
it("PJ-ENDEDHERE: The designs a run sent from this window drew stay its conversation's turn's after that run ended, until its next run; a run another window sent counts only while it works; breaks: a quick turn writes a new design and ends before its window lists it, and the design never opens", () => {
  const ended = (sentHere: boolean) => {
    const state = held([
      {
        family: "mateEngineRow",
        id: engineFactId(ENV, "mine"),
        value: {
          ...engineRow(ENV, "mine", {
            latestRun: { id: RunId.make("mine/r/1"), end: { kind: "completed" }, endedAt: 2 },
          }),
          environmentId: ENV,
        },
        revision,
      },
      {
        family: "mateEngineRun",
        id: engineFactId(ENV, "mine/r/1"),
        value: {
          ...engineRun("mine", 1, {
            summary: {
              items: 1,
              calls: {},
              answerItemId: null,
              lastItemSeq: null,
              drew: [{ design: "cloud-lodge", file: "home.html", how: "added" }],
            },
          }),
          environmentId: ENV,
        },
        revision,
      },
    ]);
    if (!sentHere) return state;
    const inputs: ReadonlyArray<AccountInput> = [
      {
        kind: "operation-recorded",
        requestId: "send-1",
        intent: {
          kind: "mate-engine-send",
          environmentId: ENV,
          conversationId: "mine",
          text: "Make a new design called Cloud Lodge",
          pictures: 0,
        },
      },
      {
        kind: "operation-receipt",
        receipt: {
          requestId: "send-1",
          operationId: "send-1",
          executor: "mate",
          affected: [],
          handles: ["mine/r/1"],
          acceptance: { kind: "accepted", result: { seq: 1, runId: "mine/r/1" } },
          outcome: { kind: "succeeded", evidence: "The Mate's engine accepted it." },
        },
      },
    ];
    return inputs.reduce((now, input) => reduceAccount(now, input).state, state);
  };
  const key = { environmentId: ENV, conversationId: "mine" };
  expect(turnDesignFolders.derive(readsOfState(ended(true)), key)).toEqual({
    wrote: ["design/cloud-lodge"],
    named: ["design/cloud-lodge"],
    sentHere: true,
  });
  expect(turnDesignFolders.derive(readsOfState(ended(false)), key)).toEqual({
    wrote: [],
    named: [],
    sentHere: false,
  });
});

// witness: packages/client-runtime/src/zerops/designHands.ts |   const changed = asDesignItself(written); →   const changed = written;
it("PJ-DESIGNOWNCOPY: A call writing a design in its conversation's own copy (.drawing/<conversation>/design/<name>) is a hand on that page of the design itself, writing, never one in another copy of the code; breaks: Opal draws three rooms on a page that stands and no pointer of hers is seen", () => {
  const lodge = { ...key, path: "app-designs/design/lodge" };
  const state = held([
    rowOf("mine", "mine/r/1"),
    callOf("mine/r/1", 1, "running", "/var/www/app-designs/.drawing/mine/design/lodge/home.html"),
  ]);
  const hands = mateDesignHands.derive(readsOfState(state), lodge);
  expect(hands.map(({ screen, copy, writing }) => ({ screen, copy, writing }))).toEqual([
    { screen: "home.html", copy: false, writing: true },
  ]);
});

// witness: packages/client-runtime/src/zerops/designHands.ts | if (!writesHere && !touching && !(drewHere && writer === "")) continue; → if (!writesHere && !touching) continue;
it("PJ-DESIGNDREWHERE: A running turn the Mate says drew in the design, by its texts' conversation or its run's drawn files, is its hand there though no call of it names a file of the design (a script); a turn the Mate says nothing of, naming none, has no hand there; breaks: Opal adds three room cards by a script and no pointer of hers is on the page", () => {
  const row = engineRow(ENV, "mine", {
    activeRunId: RunId.make("mine/r/1"),
    state: { kind: "working", since: 0, waitsOnHelpers: false },
  });
  const path = "app-designs/design/lodge";
  const script = callItem("mine/r/1", 1, {
    step: "command",
    tool: { name: "Bash" },
    state: "done",
    input: "python3 /tmp/cards.py",
  });
  expect(designWriters({ row, items: [script], path, root: "/var/www" })).toEqual([]);
  expect(
    designWriters({ row, items: [script], path, root: "/var/www", drewHere: true }).map(
      ({ writer, screen }) => ({ writer, screen }),
    ),
  ).toEqual([{ writer: "", screen: null }]);
});

// witness: packages/client-runtime/src/zerops/designHands.ts | if (writesDesign(item)) writesNowBy = writer; → if (writer === "") writesNowBy = writer;
it("PJ-DESIGNWROTE: A hand is writing only while a call of it that writes the design runs, and says when its last write of its page ended: the Mate's word that the conversation writes now is the hand's whose writing call runs, a subagent's as much as its own; a subagent reading the page another writes wrote nothing there; breaks: while a subagent writes its section the Mate's hand says drawing, and the section pops in with no pointer walking it", () => {
  const row = engineRow(ENV, "mine", {
    activeRunId: RunId.make("mine/r/1"),
    state: { kind: "working", since: 0, waitsOnHelpers: false },
  });
  const page = "/var/www/app/design/checkout/home.html";
  const items = [
    workItem("mine/r/1", 1, { work: "w-hero", title: "Hero section" }),
    workItem("mine/r/1", 2, { work: "w-reviews", title: "Reviews section" }),
    callItem("mine/r/1", 3, {
      shows: { command: `python3 - <<'PY'\nopen('${page}', 'w').write(page)\nPY` },
      by: { kind: "helper", helperId: "w-hero" },
      endedAt: 1_760_000_000_900,
    }),
    callItem("mine/r/1", 4, {
      step: "read",
      tool: { name: "Read" },
      state: "running",
      input: page,
      by: { kind: "helper", helperId: "w-reviews" },
    }),
  ];
  const read = (more: ReadonlyArray<Item>, writesNow: boolean) =>
    designWriters({
      row,
      items: [...items, ...more],
      path: key.path,
      root: key.root,
      writesNow,
    }).map(({ writer, screen, writing, wroteAt }) => ({ writer, screen, writing, wroteAt }));
  expect(read([], false)).toEqual([
    { writer: "w-hero", screen: "home.html", writing: false, wroteAt: 1_760_000_000_900 },
    { writer: "w-reviews", screen: "home.html", writing: false, wroteAt: undefined },
  ]);
  // The hero's helper begins a Write of the cart page: the Mate says the conversation writes.
  const write = callItem("mine/r/1", 5, {
    step: "edit",
    tool: { name: "Write" },
    state: "running",
    input: "/var/www/app/design/checkout/cart.html",
    by: { kind: "helper", helperId: "w-hero" },
  });
  expect(read([write], true)).toEqual([
    { writer: "w-hero", screen: "cart.html", writing: true, wroteAt: null },
    { writer: "w-reviews", screen: "home.html", writing: false, wroteAt: undefined },
  ]);
});

// witness: packages/client-runtime/src/zerops/designHands.ts | if (!writesHere && !touching && !(drewHere && writer === "")) continue; → if (writer === "" && !writesHere && !touching && !(drewHere && writer === "")) continue;
it("PJ-DESIGNTURNREAD: A turn whose own call read the design is at work in it from that call on, before any write, on the page it read; a subagent it started is in through its Mate's face alone until a call of its own touches the design; breaks: a subagent that only looks things up for its Mate stands in the bar as at work on the design from its start", () => {
  const rows = [
    rowOf("mine", "mine/r/1"),
    itemRow(workItem("mine/r/1", 2, { work: "w-hero", title: "Hero section" })),
    itemRow(workItem("mine/r/1", 3, { work: "w-reviews", title: "Reviews section" })),
  ];
  const read = itemRow(
    callItem("mine/r/1", 1, {
      shows: { command: "cd /var/www/app/design/checkout && cat home.html" },
    }),
  );
  const hands = (more: ReadonlyArray<Row>) =>
    mateDesignHands
      .derive(readsOfState(held([...rows, ...more])), key)
      .map(({ name, screen }) => ({ name, screen }));
  expect([hands([]), hands([read])]).toEqual([[], [{ name: "Your Mate", screen: "home.html" }]]);
});

// witness: packages/client-runtime/src/zerops/designHands.ts | item.state === "running" && writesDesign(item) ? writePlaceOf(item) : null; → writesDesign(item) ? writePlaceOf(item) : null;
it("PJ-DESIGNWRITEPLACE: While a write runs its hand says where it will land by the write's own words: the text a script's replace or a sed substitution or an edit replaces, then the names and headings it carries; a write of the page whole says no place, and once a write ends its place is gone, its walk saying where it went; breaks: a subagent's pointer waits at the page's corner while its python script rewrites the reviews section", () => {
  const row = engineRow(ENV, "mine", {
    activeRunId: RunId.make("mine/r/1"),
    state: { kind: "working", since: 0, waitsOnHelpers: false },
  });
  const page = "/var/www/app/design/checkout/home.html";
  const placeOf = (patch: Partial<Extract<Item, { kind: "call" }>>) =>
    designWriters({
      row,
      items: [callItem("mine/r/1", 1, { state: "running", ...patch })],
      path: key.path,
      root: key.root,
    })[0]?.reading ?? null;
  const command = (words: string) => placeOf({ shows: { command: words } });
  expect([
    command(
      `python3 - <<'PY'\np='${page}'\ns=open(p).read()\ns=s.replace('<h2>Reviews</h2>', '<h2>What guests say</h2>')\nopen(p,'w').write(s)\nPY`,
    ),
    command(`sed -i 's/Sleep under the sky/Wake under the sky/' ${page}`),
    placeOf({
      step: "edit",
      tool: { name: "Edit" },
      input: page,
      shows: {
        input: { file_path: page, old_string: "<p>Two nights\nfrom 90</p>", new_string: "" },
      },
    }),
    command(
      `python3 - <<'PY'\nimport re\np='${page}'\ns=re.sub(r'<section data-name="Map">.*?</section>', '', open(p).read(), flags=re.S)\nopen(p,'w').write(s)\nPY`,
    ),
    command(`cat > ${page} <<'EOF'\n<h1>Lumi</h1>\nEOF`),
    placeOf({ state: "done", shows: { command: `sed -i 's/Sleep under the sky/Wake/' ${page}` } }),
  ]).toEqual([
    { kind: "near", words: ["<h2>Reviews</h2>", ">Reviews<", ">What guests say<"] },
    { kind: "near", words: ["Sleep under the sky"] },
    { kind: "near", words: ["<p>Two nights\nfrom 90</p>", "<p>Two nights"] },
    { kind: "near", words: ['data-name="Map"'] },
    null,
    null,
  ]);
});

// witness: packages/client-runtime/src/zerops/designHands.ts | runFolders.size !== 1 || → runFolders.size < 1 ||
it("PJ-DESIGNBARENAME: A call naming a page of the design by its bare name, its shell standing in the design's folder, is a hand on that page, writing while its script writes, where its turn touched this design and no other; where the turn touched another design too, a bare name is no page of either; breaks: a subagent's python script writes its section by `p = \"home.html\"`, says working, and its section is walked by the Mate's pointer", () => {
  const row = engineRow(ENV, "mine", {
    activeRunId: RunId.make("mine/r/1"),
    state: { kind: "working", since: 0, waitsOnHelpers: false },
  });
  const script = callItem("mine/r/1", 3, {
    state: "running",
    shows: {
      command: `flock /tmp/pages.lock python3 -I - <<'EOF'\np = "home.html"\ns = open(p, encoding="utf-8").read()\nanchor = '<section data-name="Getting there"'\nopen(p, "w").write(s.replace(anchor, anchor + ' id="there"'))\nEOF`,
    },
    by: { kind: "helper", helperId: "w-bring" },
  });
  const helper = (more: ReadonlyArray<Item>) =>
    designWriters({
      row,
      items: [
        callItem("mine/r/1", 1, {
          shows: { command: "cat /var/www/app/design/checkout/home.html" },
        }),
        workItem("mine/r/1", 2, { work: "w-bring", title: "What to bring" }),
        ...more,
        script,
      ],
      path: key.path,
      root: key.root,
      pages: new Set(["home.html", "rooms.html"]),
    })
      .filter(({ writer }) => writer === "w-bring")
      .map(({ screen, writing }) => ({ screen, writing }));
  const elsewhere = callItem("mine/r/1", 2, {
    shows: { command: "cat /var/www/app/design/onboarding/home.html" },
  });
  expect([helper([]), helper([elsewhere])]).toEqual([[{ screen: "home.html", writing: true }], []]);
});

// witness: packages/client-runtime/src/zerops/designHands.ts | running.set(writer, reads ? (screens.at(-1)!.look ? "look" : "read") : item.step); → running.set(writer, item.step);
it("PJ-DESIGNSHELLREAD: A shell command that only reads a page of the design (a cat, a grep, a sed -n) runs as a read of it, and a look at its screen's address as a look; one that writes it, or names nothing of the design, keeps its kind; breaks: a subagent reading the page with cat says working", () => {
  const row = engineRow(ENV, "mine", {
    activeRunId: RunId.make("mine/r/1"),
    state: { kind: "working", since: 0, waitsOnHelpers: false },
  });
  const page = "/var/www/app/design/checkout/home.html";
  const stepOf = (command: string) =>
    designWriters({
      row,
      items: [
        callItem("mine/r/1", 1, { shows: { command: `sed -i 's/a/b/' ${page}` } }),
        callItem("mine/r/1", 2, { state: "running", shows: { command } }),
      ],
      path: key.path,
      root: key.root,
    })[0]?.step;
  expect([
    stepOf(`cat ${page}`),
    stepOf(`grep -n 'Reviews' ${page}`),
    stepOf(
      "curl -s 'http://127.0.0.1:3773/api/mate/design/screen?design=app%2Fdesign%2Fcheckout&screen=home.html'",
    ),
    stepOf(`sed -i 's/Sleep/Wake/' ${page}`),
    stepOf("curl -s https://example.com/lodges"),
  ]).toEqual(["read", "read", "look", "command", "command"]);
});

// witness: packages/client-runtime/src/zerops/designHands.ts | return SHELL_WRITES.test(words.replace(HEREDOC_BODY, "$1")) || SCRIPT_WRITES.test(words); → return SHELL_WRITES.test(words) || SCRIPT_WRITES.test(words);
it("PJ-DESIGNSCRIPTREAD: A command whose words do not show a write of the design reads it: a python script that opens a page to read its colours, its markup in its words, is a read and never drawing; a script that opens the page for writing, writes its text or a shell redirect or sed -i onto it write; breaks: a crewmate checking contrast with a python heredoc says drawing on the page", () => {
  const row = engineRow(ENV, "mine", {
    activeRunId: RunId.make("mine/r/1"),
    state: { kind: "working", since: 0, waitsOnHelpers: false },
  });
  const page = "/var/www/app/design/checkout/home.html";
  const writing = (command: string) =>
    designWriters({
      row,
      items: [callItem("mine/r/1", 1, { state: "running", shows: { command } })],
      path: key.path,
      root: key.root,
    })[0]?.writing ?? null;
  expect([
    writing(
      `python3 - <<'PY'\nhtml = open("${page}").read()\nprint('<h1 class="text-ink">' in html, html.count("--ink:"))\nPY`,
    ),
    writing(
      `python3 - <<'PY'\np = "${page}"\ns = open(p).read()\nopen(p, "w").write(s.replace("<h1>", "<h1 class='x'>"))\nPY`,
    ),
    writing(`node -e 'require("fs").writeFileSync("${page}", "<p>Hi</p>")'`),
    writing(`echo '<p>Hi</p>' > ${page}`),
    writing(`sed -i 's/Hi/Hello/' ${page}`),
  ]).toEqual([false, true, true, true, true]);
});
