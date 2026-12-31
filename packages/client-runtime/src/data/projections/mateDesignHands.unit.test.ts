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
    { name: "Your Mate", screen: null, by: "mate", of: null },
    { name: "Home · Centred story", screen: "home.v2.html", by: "subagent", of: "Your Mate" },
    { name: "Home · Shelf first", screen: "home.v3.html", by: "subagent", of: "Your Mate" },
  ]);
  const mate = recordedMateFace(undefined).tint;
  expect(new Set([mate, ...hands.map((hand) => hand.face)]).size).toBe(3);
});

// witness: packages/client-runtime/src/zerops/designHands.ts | item.step === "edit" || (item.step === "command" && WRITES.test(callWords(item))); → item.step === "edit";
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
  ]);
  const hands = mateDesignHands.derive(readsOfState(state), key);
  expect(hands.map(({ name, alone }) => ({ name, alone }))).toEqual([
    { name: "Your Mate", alone: null },
    { name: "Farms", alone: farms.id },
    { name: "Shops", alone: null },
  ]);
});

// witness: packages/client-runtime/src/zerops/designHands.ts | if (!here) continue; → if (here === undefined) continue;
it("PJ-DESIGNWHERE: A hand stands only on the design its calls work in: by its own writes; before its first, the design its own calls read or looked at, else the one its turn wrote in; a turn none of whose calls touched the design is on none, though its message was sent beside it; a task that only says Draw <design> <page> is named by its page; breaks: three subagents drawing Night market wait on Kiln days, or a Mate asked something else beside the canvas stands in its bar while it searches the web", () => {
  const kiln = { ...key, path: "app/design/kiln-days" };
  const night = { ...key, path: "app/design/night-market" };
  const state = held([
    rowOf("mine", "mine/r/1"),
    itemRow(
      personItem(
        "mine/r/1",
        1,
        "Start a new design called Night market\n\nDesign: app/design/kiln-days",
      ),
    ),
    callOf("mine/r/1", 2, "done", "/var/www/app/design/night-market/theme.css"),
    itemRow(workItem("mine/r/1", 3, { work: "w-home", title: "Draw Night market Home" })),
    itemRow(workItem("mine/r/1", 4, { work: "w-stalls", title: "Draw Night market Stalls" })),
    itemRow(workItem("mine/r/1", 5, { work: "w-find", title: "Find us" })),
    callOf("mine/r/1", 6, "running", "/var/www/app/design/night-market/stalls.html", "w-stalls"),
  ]);
  const on = (at: typeof key) =>
    mateDesignHands.derive(readsOfState(state), at).map(({ name, screen }) => ({ name, screen }));
  expect(on(kiln)).toEqual([]);
  expect(on(night)).toEqual([
    { name: "Your Mate", screen: "theme.css" },
    { name: "Home", screen: null },
    { name: "Stalls", screen: "stalls.html" },
    { name: "Find us", screen: null },
  ]);
  // Asked beside Kiln days about something else: the turn searches the web and runs a command,
  // and is on no design; once a call of it reads a page of Kiln days, it is there.
  const rows = [
    rowOf("mine", "mine/r/1"),
    itemRow(
      personItem("mine/r/1", 1, "What do other lodges charge?\n\nDesign: app/design/kiln-days"),
    ),
    itemRow(
      callItem("mine/r/1", 2, { step: "web", tool: { name: "WebSearch" }, input: "lodge prices" }),
    ),
    itemRow(
      callItem("mine/r/1", 3, {
        state: "running",
        shows: { command: "curl -s https://example.com" },
      }),
    ),
  ];
  const names = (more: ReadonlyArray<Row>, at: typeof key) =>
    mateDesignHands.derive(readsOfState(held([...rows, ...more])), at).map(({ name }) => name);
  const read = itemRow(
    callItem("mine/r/1", 4, {
      step: "read",
      tool: { name: "Read" },
      input: "/var/www/app/design/kiln-days/home.html",
    }),
  );
  expect([names([], kiln), names([read], kiln), names([read], night)]).toEqual([
    [],
    ["Your Mate"],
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
  expect(steps([...turn, read("running")])).toEqual([
    { by: "mate", step: null },
    { by: "subagent", step: "read" },
  ]);
  expect(steps([...turn, read("done")])).toEqual([
    { by: "mate", step: null },
    { by: "subagent", step: null },
  ]);
});

// witness: packages/client-runtime/src/zerops/designHands.ts | return WRITES.test(words) ? [...changed, ...designFoldersNamed(words)] : changed; → return [...changed, ...designFoldersNamed(words)];
it("PJ-DESIGNSTAYS: A turn that wrote in a design stays at work in it until the turn ends, whatever it reads or thinks meanwhile, and in every design it wrote in; a design it only read shows no hand of it; breaks: the Mate's hand and the frames' calm blocks go the moment it rereads the guide and looks at other designs, and its pages stand white for a minute", () => {
  const fern = { ...key, path: "app-designs/design/fern-frame" };
  const polaris = { ...key, path: "app-designs/design/polaris" };
  const cove = { ...key, path: "app-designs/design/cove" };
  const command = (ordinal: number, words: string, output?: string): Row =>
    itemRow(
      callItem("mine/r/1", ordinal, {
        state: "done",
        shows: { command: words, ...(output === undefined ? {} : { output }) },
      }),
    );
  const state = held([
    rowOf("mine", "mine/r/1"),
    itemRow(personItem("mine/r/1", 1, "Make a new design called Fern frame: three pages")),
    // The frames, written from inside the folder.
    command(
      2,
      "mkdir -p /var/www/app-designs/design/fern-frame && cd /var/www/app-designs/design/fern-frame && python3 - <<'E'",
    ),
    // The guide's steps read again, and the other designs looked through.
    command(
      3,
      "sed -n '/Draw in steps/,/Layout grids/p' /var/www/app-designs/guide.md; grep -il fern /var/www/app-designs/design/*/design.json; ls /var/www/app-designs/design/polaris/parts",
      "/var/www/app-designs/design/polaris/design.json",
    ),
    // Then the same turn writes in another design too.
    command(4, "cd /var/www/app-designs/design/cove && cat > theme.css <<'E'"),
  ]);
  const names = (at: typeof key) =>
    mateDesignHands.derive(readsOfState(state), at).map(({ name }) => name);
  expect(names(fern)).toEqual(["Your Mate"]);
  expect(names(cove)).toEqual(["Your Mate"]);
  expect(names(polaris)).toEqual([]);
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

// witness: packages/client-runtime/src/zerops/designHands.ts |       (drewHere && writer === "") || →       false ||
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
    { writer: "", screen: null, writing: false, wroteAt: undefined },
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
    { writer: "", screen: null, writing: false, wroteAt: undefined },
    { writer: "w-hero", screen: "cart.html", writing: true, wroteAt: null },
    { writer: "w-reviews", screen: "home.html", writing: false, wroteAt: undefined },
  ]);
});

// witness: packages/client-runtime/src/zerops/designHands.ts | return clues.turnTouched.has(folder); → return clues.turnWrote.has(folder);
it("PJ-DESIGNTURNREAD: A turn whose call read the design is at work in it from that call on, before any write: its Mate on the page it read, and each subagent it started from its start, with no page yet; breaks: the person who asked sees nobody at work on the design for the 22 s before the subagents' first writes land", () => {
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
  expect([hands([]), hands([read])]).toEqual([
    [],
    [
      { name: "Your Mate", screen: "home.html" },
      { name: "Hero section", screen: null },
      { name: "Reviews section", screen: null },
    ],
  ]);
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
  expect([helper([]), helper([elsewhere])]).toEqual([
    [{ screen: "home.html", writing: true }],
    [{ screen: null, writing: false }],
  ]);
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
