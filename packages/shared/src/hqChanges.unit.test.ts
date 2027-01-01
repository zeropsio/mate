import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { expect, it } from "vite-plus/test";
import { RecipeTierResponse } from "./hqRecipe.ts";
import { HqChange, HqChangeStanding } from "./hqChanges.ts";
import { HqMoveOffersMessage, HqNavigationChange, HqNavigationReleaseOffer } from "./hqStream.ts";

// witness: packages/shared/src/hqStream.ts | changeCount: Schema.Int, → changeCount: Schema.optionalKey(Schema.Int),
it("SH43: An HQ release offer includes its change count even while the summary is pending", () => {
  const decode = Schema.decodeUnknownSync(HqNavigationReleaseOffer);
  const summary = { subjects: [], total: 0, more: 0, atLeast: false };
  const offer = {
    head: null,
    suggestion: "v0.1.0",
    summary,
    summaryRead: "pending",
    gate: { allow: false, reason: "Reading what a release would carry…" },
    releaser: { allow: true },
    inFlight: null,
    fromRoot: false,
    repos: [],
  };
  expect(() => decode(offer)).toThrow(/changeCount/);
  expect(decode({ ...offer, summary: { ...summary, changeCount: 0 } }).summary.changeCount).toBe(0);
});

// witness: packages/shared/src/hqChanges.ts | kind: Schema.Literal("rebuilding"), → kind: Schema.Literal("rebuilding"), reason: Schema.String,
it("SH34: HQ can name an accepted change's running Rebuild without clearing its offered Stop", () => {
  const building = {
    repos: [{ repo: "web", hasHead: true }],
    number: 7,
    title: "Colours",
    mateProjectId: "mate",
    state: "open",
    updatedAt: "2026-11-28T10:00:00Z",
    standing: { draft: null, change: { kind: "rebuilding" } },
    may: ["review", "stop", "drop"],
    asks: false,
    open: null,
  };
  const read = Schema.decodeUnknownSync(HqNavigationChange);
  expect(read(building)).toEqual(building);
  expect(
    read({ ...building, standing: { draft: { kind: "rebuilding" }, change: null } }),
  ).toMatchObject({
    standing: { draft: { kind: "unknown" }, change: null },
    may: building.may,
  });
});

// witness: packages/shared/src/hqChanges.ts |   Schema.Literals(["then merges", "then puts live", CLASHES_WITH_MAIN]), →   Schema.Literals(["then puts live", CLASHES_WITH_MAIN]),
it("SH25: Change standing keeps HQ's notes for an acceptance that will merge and a merge made by rule; breaks: the strip cannot say which work moves automatically", () => {
  const accepting = {
    draft: { kind: "accepting", reason: "building", note: "then merges" },
    change: null,
  };
  const merged = { draft: null, change: { kind: "merged", reason: "in Mate", note: "by rule" } };
  const read = Schema.decodeUnknownSync(HqChangeStanding);
  expect(read(accepting)).toEqual(accepting);
  expect(read(merged)).toEqual(merged);
});

// witness: packages/shared/src/hqChanges.ts | reason: Schema.Literals(["checks", "review", "base", "setup"]), → reason: Schema.Literals(["checks", "review", "base"]),
it("SH-SETUP-WAIT: Change navigation keeps HQ's wait for setup, the change that brings it and its next move; breaks: a change waiting for setup reads as unknown and loses its Merge and the words of what it waits for", () => {
  const waiting = {
    repos: [{ repo: "group", hasHead: true }],
    number: 14,
    title: "Scale the database",
    mateProjectId: "mate",
    state: "open",
    updatedAt: "2026-11-28T10:00:00Z",
    standing: { draft: null, change: { kind: "merge-waits", reason: "setup", with: 12 } },
    may: ["review", "merge", "drop"],
    asks: false,
    open: null,
    next: { who: null, move: "wait-setup" },
  };
  expect(Schema.decodeUnknownSync(HqNavigationChange)(waiting)).toEqual(waiting);
});

// witness: packages/shared/src/hqChangeSaid.ts | Schema.Union([Schema.Null, HqChangeNext, UnreadChangeNext]) → Schema.Union([Schema.Null, HqChangeNext])
it("SH-NEXT-UNKNOWN: A change whose next move this build does not know is read, with its standing and what HQ offers on it, its next move `null`, and a known one is kept whole; breaks: a word HQ adds takes the change off the page of the day before", () => {
  const listed = {
    repos: [{ repo: "web", hasHead: true }],
    number: 14,
    title: "Opening hours",
    mateProjectId: "mate",
    state: "open",
    updatedAt: "2026-11-28T10:00:00Z",
    standing: { draft: null, change: { kind: "mergeable" } },
    may: ["review", "merge", "drop"],
    asks: true,
    open: null,
  };
  const { repos: _listed, ...shared } = listed;
  const whole = {
    ...shared,
    appId: "app",
    repos: [
      {
        repo: "web",
        head: "b".repeat(40),
        mergedSha: null,
        landedHead: null,
        mergeability: "clean",
        behind: false,
      },
    ],
    body: "",
    openedAt: "2026-11-28T09:00:00Z",
    mergedAt: null,
    closedAt: null,
    comments: 0,
  };
  const known = { who: "mate", move: "describe", waitsAnswer: true };
  const read = (next: unknown) => [
    Option.getOrNull(Schema.decodeUnknownOption(HqNavigationChange)({ ...listed, next })),
    Option.getOrNull(Schema.decodeUnknownOption(HqChange)({ ...whole, next })),
  ];
  const kept = { standing: listed.standing, may: listed.may, asks: true };
  for (const next of [
    { who: ["dana"], move: "a-word-of-tomorrow" },
    { who: "a-role-of-tomorrow", move: "merge" },
  ])
    for (const change of read(next)) expect(change).toMatchObject({ ...kept, next: null });
  for (const change of read(known)) expect(change).toMatchObject({ ...kept, next: known });
  for (const move of ["install", "accept-installation", "resume-installation", "check"]) {
    const next = { who: "structure-writers", move };
    for (const change of read(next)) expect(change?.next).toEqual(next);
  }
});

// witness: packages/shared/src/hqChanges.ts | notes: Schema.optionalKey(Schema.Array(Schema.Literal("checks state"))), → notes: Schema.optionalKey(Schema.Array(Schema.Literals(["checks state", "accepted by rule"]))),
it("SH36: A mergeable standing keeps HQ's current notes and does not read the retired rule note as mergeable", () => {
  const read = Schema.decodeUnknownSync(HqChangeStanding);
  const notes = ["checks state"];
  const standing = { draft: null, change: { kind: "mergeable", notes } };
  expect(read(standing)).toEqual(standing);
  expect(
    read({ ...standing, change: { ...standing.change, notes: [...notes, "accepted by rule"] } })
      .change,
  ).toEqual({ kind: "unknown" });
});

// witness: packages/shared/src/hqChanges.ts | const HqChangeNotice = Schema.Literals(["waiting", "taken"]); → const HqChangeNotice = Schema.Literals(["taken"]);
it("SH29: Change standing keeps HQ's notice receipt on either side of a failed Preview", () => {
  const read = Schema.decodeUnknownSync(HqChangeStanding);
  for (const notice of ["waiting", "taken"] as const) {
    const standing = {
      draft: { kind: "failed", notice },
      change: { kind: "rebuild-failed", notice },
    };
    expect(read(standing)).toEqual(standing);
  }
});

// witness: packages/shared/src/hqChanges.ts | heldBy: Schema.optionalKey(ChangeNumber), → heldBy: Schema.optionalKey(Schema.String),
it("SH26: Change navigation keeps HQ's declared base, holdings, carrier and omissions; breaks: the Preview and the review describe different work", () => {
  const relations = {
    base: { number: 12, version: 2, behind: true },
    holds: [
      { number: 12, admitted: "base" },
      { number: 13, admitted: "combined" },
      { number: 14, admitted: "none" },
    ],
    heldBy: 17,
    without: [11],
  };
  const change = {
    repos: [{ repo: "code", hasHead: true }],
    number: 15,
    mateProjectId: "mate",
    title: "Footer",
    state: "open",
    updatedAt: "2026-11-28T10:00:00Z",
    standing: { draft: null, change: null },
    may: [],
    asks: false,
    open: null,
  };
  const read = Schema.decodeUnknownSync(HqNavigationChange);
  expect(read(change)).toEqual(change);
  expect(Schema.decodeUnknownOption(HqNavigationChange)({ ...change, ...relations })).toMatchObject(
    {
      _tag: "Some",
      value: relations,
    },
  );
});

// witness: packages/shared/src/hqChanges.ts | Schema.Struct({ kind: Schema.Literal("main-moved"), repo: RepoName, repos: SideRepos }), → Schema.Struct({ kind: Schema.Literal("main-moved") }),
it("SH58: Change standing keeps the repository HQ names on a recheck and on a version checked on a moved main; breaks: the words cannot say whose main moved", () => {
  const read = Schema.decodeUnknownSync(HqChangeStanding);
  for (const change of [
    { kind: "rebuilding", repo: "api" },
    { kind: "main-moved", repo: "api" },
  ] as const) {
    const standing = { draft: null, change };
    expect(read(standing)).toEqual(standing);
  }
});

// witness: packages/shared/src/hqStream.ts | services: Schema.optionalKey(HqMoveServices), → needs: Schema.optionalKey(HqMoveServices),
it("SH-MOVESERVICES: A move offer keeps the declaration and service type for each destination", () => {
  const services = { app: [{ hostname: "cache", type: "valkey@7.2", definition: "a".repeat(64) }] };
  const message = {
    type: "move-offers",
    requestId: "move",
    projectId: "project",
    moveTo: { app: ["mate"] },
    services,
  };
  expect(Schema.decodeUnknownSync(HqMoveOffersMessage)(message)).toEqual(message);
});

// witness: packages/shared/src/hqTierFacts.ts | copies: Count, → copies: Schema.Number,
it("SH-PJ-WAIT: A malformed service or a partial list beside a failure cannot stand as a complete setup", () => {
  const decode = Schema.decodeUnknownOption(RecipeTierResponse);
  const tier = {
    state: "present",
    mainHead: "a".repeat(40),
    importYaml: "services: [{hostname: cache, type: 'valkey@7.2'}]",
  };
  const service = {
    hostname: "cache",
    type: "valkey@7.2",
    role: "managed",
    available: false,
    copies: 1,
  };
  const facts = { services: [service], corePackage: "LIGHT" };
  for (const tierFacts of [
    { ...facts, services: [service, { ...service, hostname: "db", copies: 2.5 }] },
    { ...facts, services: [{ ...service, role: "app", repo: "app" }] },
    { ...facts, servicesUnread: "invalid" },
    { ...facts, services: [service, service] },
  ])
    expect(Option.isNone(decode({ ...tier, tierFacts }))).toBe(true);
  for (const tierFacts of [facts, { ...facts, services: [] }, { servicesUnread: "not_yaml" }]) {
    const value = { ...tier, tierFacts };
    expect(Schema.decodeUnknownSync(RecipeTierResponse)(value)).toEqual(value);
  }
});
