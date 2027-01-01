/**
 * Every sentence a change's card can carry, said with names as long as people give them: the card
 * shows each of them whole at every width (`scripts/kit-render.ts` measures it).
 */
import { type Example, examples } from "../../__fixtures__/changeWords.ts";
import { wordsOfChange } from "../../changeWords.ts";
import { type ExampleWork, HQ_OFFERS, hqSays } from "./exampleWork.ts";
import { checkWords } from "../checkWords.ts";
import { handOffers } from "@t3tools/shared/__fixtures__/changeOffers";
import type { HqChangePress } from "@t3tools/shared/hqChanges";

const MATE = "Montgomery Ray";
const DIDNT_MERGE = {
  label: "Didn’t merge",
  line: "It needs another try.",
  tone: "danger",
  moving: false,
} as const;
const PEOPLE = new Map([
  ["a", "Dana Novak"],
  ["b", "Christopher Bennett"],
  ["c", "Alexandra Whitfield"],
]);
const NAMES = new Map([
  ["api", "partner-portal-web"],
  ["ui", "inventorystage"],
  ["CI", "build-and-deploy"],
]);
const TITLE = "Order confirmation emails again";

/** The example with its short names replaced; what it computes stays. */
function long<T>(value: T): T {
  if (typeof value === "string")
    return (NAMES.get(value) ?? value.replaceAll(/\bMate\b/gu, MATE)) as T;
  if (Array.isArray(value)) return value.map(long) as T;
  if (value !== null && typeof value === "object")
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, long(item)])) as T;
  return value;
}

const draft = { side: "draft" };
const change = { side: "change" };

/** A check that ended failed in one of two parts, as HQ's record of it reads. */
function failed(origin: "accept" | "rebuild", reason: string, detail?: string) {
  const part = { part: "api", repo: "api", setup: "api", role: "changed", phase: "build" } as const;
  const says = { word: "failed", label: "Check failed", line: "Failed.", tone: "danger" } as const;
  return checkWords(
    {
      id: "b",
      origin,
      parts: [
        { ...part, part: NAMES.get("api")!, outcome: "failed", ...(detail && { reason: detail }) },
        { ...part, part: NAMES.get("ui")!, outcome: "ok" },
      ],
      check: {
        says: { ...says, moving: false, since: null, seen: null },
        reason,
        total: null,
        done: null,
      },
    },
    { mate: MATE },
  );
}
const FAILURES = [
  failed("accept", "build"),
  failed("accept", "deploy"),
  failed("accept", "health"),
  failed("accept", "build", "12 tests failed"),
  failed("accept", "build", "merge conflict: src/routes/checkout.tsx"),
];

/** What stands beside the shared table: a Mate at work, a failed check's cause, each refused merge. */
const more: readonly Omit<Example, "expected">[] = [
  ...(["changing", "holds", "paused"] as const).flatMap((at) => [
    { word: "ready", facts: draft, acts: ["accept"] as const, work: { at, seen: null } },
    {
      word: "ready",
      facts: draft,
      acts: ["accept"] as const,
      work: { at, seen: "2026-12-30T12:00:00Z", resumes: "2026-12-30T14:05:00Z" },
      edge: { offline: true },
    },
  ]),
  ...FAILURES.flatMap((check) => [
    {
      word: "failed-people",
      facts: draft,
      next: { who: ["a"], move: "accept" } as const,
      edge: { check },
    },
    { word: "failed-mate", facts: draft, edge: { check } },
  ]),
  { word: "rule-stopped", facts: { ...draft, reason: "limit" }, acts: ["accept", "try-again"] },
  {
    word: "github-off",
    facts: { ...change, repos: ["api"], reason: "archived" },
    next: { who: "structure-writers", move: "unarchive", why: "repository" },
    edge: { repositoryAct: "unarchive" },
  },
  { word: "pushed-to", facts: { ...draft, by: "a" } },
  ...[
    "main_moved",
    "conflict",
    "too_large",
    "unrelated",
    "github_branch_not_in_step",
    "github_wrong_base",
    "github_checks_required",
    "github_blocked",
    "github_refused",
    "github_unreachable",
    "recipe_validation_invalid",
    "recipe_validation_unavailable",
  ].map((reason) => ({
    word: "not-merged",
    facts: { ...change, reason },
    edge: { mergeRefusal: { reason } },
  })),
  ...["not_installed", "replaced", "needs_owner_seal", "ambiguous", "app_gone"].map((access) => ({
    word: "not-merged",
    facts: { ...change, reason: "github_refused" },
    edge: { mergeRefusal: { reason: "github_refused", cause: { step: "token", access } } },
  })),
];

/** Who may press what the word offers, and one who only watches it. */
const READERS = [
  { reader: "a", watches: false },
  { reader: "c", watches: true },
];

/** The works the sentences stand on, one for each side of the change. */
export function sentences(draft: ExampleWork, change: ExampleWork): readonly ExampleWork[] {
  const seen = new Set<string>();
  const all = [...examples, ...more].flatMap((example) =>
    READERS.map((seat) => ({ ...example, ...seat })),
  );
  return all.flatMap((example) => {
    const { reader, watches, word, acts, next = null, work, edge, since = null } = example;
    const facts = long(example.facts);
    const order: HqChangePress[] = [
      ...(watches ? [] : (HQ_OFFERS[word as keyof typeof HQ_OFFERS] ?? acts ?? [])),
      "review",
    ];
    const refused = word === "not-merged" && facts.reason !== "held_work_dropped";
    const says = (refused ? DIDNT_MERGE : hqSays(word)) ?? {
      label: word,
      line: "",
      tone: "warning",
      moving: false,
    };
    const reading = wordsOfChange(
      {
        said: { ...handOffers(...order), facts, now: { ...says, word, since, seen: null } },
        next,
        ...(work && { mateWork: work }),
      },
      {
        reader,
        now: Date.parse("2026-12-30T12:00:00Z"),
        when: () => "2 minutes ago",
        time: () => "14:05",
        ...long(edge),
        mate: MATE,
        person: (id) => PEOPLE.get(id),
        related: () => ({ title: TITLE, accept: true }),
      },
    );
    if (!reading || reading.now.line === "") return [];
    const key = `${reading.now.label} ${reading.now.line}`;
    if (seen.has(key)) return [];
    seen.add(key);
    const on = facts.side === "draft" ? draft : change;
    const check = edge?.check && long(edge.check);
    return [
      {
        ...on,
        mate: { ...on.mate, name: MATE },
        offered: { waits: false, order, reading, check, accepts: [], mergeAsking: undefined },
      },
    ];
  });
}
