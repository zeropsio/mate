import type { MateShapeId, MateTintId } from "@t3tools/shared/brand";
import type { HqActivityEntry } from "@t3tools/shared/hqActivity";
import type { ComponentProps } from "react";
import type { ActivityPagesView } from "~/components/settings/ActivitySettings";
import type { ActivityPage } from "~/components/settings/activitySettings.logic";

import { minutesAgo } from "./time.fixtures";

function page(
  entries: ReadonlyArray<HqActivityEntry>,
  before: string | null = null,
  next: string | null = null,
): ActivityPage {
  return { before, read: { state: "known", stale: false, page: { entries, next } } };
}

const opened = {
  id: "opened",
  at: minutesAgo(18),
  action: "opened",
  outcome: "ok",
  actor: { kind: "person", userId: "avery-w" },
  appId: "sprig",
  repo: "web",
  number: 3,
  subjectId: null,
  subjectLabel: "Add a contact page",
  sha: null,
  endedAt: null,
} satisfies HqActivityEntry;

const members = new Map([
  ["avery-w", "Avery Park (avery@studio.example)"],
  ["avery-b", "Avery Park (87d135)"],
]);

export const sharedNameActivity = {
  names: {
    person: (id) => members.get(id),
    picture: () => null,
    mate: () => undefined,
    mateLook: () => undefined,
    project: () => undefined,
    application: () => undefined,
    listedByHq: null,
  },
  show: "people",
  onShow: () => {},
  onOlder: () => {},
  again: () => {},
  pages: [
    page([
      {
        ...opened,
        id: "merged",
        at: minutesAgo(7),
        action: "merged",
        actor: { kind: "person", userId: "avery-b" },
      },
      opened,
    ]),
  ],
} satisfies ComponentProps<typeof ActivityPagesView>;

const wrenOpened = {
  ...opened,
  id: "wren-opened",
  actor: { kind: "mate", mateProjectId: "mate-wren", forUserId: null },
} satisfies HqActivityEntry;

const mates = new Map([
  ["mate-wren", "Wren"],
  ["mate-mira", "Mira"],
]);
const projects = new Map([
  ["mate-wren", "Sprig - Wren"],
  ["mate-mira", "Sprig - Mira"],
]);

const namedActivity = {
  ...sharedNameActivity,
  names: {
    ...sharedNameActivity.names,
    mate: (id) => mates.get(id),
    project: (id) => projects.get(id),
    listedByHq: (id) => mates.has(id),
  },
  show: "everything",
  pages: [
    page([
      wrenOpened,
      {
        ...wrenOpened,
        id: "key-refused",
        at: minutesAgo(25),
        action: "project_key_revoked",
        actor: { kind: "core" },
        appId: null,
        repo: null,
        number: null,
        subjectId: "b1c2d3e4f5g6h7i8j9k0l1",
        subjectLabel: null,
      },
    ]),
  ],
} satisfies ComponentProps<typeof ActivityPagesView>;

export const productNameActivity = {
  kind: "arrival",
  initial: {
    ...namedActivity,
    names: { ...sharedNameActivity.names, project: namedActivity.names.project },
  },
  props: namedActivity,
} as const;

const operatorCommand = {
  ...wrenOpened,
  actor: { kind: "operator" },
  appId: null,
  repo: null,
  number: null,
  subjectId: "mate-wren",
} satisfies HqActivityEntry;

/** An operator's diagnostic sessions on a Mate between a restart, each one entry for its many reads. */
export const diagnosticActivity = {
  ...namedActivity,
  pages: [
    page([
      {
        ...operatorCommand,
        id: "session-short",
        at: minutesAgo(6),
        action: "diagnostic_session",
        subjectLabel: "journal",
        endedAt: minutesAgo(6),
      },
      {
        ...operatorCommand,
        id: "restart",
        at: minutesAgo(30),
        action: "mate_command_run",
        subjectLabel: "restart",
      },
      {
        ...operatorCommand,
        id: "session-long",
        at: minutesAgo(118),
        action: "diagnostic_session",
        subjectLabel: "conversations,directory,files,journal,state",
        endedAt: minutesAgo(31),
      },
    ]),
  ],
} satisfies ComponentProps<typeof ActivityPagesView>;

const crew = new Map([
  ["nina", "Nina"],
  ["ben", "Ben"],
  ["iva", "Iva"],
]);
const crewMates = new Map<
  string,
  { readonly name: string; readonly tint: MateTintId; readonly shape: MateShapeId }
>([
  ["mate-lark", { name: "Lark", tint: "sky", shape: "pick" }],
  ["mate-pip", { name: "Pip", tint: "olive", shape: "clover" }],
  ["mate-fen", { name: "Fen", tint: "amber", shape: "hexagon" }],
  ["mate-wren", { name: "Wren", tint: "violet", shape: "gem" }],
  ["mate-moss", { name: "Moss", tint: "coral", shape: "pentagon" }],
]);

const crewNames = {
  person: (id) => crew.get(id),
  picture: () => null,
  mate: (id) => crewMates.get(id)?.name,
  mateLook: (id) => {
    const mate = crewMates.get(id);
    return mate === undefined ? undefined : { tint: mate.tint, shape: mate.shape };
  },
  project: () => undefined,
  application: (id) => ({ "app-shop": "Plant Shop" })[id],
  listedByHq: null,
} satisfies ComponentProps<typeof ActivityPagesView>["names"];

const act = (
  id: string,
  minutes: number,
  action: string,
  actor: HqActivityEntry["actor"],
  more: Partial<HqActivityEntry> = {},
): HqActivityEntry => ({
  id,
  at: minutesAgo(minutes),
  action,
  outcome: "ok",
  actor,
  appId: null,
  repo: null,
  number: null,
  subjectId: null,
  subjectLabel: null,
  sha: null,
  endedAt: null,
  ...more,
});

const mateActor = (id: string) => ({ kind: "mate", mateProjectId: id, forUserId: null }) as const;
const operator = { kind: "operator" } as const;

/** A day of the organization: people, Mates, HQ and an operator, an operator's restart of many Mates one entry. */
const crewDay = [
  act("lark-opened", 12, "opened", mateActor("mate-lark"), {
    number: 12,
    repo: "plant-shop",
    subjectLabel: "Keep the cart between visits",
  }),
  act(
    "ben-merged",
    46,
    "merged",
    { kind: "person", userId: "ben" },
    {
      number: 11,
      repo: "ferry-times",
      subjectLabel: "Winter timetable",
    },
  ),
  ...["mate-pip", "mate-fen", "mate-wren"].map((mate, index) =>
    act(`restart-${mate}`, 200, "mate_command_run", operator, {
      at: new Date(Date.parse(minutesAgo(200)) - index * 2_000).toISOString(),
      subjectId: mate,
      subjectLabel: "restart",
    }),
  ),
  act("operator-session", 260, "diagnostic_session", operator, {
    subjectId: "mate-fen",
    subjectLabel: "files",
    endedAt: minutesAgo(259),
  }),
  act(
    "iva-revealed",
    1500,
    "value_revealed",
    { kind: "person", userId: "iva" },
    {
      outcome: "refused",
    },
  ),
  act(
    "github-switch",
    1560,
    "main_branch_switched",
    { kind: "github" },
    {
      repo: "plant-shop",
      was: "main",
      now: "trunk",
    },
  ),
  act(
    "hq-revoked",
    1620,
    "project_key_revoked",
    { kind: "core" },
    {
      subjectId: "mate-moss",
    },
  ),
];

const nina = { kind: "person", userId: "nina" } as const;
const ben = { kind: "person", userId: "ben" } as const;
const iva = { kind: "person", userId: "iva" } as const;
const onLark = { subjectId: "mate-lark", subjectLabel: "Lark" };
const onPip = { subjectId: "mate-pip", subjectLabel: "Pip" };

/** What people do with Mates and projects, one of it by an access token and one still without an end. */
const peopleDay = [
  act("shop-released", 1, "released", nina, { appId: "app-shop", subjectLabel: "v1.4" }),
  act("shop-again", 2, "deploy_repeated", ben, {
    appId: "app-shop",
    subjectLabel: "Production",
    now: "api",
  }),
  act("lark-restarted", 3, "mate_restarted", nina, { ...onLark, outcome: "unknown" }),
  act("lark-stopped", 41, "mate_stopped", ben, onLark),
  act("pip-stopped", 66, "mate_stopped", { kind: "token" }, onPip),
  act("pip-handed", 95, "mate_handed_over", nina, { ...onPip, aboutUserId: "iva" }),
  act("moss-added", 130, "mate_created", iva, { subjectId: "mate-moss", subjectLabel: "Moss" }),
  act("stage-added", 170, "environment_created", ben, { subjectLabel: "Plant Shop Stage" }),
  act("invited", 200, "person_invited", nina, {
    subjectLabel: "Plant Shop",
    now: "BASIC_USER",
  }),
  act("shop-returned", 215, "released", ben, {
    appId: "app-shop",
    subjectLabel: "v1.3",
    now: "v1.1",
  }),
  act("shop-mergers", 230, "merge_limited", nina, { subjectLabel: "Plant Shop" }),
  act("slack-channel", 240, "slack_channel_set", nina, {
    appId: "app-shop",
    subjectLabel: "feedback",
    was: "none",
    now: "outside",
  }),
  act("key-saved", 250, "ai_key_set", nina, { subjectLabel: "nebius" }),
  act("github-app", 260, "github_connected", nina, { subjectLabel: "plant-shop-mates" }),
  act("updates-off", 270, "automatic_updates_off", nina),
  act("app-connected", 272, "assistant_connected", ben, { subjectLabel: "ChatGPT" }),
  act("app-removed", 274, "assistant_removed", ben, { subjectLabel: "Claude Code" }),
  act("apps-off", 276, "assistants_off", nina),
  act("apps-allowed", 278, "assistants_allowed", nina),
  act("wren-renamed", 1500, "mate_renamed", iva, {
    subjectId: "mate-wren",
    subjectLabel: "Wren",
    was: "Willow",
    now: "Wren",
  }),
  act("api-moved", 1520, "project_moved", ben, {
    subjectId: "plain-api",
    subjectLabel: "Label Printer",
    was: "Ferry Times",
    now: "Plant Shop",
  }),
  act("shop-live", 1540, "put_live", ben, {
    subjectLabel: "Plant Shop",
    outcome: "needs_review",
  }),
  act("tea-cancelled", 1570, "mate_created", iva, { subjectLabel: "Tea", outcome: "cancelled" }),
  act("dax-deleted", 1600, "mate_deleted", nina, { subjectId: "mate-dax", subjectLabel: "Dax" }),
  act("project-deleted", 1660, "application_deleted", nina, { subjectLabel: "Ferry Times" }),
];

const onWren = { subjectId: "mate-wren", subjectLabel: "Wren" };
const nobodyKnown = { ...onWren, unknownWho: true };
const after = (minutes: number, length: number) => ({ endedAt: minutesAgo(minutes - length) });

/** Who came into a Mate's computer and which way, who changed it at Zerops, and when nobody watched. */
const visitsDay = [
  act(
    "wren-in",
    9,
    "mate_entered",
    { kind: "core" },
    {
      ...nobodyKnown,
      way: "ssh",
      seenAt: minutesAgo(1),
    },
  ),
  act("wren-operator", 24, "operator_entry", operator, {
    ...onWren,
    ...after(24, 6),
    why: "Its update has stood since the morning",
  }),
  act("wren-restart", 26, "mate_command_run", operator, {
    subjectId: "mate-wren",
    subjectLabel: "restart",
    why: "Its update has stood since the morning",
  }),
  act(
    "wren-knock",
    58,
    "mate_knocked",
    { kind: "core" },
    {
      ...onWren,
      fromService: "worker",
      times: 214,
      seenAt: minutesAgo(40),
    },
  ),
  act(
    "wren-files",
    90,
    "mate_entered",
    { kind: "core" },
    {
      ...nobodyKnown,
      ...after(90, 4),
      way: "zerops",
    },
  ),
  act("wren-variables", 118, "mate_variables_changed", ben, { ...onWren, now: "mate" }),
  act("wren-deployed", 121, "mate_deployed", { kind: "token" }, onWren),
  act(
    "wren-unwatched",
    1500,
    "mate_unwatched",
    { kind: "core" },
    {
      ...onWren,
      ...after(1500, 4),
      now: "entries",
    },
  ),
  act(
    "wren-unread",
    9000,
    "mate_unwatched",
    { kind: "core" },
    {
      ...onWren,
      ...after(9000, 7200),
      now: "changes",
    },
  ),
];

const feed = (
  pages: ReadonlyArray<ActivityPage>,
  show: ComponentProps<typeof ActivityPagesView>["show"] = "everything",
) =>
  ({
    show,
    onShow: () => {},
    names: crewNames,
    onOlder: () => {},
    again: () => {},
    pages,
  }) satisfies ComponentProps<typeof ActivityPagesView>;

export const crewActivity = feed([page(crewDay)]);
export const visitsActivity = feed([page(visitsDay)]);
export const peopleActivity = feed([page(peopleDay)], "people");
export const readingActivity = feed([{ before: null, read: { state: "reading" } }]);
export const failedActivity = feed([
  { before: null, read: { state: "failed", words: "Couldn't read the activity." } },
]);
export const withheldActivity = feed([{ before: null, read: { state: "withheld" } }]);
export const emptyActivity = feed([page([])]);
export const peopleEmptyActivity = feed([page([])], "people");
export const staleActivity = feed([
  { before: null, read: { state: "known", stale: true, page: { entries: crewDay, next: null } } },
]);
export const olderActivity = feed([page(crewDay.slice(0, 4), null, "older")]);
export const olderReadingActivity = feed([
  page(crewDay.slice(0, 4), null, "older"),
  { before: "older", read: { state: "reading" } },
]);
export const olderFailedActivity = feed([
  page(crewDay.slice(0, 4), null, "older"),
  { before: "older", read: { state: "failed", words: "Couldn't read older activity." } },
]);
