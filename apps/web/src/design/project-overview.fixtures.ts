/**
 * The Overview's answers for the design flow, beside the place rows (`project-places`), Dev's work
 * (`project-work`) and the Mates' cards (`project-mates`): each record's next step, Access,
 * Spend and repository lines, from the production projects read on 2026-12-09.
 */
import type { ProjectStep } from "@t3tools/client-runtime/data/projections/place";
import type {
  RepositoryLine,
  RepositoryLinesRead,
} from "@t3tools/client-runtime/data/projections/project";
import type { MateCardState } from "@t3tools/client-runtime/data/mateCard";

import type { OverviewAccess, OverviewSpend } from "~/components/settingsNext/overview/Overview";

import { matesFixtures, mate, OPERATE, RUNNING, type MatesRecord } from "./project-mates.fixtures";
import type { PlaceRowsRecord } from "./project-places.fixtures";

const DAY_MS = 86_400_000;
const TODAY_MS = Date.parse("2026-12-09T12:00:00.000Z");
/** Weekdays cost, weekends rest: the shape of a month of a project's spend. */
const SHAPE = [
  0, 0, 1, 2, 1, 3, 1, 0, 0, 2, 3, 1, 0, 0, 1, 2, 4, 2, 1, 0.5, 0, 0, 1, 2, 4, 2, 1.5, 0, 0, 1,
];
const SHAPE_SUM = SHAPE.reduce((sum, weight) => sum + weight, 0);

/** A month's spend over its parts, spread on a month's shape: the Spend card's answer. */
export function spentOver(parts: {
  readonly production: number;
  readonly stages: number;
  readonly mates: number;
}): OverviewSpend {
  const totalUsd = parts.production + parts.stages + parts.mates;
  const days = SHAPE.map((weight, at) => {
    const usd = (totalUsd * weight) / SHAPE_SUM;
    return {
      day: new Date(TODAY_MS - (SHAPE.length - 1 - at) * DAY_MS).toISOString().slice(0, 10),
      computeUsd: usd,
      tokensUsd: 0,
      totalUsd: usd,
    };
  });
  return {
    kind: "spent",
    parts,
    series: {
      days,
      computeUsd: totalUsd,
      tokensUsd: 0,
      totalUsd,
      total: `${totalUsd.toFixed(2)}`,
      averageUsd: totalUsd / days.length,
      maxUsd: Math.max(...days.map((day) => day.totalUsd)),
      todayIndex: days.length - 1,
    },
  };
}

const people = (names: ReadonlyArray<string>): OverviewAccess => ({
  kind: "people",
  people: names.length,
  faces: names.map((name) => ({ key: name, name, avatarUrl: null })),
  granted: 0,
  merging: "Everyone working here can merge and release",
});
const MATE_SRO = people([
  "Karlos",
  "Ales",
  "Emil",
  ...Array.from({ length: 13 }, (_, at) => `Person ${at + 1}`),
]);
const KRLS = people(["Karlos", "Dispo Two", "Karel"]);

const repo = (name: string, line: string, tone?: RepositoryLine["tone"]): RepositoryLine => ({
  name,
  line,
  text: line,
  tone,
  destination: undefined,
  destinationHref: undefined,
  outOfSync: tone !== undefined,
  fix: undefined,
});
const lines = (...each: ReadonlyArray<RepositoryLine>): RepositoryLinesRead => {
  const [first] = each;
  return {
    read: "known",
    lines: each,
    together:
      first !== undefined && each.length > 1 && each.every(({ line }) => line === first.line)
        ? `All ${first.line.charAt(0).toLowerCase()}${first.line.slice(1)}`
        : undefined,
  };
};
const KEPT = "Kept in Mate";

const board = (work: string) => ({ kind: "board", work }) as const;

const signIn: MateCardState = {
  word: "Needs sign-in",
  tone: "warning",
  cause: "Its agent is signed out",
  fix: { verb: "signIn", label: "Sign in", offered: true, who: undefined },
};

/** Mates the Mates tab's records do not hold, by record. */
const ownMates = {
  kanboard: {
    whoseTogether: undefined,
    add: true,
    cards: [
      mate("Tam", "sky", "squircle", {
        whose: "Yours",
        work: "#4 Redesign the Kanban board",
        reach: OPERATE,
      }),
    ],
  },
  xyz: {
    whoseTogether: undefined,
    add: true,
    cards: [
      mate("Toby", "amber", "clover", { whose: "Yours", reach: OPERATE }, signIn),
      mate("Lux", "violet", "gem", { whose: "Automated", automated: true }),
      mate("Gael", "coral", "pentagon", { whose: "Automated", automated: true }),
    ],
  },
  nebius: {
    whoseTogether: undefined,
    add: true,
    cards: [
      mate("Mira", "violet", "gem", { whose: "Ales’s" }),
      mate("Ines", "sky", "squircle", {
        whose: "Automated",
        automated: true,
        work: "4 Drafts open",
      }),
      mate("Raya", "olive", "clover", {
        whose: "Automated",
        automated: true,
        work: "2 Drafts open",
      }),
    ],
  },
  noibit: {
    whoseTogether: undefined,
    add: true,
    cards: [
      mate(
        "Emil",
        "amber",
        "clover",
        { whose: "Petr’s", work: "3 Drafts open" },
        { ...RUNNING, word: "Paused until 3:40 PM", tone: "warning" },
      ),
    ],
  },
  zit: {
    whoseTogether: undefined,
    add: true,
    cards: [mate("Theo", "sky", "gem", { whose: "Yours", reach: OPERATE })],
  },
  p2red: {
    whoseTogether: undefined,
    add: true,
    cards: [mate("Red", "coral", "squircle", { whose: "Yours", reach: OPERATE })],
  },
  p2empty: { whoseTogether: undefined, add: true, cards: [] },
} as const satisfies Readonly<Record<string, MatesRecord>>;

export interface OverviewRecord {
  /** The record whose place rows and Dev's work the Overview draws. */
  readonly places: PlaceRowsRecord;
  readonly step: ProjectStep | undefined;
  readonly mates: MatesRecord;
  readonly access: OverviewAccess;
  readonly spend: OverviewSpend;
  readonly code: RepositoryLinesRead;
}

export const overviewRecords = {
  kanboard: {
    places: "kanboard",
    step: {
      kind: "ready",
      title: "Open #4: it is ready to try",
      line: "Redesign the Kanban board.",
      action: "Open #4",
      target: board("c:kanboard:4"),
    },
    mates: ownMates.kanboard,
    access: MATE_SRO,
    spend: spentOver({ production: 2.12, stages: 1.4, mates: 3.84 }),
    code: lines(repo("kanboard", "Kept in Mate · 1 open change, ready to try")),
  },
  mateweb: {
    places: "mateweb",
    step: {
      kind: "ready",
      title: "Open #69: it waits on you",
      line: "Design kit pages scroll; the kit shows a two-paragraph thought.",
      action: "Open #69",
      target: board("c:webdev:69"),
    },
    mates: matesFixtures.mateweb,
    access: MATE_SRO,
    spend: spentOver({ production: 0, stages: 0, mates: 236.32 }),
    code: lines(repo("webdev", "zeropsio/mate · pushed 2 hours ago")),
  },
  xyz: {
    places: "xyz",
    step: {
      kind: "failing",
      title: "Production’s deploy failed",
      line: "Production couldn't deploy v1.0.7, so v1.0.6 still runs.",
      action: "Ask Toby to fix it",
      target: { kind: "fix" },
    },
    mates: ownMates.xyz,
    access: MATE_SRO,
    spend: spentOver({ production: 18.4, stages: 6.1, mates: 38.64 }),
    code: lines(repo("appdev", KEPT)),
  },
  nebius: {
    places: "nebius",
    step: {
      kind: "release",
      title: "Release v0.1.5: it is ready to go live",
      line: "It brings #16 Show the current year in the footer's copyright line.",
      action: "Release v0.1.5",
      target: { kind: "release" },
    },
    mates: ownMates.nebius,
    access: MATE_SRO,
    spend: spentOver({ production: 21.7, stages: 9.35, mates: 48.44 }),
    code: lines(
      repo(
        "appdev",
        "GitHub disconnected: the GitHub app it went through is no longer in Mate s.r.o. · 6 changes can't merge",
        "danger",
      ),
    ),
  },
  noibit: {
    places: "noibit",
    step: {
      kind: "ready",
      title: "Open #11: it is ready to try",
      line: "Home page for production: no tweak panel, no SCROLL in the last beat. 2 more on the Board.",
      action: "Open #11",
      target: board("c:web:11"),
    },
    mates: ownMates.noibit,
    access: MATE_SRO,
    spend: spentOver({ production: 0, stages: 0, mates: 22.27 }),
    code: lines(repo("web", KEPT), repo("api", KEPT)),
  },
  zit: {
    places: "zit",
    step: undefined,
    mates: ownMates.zit,
    access: MATE_SRO,
    spend: spentOver({ production: 0, stages: 11.2, mates: 34.74 }),
    code: lines(
      repo("weather", KEPT),
      repo("zit", "Stopped Dec 2 · GitHub refused the token", "danger"),
    ),
  },
  p2red: {
    places: "p2red",
    step: {
      kind: "failing",
      title: "Production’s deploy failed",
      line: "The app didn't answer on port 3000. Stage's build failed the same way.",
      action: "Ask Red to fix it",
      target: { kind: "fix" },
    },
    mates: ownMates.p2red,
    access: KRLS,
    spend: spentOver({ production: 0.61, stages: 0.44, mates: 1.97 }),
    code: lines(repo("app", KEPT)),
  },
  p2team: {
    places: "p2team",
    step: {
      kind: "board",
      title: "Open “Add a 404 page”: it waits on you",
      line: "1 more on the Board.",
      action: "Open task",
      target: board("t:404"),
    },
    mates: matesFixtures.p2team,
    access: KRLS,
    spend: spentOver({ production: 1.2, stages: 0.8, mates: 5.99 }),
    code: lines(repo("app", KEPT), repo("site", KEPT)),
  },
  p2empty: {
    places: "p2empty",
    step: undefined,
    mates: ownMates.p2empty,
    access: KRLS,
    spend: spentOver({ production: 0, stages: 0, mates: 0 }),
    code: lines(),
  },
  many: {
    places: "mateweb",
    step: undefined,
    mates: matesFixtures.many,
    access: MATE_SRO,
    spend: spentOver({ production: 0, stages: 0, mates: 128.5 }),
    code: lines(repo("webdev", "zeropsio/mate · pushed 2 hours ago")),
  },
  "xyz-reader": {
    places: "xyz",
    step: undefined,
    mates: matesFixtures["xyz-reader"],
    access: MATE_SRO,
    spend: { kind: "hidden" },
    code: lines(repo("appdev", KEPT)),
  },
} as const satisfies Readonly<Record<string, OverviewRecord>>;

export type OverviewRecordKey = keyof typeof overviewRecords;
