import { expect, it } from "vite-plus/test";

import {
  crewAskPlace,
  crewAskRunsOn,
  crewAskSeats,
  crewAskStanding,
  crewAskState,
  crewDraftLine,
  parseCrewAsk,
} from "./crewAsk.logic";
import type { AskState } from "./ask.logic";
import {
  crewCardHome,
  crewCardLine,
  crewProposalSeats,
  crewCardStart,
  crewCardStep,
  crewCardWrite,
} from "./crewCard.logic";
import { crewFailureCauseOf, crewPressFailedWords } from "~/zerops/crew/useCrewCommand";
import { CREW_TASK_WORDS } from "@t3tools/client-runtime/zerops/crew/phrases";
import { CrewCommandError } from "@t3tools/contracts";
import { crewStartRefused } from "@t3tools/client-runtime/zerops/crew/crewRunStanding";
import { CREW_AGENTS, crewLogin } from "~/design/crew-logins.fixtures";
import { crewSnapshotFixture } from "@t3tools/client-runtime/zerops/crew/testing/fixtures";
import type { ServerProvider } from "@t3tools/contracts";

const stateOf = (
  mate: { readonly status: "off" | "none" | "applied" | null; readonly ask: string | undefined },
  held: "off" | "none" | "applied" | null,
) => crewAskState(crewAskStanding(mate, held, "card-a"), "Fen").kind;

// witness: apps/web/src/components/ask/crewAsk.logic.ts | standing.from === "mate" && standing.ours → standing.from === "mate"
it("AK2: A crew card says its crew is set up only once the Mate's own crew names that card as the one it was set up from; a crew set up otherwise, or one only HQ's last word names, says only that the Mate has a crew; breaks: a card nobody pressed says its crew is set up", () => {
  expect(stateOf({ status: "applied", ask: "card-a" }, null)).toBe("done");
  expect(stateOf({ status: "applied", ask: "card-b" }, null)).toBe("replaced");
  expect(stateOf({ status: "applied", ask: undefined }, "applied")).toBe("replaced");
  expect(stateOf({ status: null, ask: undefined }, "applied")).toBe("replaced");
  expect(stateOf({ status: "none", ask: undefined }, "applied")).toBe("waiting");
  expect(stateOf({ status: null, ask: undefined }, null)).toBe("waiting");
});

// witness: apps/web/src/components/ask/crewAsk.logic.ts | if (places === null) return { kind: "unread" }; → if (places === null) return crewmate.host === undefined ? { kind: "unread" } : { kind: "on", place: crewmate.host };
it("AK3: A crew card's builder works on the place the card named only where the Mate has it, else on the Mate's one place, and among several the person chooses; nothing is placed before the Mate's dev services and pools are read; breaks: a card's named pool is saved as a dev service, or a builder starts on a place nobody chose", () => {
  const builder = (host: string | undefined) => ({ kind: "writer" as const, host });
  const several = { devHosts: ["appdev"], pools: ["tinypool"] };
  expect([
    crewAskPlace(builder("tinypool"), null),
    crewAskPlace(builder("tinypool"), several),
    crewAskPlace(builder(undefined), several),
    crewAskPlace(builder("apidev"), { devHosts: ["appdev"], pools: [] }),
    crewAskPlace(builder(undefined), { devHosts: [], pools: [] }),
    crewAskPlace({ kind: "reader", host: undefined }, several),
  ]).toEqual([
    { kind: "unread" },
    { kind: "on", place: "tinypool" },
    { kind: "choose" },
    { kind: "on", place: "appdev" },
    { kind: "none" },
    null,
  ]);
});

// witness: apps/web/src/components/ask/crewAsk.logic.ts |     if (only === undefined) return read.length === 0 ? null : { words: on, closed: false }; →     return null;
it("AK16: A crew card that names no Draft says, while its Start can still be pressed, that its crew builds on main whenever the Mate has an open Draft, by that Draft's title or by how many there are, and says nothing where it has none or once its crew is set up; breaks: a crew starts from main while the Mate's work lives on a Draft and nobody sees it, or a set-up crew's card says it builds on main while its run builds in a Draft", () => {
  const draft = (number: number, title: string) => ({
    repos: [{ repo: "app", hasHead: true }],
    number,
    title,
  });
  const waiting: AskState = { kind: "waiting" };
  const setUp: AskState = { kind: "done", words: "Fen's crew is set up", told: null };
  expect(
    [
      crewCardLine(waiting, crewDraftLine(undefined, [draft(11, "Checkout setup")])),
      crewCardLine(
        waiting,
        crewDraftLine(undefined, [draft(11, "Checkout setup"), draft(12, "Login")]),
      ),
      crewCardLine(waiting, crewDraftLine(undefined, [])),
      crewCardLine(waiting, crewDraftLine(undefined, null)),
      crewCardLine(setUp, crewDraftLine(undefined, [draft(11, "Checkout setup")])),
    ].map((line) => line ?? null),
  ).toEqual([
    "Builds on main, not on Draft · Checkout setup",
    "Builds on main, not on your 2 open Drafts",
    null,
    null,
    null,
  ]);
});

// witness: apps/web/src/components/ask/crewCard.logic.ts |   return { kind: "ready", definition, apply: { ...apply, from } }; →   return { kind: "ready", definition, apply };
it("AK17: A crew card's Create crew saves the crew it proposed with its goal and creates it from the card's conversation, a crew with a lead on its first run with the values its row holds in the card's Draft; a builder the card placed nowhere among several places waits for Edit; breaks: the card's conversation goes on while the crew is still being created, or a builder starts on a place nobody chose", () => {
  const ask = parseCrewAsk(
    JSON.stringify({
      title: "Set up a crew to catalogue every component",
      goal: "Catalogue every component.",
      draft: { number: 11 },
      crew: [
        { name: "Lead", role: "lead", part: "Plans the catalogue." },
        { name: "Wren", role: "builder", part: "Builds the catalogue page." },
      ],
    }),
  )!;
  const seats = ask.crew.map((crewmate) => ({
    name: crewmate.name,
    kind: crewmate.kind,
    part: crewmate.part,
    login: undefined,
    model: undefined,
    effort: undefined,
    place: undefined,
  }));
  const options = {
    stopAtUsagePercent: 80,
    landing: "person" as const,
    devGrant: false,
  };
  const startOn = (
    places: { readonly devHosts: ReadonlyArray<string>; pools: string[] },
    members = seats,
  ) =>
    crewCardStart({
      ask,
      definition: crewCardHome({ ask, seats: members, places, mateTint: undefined }),
      places,
      options,
      from: { conversationId: "mate-thread" },
    });
  const pool = { devHosts: [], pools: ["shoppool"] };
  const one = startOn(pool);
  expect(
    one.kind === "ready"
      ? [
          one.definition.brief.text.includes("Catalogue every component."),
          one.definition.members.find((member) => member.kind === "writer")?.pool,
          one.definition.ask,
          one.apply,
        ]
      : one,
  ).toEqual([
    true,
    "shoppool",
    ask.key,
    {
      _tag: "apply",
      from: { conversationId: "mate-thread" },
      start: {
        ask: ask.key,
        from: { conversationId: "mate-thread" },
        draft: { number: 11 },
        options,
      },
    },
  ]);
  const noLead = startOn(
    pool,
    seats.filter((seat) => seat.kind !== "lead"),
  );
  expect(noLead.kind === "ready" ? [noLead.definition.ask, noLead.apply] : noLead).toEqual([
    ask.key,
    { _tag: "apply", from: { conversationId: "mate-thread" } },
  ]);
  expect(startOn({ devHosts: ["appdev"], pools: ["shoppool"] }).kind).toBe("edit");
});

// witness: apps/web/src/zerops/crew/useCrewCommand.ts |   if (failure === null) return CREW_PRESS_CUT; →   if (failure === null) return "";
it("AK18: A crew press that did not take says why beside it: the crew's refusal in its words, the source's words for any other failure, and for a press the Mate never answered, that it restarted or went away and to press again; breaks: a restart cuts Start and the dialog stays open with Start enabled and nothing said", () => {
  expect([
    crewPressFailedWords(null),
    crewPressFailedWords({ reason: "copy-refused", detail: "The pool is full." }),
    crewPressFailedWords({ reason: null, detail: "Not allowed." }),
  ]).toEqual([
    "The Mate restarted or went away before it answered. Check the crew's line, then press again.",
    "The pool is full.",
    "Not allowed.",
  ]);
});

// witness: apps/web/src/zerops/crew/useCrewCommand.ts | REMOVED_START_FIELDS.some((field) => cause.includes(`["${field}"]`)) → REMOVED_START_FIELDS.every((field) => cause.includes(`["${field}"]`))
it("AK-NEEDSUPDATE: A start a Mate not yet updated refused in its decoder, for a limit or switch this client no longer sends, says the Mate needs its update; a crew's refusal, another decoder's text and a lost answer read as they did; breaks: during a release every start on a Mate not yet updated says it restarted or went away, and pressing again fails the same way", () => {
  const causes = [
    'Missing key\n  at ["budgetUsd"]',
    'Missing key\n  at ["start"]["options"]["budgetUsd"]',
    'Missing key\n  at ["start"]["options"]["leadMayStart"]',
    'Missing key\n  at ["title"]',
    new CrewCommandError({ reason: "copy-refused", detail: "The pool is full." }),
    "socket closed",
  ];
  expect(
    causes.map((cause) => {
      const failure = crewFailureCauseOf(cause);
      return failure.needsUpdate === true &&
        crewPressFailedWords(failure, "Fen") === CREW_TASK_WORDS.needsUpdate("Fen")
        ? "update"
        : (failure.reason ?? "other");
    }),
  ).toEqual(["update", "update", "update", "other", "copy-refused", "other"]);
});

const refusal = (ask: string, text: string) => ({
  id: "draft-start:apppool-6",
  kind: "draft-refused" as const,
  handle: "ivo",
  taskId: null,
  text,
  paths: [],
  host: null,
  ask,
  at: "2026-12-02T11:31:30.000Z",
});

// witness: packages/client-runtime/src/zerops/crew/crewRunStanding.ts | snapshot?.attention.find((note) => note.kind === "draft-refused" && note.ask === ask); → snapshot?.attention.find((note) => note.kind === "draft-refused");
it("AK21: A crew card whose start its Draft refused says why in place under its Start — a builder's copy holding work the Draft lacks among the reasons — and says nothing of another card's start, or while its own still waits; breaks: the card offers Start again as if nothing happened and the reason stands only on the Crew tab's rows", () => {
  const held =
    "Ivo's copy still holds work that is in no Draft yet (Task 1). Land or discard it, then start again.";
  const crew = { attention: [refusal("card-a", held)] };
  const draft = { repo: "app", number: 11 };
  expect([
    crewStartRefused(crew, "card-a"),
    crewStartRefused(crew, "card-b"),
    crewStartRefused({ ...crew, starting: { ask: "card-a", draft, waiting: 1 } }, "card-a"),
  ]).toEqual([held, null, null]);
});

// witness: apps/web/src/components/ask/crewAsk.logic.ts |       check: crewmate.check, →       check: undefined,
it("AK30: A crew card's builder starts with the check the card named for it, and a reviewer with none; breaks: a builder's work that breaks the build lands with nothing sending it back to fix", () => {
  const ask = parseCrewAsk(
    JSON.stringify({
      title: "Set up a crew to catalogue every component",
      goal: "Catalogue every component.",
      crew: [
        { name: "Lead", role: "lead", part: "Plans the catalogue." },
        { name: "Wren", role: "builder", part: "Builds the catalogue.", check: "nx build shop" },
        { name: "Vera", role: "reviewer", part: "Reviews each piece.", check: "nx build shop" },
      ],
    }),
  )!;
  const places = { devHosts: [], pools: ["shoppool"] };
  const start = crewCardStart({
    ask,
    definition: crewCardHome({
      ask,
      seats: crewAskSeats(ask, [], undefined, places, 0),
      places,
      mateTint: undefined,
    }),
    places,
    options: { stopAtUsagePercent: null, landing: "person", devGrant: false },
    from: { conversationId: "mate-thread" },
  });
  expect(
    start.kind === "ready"
      ? start.definition.members.map((member) => [member.displayName, member.check])
      : start,
  ).toEqual([
    ["Lead", undefined],
    ["Wren", "nx build shop"],
    ["Vera", undefined],
  ]);
});

// witness: apps/web/src/components/ask/crewAsk.logic.ts |       setup: crewmate.setup, →       setup: undefined,
it("AK33: A crew card's builder starts with the setup the card named for it, and a reviewer with none; breaks: every builder's fresh copy starts without its dependencies installed, and its first build fails", () => {
  const ask = parseCrewAsk(
    JSON.stringify({
      title: "Set up a crew to catalogue every component",
      goal: "Catalogue every component.",
      crew: [
        { name: "Lead", role: "lead", part: "Plans the catalogue." },
        { name: "Wren", role: "builder", part: "Builds the catalogue.", setup: "npm ci" },
        { name: "Vera", role: "reviewer", part: "Reviews each piece.", setup: "npm ci" },
      ],
    }),
  )!;
  const places = { devHosts: [], pools: ["shoppool"] };
  const start = crewCardStart({
    ask,
    definition: crewCardHome({
      ask,
      seats: crewAskSeats(ask, [], undefined, places, 0),
      places,
      mateTint: undefined,
    }),
    places,
    options: { stopAtUsagePercent: null, landing: "person", devGrant: false },
    from: { conversationId: "mate-thread" },
  });
  expect(
    start.kind === "ready"
      ? start.definition.members.map((member) => [member.displayName, member.setup])
      : start,
  ).toEqual([
    ["Lead", undefined],
    ["Wren", "npm ci"],
    ["Vera", undefined],
  ]);
});

// witness: apps/web/src/components/ask/crewCard.logic.ts |   if (asked.kind === "waiting") return input.inCrewTab ? { kind: "edited" } : { kind: "propose" }; →   if (asked.kind === "waiting") return { kind: "propose" };
it("AK40: A crew card whose proposed crew Edit put in the Crew tab offers none of its presses while that tab shows the crew, and offers them again once the tab is gone; a card put off, or a crew set up, stays as it is; breaks: Create crew is pressed on the card beside the tab where the person is still changing that crew", () => {
  const stepOf = (
    status: "none" | "applied",
    input: { readonly inCrewTab: boolean; readonly notNow: boolean },
  ) =>
    crewCardStep({
      standing: { status, from: "mate", ours: status === "applied" },
      mateName: "Fen",
      copiesStand: true,
      ...input,
    }).kind;
  expect([
    stepOf("none", { inCrewTab: true, notNow: false }),
    stepOf("none", { inCrewTab: false, notNow: false }),
    stepOf("none", { inCrewTab: true, notNow: true }),
    stepOf("applied", { inCrewTab: true, notNow: false }),
  ]).toEqual(["edited", "propose", "told", "created"]);
});

// witness: packages/client-runtime/src/zerops/crew/phrases.ts |   return [runsOn.model ?? runsOn.login, runsOn.effort].filter((part) => part !== null).join(" "); →   return [runsOn.model ?? runsOn.login].filter((part) => part !== null).join(" ");
it("AK-RUNSON: A crew card's line-up says under each crewmate what it runs on, its model and effort as its login's catalog names them, for a crew it proposes and a standing crew it offers alike, and a crewmate whose agent the Mate is not signed in to says the login it starts on instead; breaks: a lead starts on a large model at high effort while the card said nothing of it before the press", () => {
  // Synthetic logins: the Mate is signed in to the first agent only.
  const agentA = crewLogin("claudeAgent", "claudeAgent", "Agent A", [["model-x", "Model X"]]);
  const ask = parseCrewAsk(
    JSON.stringify({
      title: "Set up a crew for the guestbook",
      goal: "Give the guestbook hearts.",
      crew: [
        {
          name: "Ines",
          role: "lead",
          part: "Plans the hearts.",
          agent: "claude-code",
          model: "model-x",
          effort: "high",
        },
        { name: "Pax", role: "builder", part: "Builds the hearts.", agent: "codex" },
      ],
    }),
  )!;
  const places = { devHosts: ["appdev"], pools: [] };
  const members = crewCardHome({
    ask,
    seats: crewAskSeats(ask, [agentA], undefined, places, 0),
    places,
    mateTint: undefined,
  }).members;
  const [lead] = crewSnapshotFixture().crewmates;
  const notes = (standing: Parameters<typeof crewProposalSeats>[0]["standing"]) =>
    crewProposalSeats({ standing, members, mateTint: undefined, providers: [agentA] }).map(
      (seat) => [seat.name, seat.note],
    );
  expect([
    notes(null),
    notes({
      crewmates: [
        {
          ...lead!,
          displayName: "Nell",
          login: { ...lead!.login, label: "Agent A" },
          model: "model-x",
          effort: "high",
        },
      ],
      working: new Set(),
    }),
  ]).toEqual([
    [
      ["Ines", "Model X High"],
      ["Pax", "Agent A"],
    ],
    [["Nell", "Model X High"]],
  ]);
});

// witness: apps/web/src/components/ask/crewCard.logic.ts |   status === "applied" ? "named" : "new"; →   status === "off" ? "new" : "named";
it("AK-CREATE-NEW: A crew card's Create crew and Edit write under the crew's id only where that crew stands; a Mate with no crew standing gets a new crew the Mate names, never the placeholder id its view holds, which can be a removed crew's; breaks: Create crew on a Mate whose crew was removed is refused as a write to the removed crew", () => {
  expect(crewCardWrite("applied")).toBe("named");
  expect(crewCardWrite("none")).toBe("new");
  expect(crewCardWrite(null)).toBe("new");
});

// witness: apps/web/src/components/ask/crewAsk.logic.ts | runnable.filter((provider) => limitOf(provider) === null), → runnable,
it("AK-USEDUP: A crew card never starts a crewmate on an agent whose plan is used up: it starts on another login the Mate runs, naming the used-up agent and when its plan lifts, and with nothing else to run on it starts on none; breaks: Create crew starts the lead straight into Claude's weekly limit, with no word of it", () => {
  const [claude, codex] = CREW_AGENTS;
  const lifts = "2026-12-16T02:00:00.000Z";
  const usedUp = {
    ...claude!,
    usageLimits: {
      checkedAt: "2026-12-12T17:00:00.000Z",
      windows: [
        {
          id: "weekly",
          kind: "weekly" as const,
          label: "Weekly",
          usedPercent: 100,
          resetsAt: lifts,
        },
      ],
    },
  };
  const leadOnClaude = {
    name: "Lead",
    kind: "lead" as const,
    part: "Plans the README change.",
    agent: "claude-code",
    model: undefined,
    effort: undefined,
    host: undefined,
    setup: undefined,
    check: undefined,
  };
  const startsOn = (providers: ReadonlyArray<ServerProvider>) => {
    const runsOn = crewAskRunsOn(
      leadOnClaude,
      providers,
      undefined,
      Date.parse("2026-12-12T17:20:00.000Z"),
    );
    return [runsOn.login?.id ?? null, runsOn.limited?.until ?? null, runsOn.missing];
  };
  expect([startsOn([usedUp, codex!]), startsOn([usedUp])]).toEqual([
    ["codex", lifts, null],
    [null, lifts, null],
  ]);
});
