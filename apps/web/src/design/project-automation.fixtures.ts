/**
 * A project's Automation in each of its situations, laid over one of the sample projects: HQ's
 * navigation of its automated Mates and its GitHub source, and the settings an Owner reads of the
 * rest (the channels, the webhooks, the schedules, the key, the limits).
 */
import type { HqAiKeyView, HqScheduleView, HqTaskLimitsRead } from "@t3tools/shared/hqIntake";
import type { HqNavigationIntake, HqNavigationMateTask } from "@t3tools/shared/hqStream";

import {
  projectFixtureBaseline,
  projectFixtureOrg,
  type Birth,
  type matePlacement,
} from "./project-page.fixtures";
import { heard, notYet } from "./taskSources.fixtures";
import { minutesAgo, NOW } from "./time.fixtures";

export const AUTOMATION_SITUATIONS = [
  "fresh",
  "none",
  "partly",
  "running",
  "idle",
  "nokey",
  "budget",
  "lost",
  "nomates",
  "nowork",
  "member",
  "member-none",
] as const;
export type AutomationSituation = (typeof AUTOMATION_SITUATIONS)[number];

interface AutomatedMate {
  readonly projectId: string;
  readonly name: string;
  readonly face: string;
  readonly task: HqNavigationMateTask | null;
  /** At work on it now. */
  readonly working?: true;
  readonly minutes: number;
}

const REPO = "studio/weather";
const task = (
  number: number,
  title: string,
  more: Partial<HqNavigationMateTask> = {},
): HqNavigationMateTask => ({
  id: `issue-${String(number)}`,
  repo: REPO,
  number,
  title,
  url: `https://github.com/${REPO}/issues/${String(number)}`,
  ...more,
});
const ended = (how: NonNullable<HqNavigationMateTask["ended"]>, minutes: number) => ({
  ended: how,
  endedAt: minutesAgo(minutes),
});
const mate = (
  name: string,
  tint: string,
  shape: string,
  more: Pick<AutomatedMate, "task" | "minutes"> & Pick<Partial<AutomatedMate>, "working">,
): AutomatedMate => ({
  projectId: `kettle-${name.toLowerCase()}`,
  name,
  face: `${tint}:${shape}`,
  ...more,
});
const KIT = ["Kit", "slate", "squircle"] as const;
const NOVA = ["Nova", "violet", "gem"] as const;
const MILO = ["Milo", "sand", "seal"] as const;
const total = "Fix the checkout total";
const prices = "Prices per 100 g";
const free = { task: null, minutes: 300 };
const kitWorks = mate(...KIT, {
  task: task(12, total, { startedAt: minutesAgo(14) }),
  working: true,
  minutes: 14,
});
const novaMerged = mate(...NOVA, { task: task(9, prices, ended("merged", 1_500)), minutes: 1_500 });

const schedule = (id: string, name: string, rule: HqScheduleView["rule"]): HqScheduleView => ({
  id,
  name,
  brief: name,
  rule,
  nextAt: "2027-01-04T08:00:00.000Z",
  stands: notYet,
});
const AT = { timeZone: "Europe/Prague" } as const;
const SCHEDULES = [
  schedule("s1", "Weekly dependency update", { every: "week", day: 1, at: "09:00", ...AT }),
  schedule("s2", "Check for broken links", { every: "day", at: "06:30", ...AT }),
  schedule("s3", "Tidy the photos", { every: "week", day: 5, at: "16:00", ...AT }),
];

const KEY: HqAiKeyView = {
  provider: "nebius",
  set: true,
  setAt: "2026-10-17T09:00:00.000Z",
  setBy: "ada",
};
const LIMITS = {
  minutes: 60,
  costUsd: 10,
  monthlyBudgetUsd: 100,
  spentThisMonthUsd: 37.6,
  model: "nebius/zai-org/GLM-5.3",
} satisfies HqTaskLimitsRead;

interface Facts {
  readonly mates?: ReadonlyArray<AutomatedMate>;
  /** Mates HQ is still making. */
  readonly coming?: ReadonlyArray<readonly [name: string, tint: string, shape: string]>;
  /** Tasks waiting at its GitHub source; none: it has no such source. */
  readonly github?: number;
  readonly slack?: true;
  readonly schedules?: true;
  readonly key?: false;
  readonly limits?: HqTaskLimitsRead;
  /** What the organization has connected. */
  readonly connected?: { readonly slack: boolean; readonly discord: boolean };
  readonly member?: true;
}

const FED = { github: 2, slack: true, schedules: true } as const;
const SITUATIONS: Readonly<Record<AutomationSituation, Facts>> = {
  fresh: {
    key: false,
    limits: { ...LIMITS, spentThisMonthUsd: 0 },
    connected: { slack: false, discord: false },
  },
  none: {},
  partly: { coming: [KIT, NOVA] },
  running: {
    ...FED,
    mates: [
      kitWorks,
      mate(...NOVA, {
        task: task(9, prices, {
          startedAt: minutesAgo(60),
          done: true,
          pullRequest: {
            number: 31,
            state: "open",
            url: `https://github.com/${REPO}/pull/31`,
          },
        }),
        minutes: 60,
      }),
      mate(...MILO, free),
    ],
  },
  idle: {
    ...FED,
    github: 0,
    mates: [
      mate(...KIT, { task: task(12, total, ended("merged", 180)), minutes: 180 }),
      novaMerged,
      mate(...MILO, free),
    ],
  },
  nokey: {
    ...FED,
    key: false,
    limits: { ...LIMITS, spentThisMonthUsd: 0 },
    mates: [mate(...KIT, free), mate(...NOVA, free)],
  },
  budget: {
    ...FED,
    github: 4,
    limits: { ...LIMITS, spentThisMonthUsd: 100.4 },
    mates: [
      mate(...KIT, {
        task: task(12, total, { ...ended("stopped", 120), why: "budget" }),
        minutes: 120,
      }),
      novaMerged,
    ],
  },
  lost: {
    ...FED,
    github: 0,
    connected: { slack: false, discord: true },
    mates: [kitWorks, novaMerged],
  },
  nomates: { github: 3, slack: true },
  nowork: { github: 0, mates: [mate(...KIT, free), mate(...NOVA, free)] },
  member: { ...FED, member: true, mates: [kitWorks, novaMerged] },
  "member-none": { member: true },
};

const INTAKE = {
  repo: REPO,
  label: "mate",
  stands: heard,
  health: { state: "ok", since: "2026-12-30T14:06:00.000Z", cause: null },
} satisfies Omit<HqNavigationIntake, "waiting">;

/** What a situation lays over the project `appId`. */
export function automationEvidence(
  situation: AutomationSituation,
  appId: string,
  place: typeof matePlacement,
) {
  const facts = SITUATIONS[situation];
  const app = JSON.stringify([projectFixtureOrg, appId]);
  const org = JSON.stringify([projectFixtureOrg]);
  const row = <F extends string, V>(suffix: string, family: F, id: string, value: V) =>
    projectFixtureBaseline(`hq:${projectFixtureOrg}:${suffix}:${id}`, [
      { family, id, revision: { kind: "mate-link", sequence: 1 }, value },
    ] as never);
  const connected = facts.connected ?? { slack: true, discord: true };
  const by = (on: boolean) => ({
    connectedBy: on ? "ada" : null,
    connectedAt: on ? "2026-10-17T09:00:00.000Z" : null,
  });
  const channel =
    facts.slack === true
      ? { appId, channelId: "C1", channel: "weather-requests", stands: heard }
      : null;
  const limits = facts.limits ?? LIMITS;
  return {
    member: facts.member === true,
    mates: facts.mates ?? [],
    coming: facts.coming ?? [],
    intake: facts.github === undefined ? null : { ...INTAKE, waiting: facts.github },
    placements: (facts.mates ?? []).map((each) => {
      const placement = place(appId, each.projectId, each.name, { mine: false, entry: "operates" });
      return {
        ...placement,
        mate: { ...placement.mate, face: each.face, automated: true, task: each.task },
      };
    }),
    commits: [
      row(
        "task-limits",
        "hqTaskLimits",
        org,
        facts.member === true
          ? { minutes: limits.minutes, model: limits.model, budgetReached: false }
          : limits,
      ),
      ...(facts.member === true
        ? []
        : [
            row("ai-keys", "hqAiKeys", org, facts.key === false ? [] : [KEY]),
            row("slack", "hqSlack", org, {
              connected: connected.slack,
              workspace: connected.slack ? "Studio" : null,
              eventsUrl: "https://hq.example.test/slack/events",
              eventsRefusedAt: null,
              eventsAcceptedAt: null,
              ...by(connected.slack),
            }),
            row("discord", "hqDiscord", org, {
              connected: connected.discord,
              interactionsUrl: "https://hq.example.test/discord",
              inviteUrl: null,
              ...by(connected.discord),
            }),
            row("app-slack", "hqAppSlack", app, { channel }),
            row("app-discord", "hqAppDiscord", app, { channel: null }),
            row("app-webhooks", "hqAppWebhooks", app, []),
            row("app-schedules", "hqAppSchedules", app, facts.schedules === true ? SCHEDULES : []),
          ]),
    ],
  };
}

/** An automated Mate HQ is making: a birth alone, no project of its own yet. */
export const automatedBirth = (mate: string, tint: string, shape: string): Birth =>
  ({
    id: `birth-${mate.toLowerCase()}`,
    face: `${tint}:${shape}`,
    startedAt: new Date(NOW - 20_000).toISOString(),
    projectId: null,
    intent: {
      projectName: mate,
      recipe: { kind: "none" },
      agents: [],
      standUp: true,
      automated: true,
      placement: { role: "dev", name: mate, chief: false },
      location: null,
    },
    operation: {
      kind: "birth",
      phase: "accepted",
      at: new Date(NOW - 20_000).toISOString(),
      acceptedAt: new Date(NOW - 20_000).toISOString(),
    },
    state: "running",
    offers: [],
  }) as unknown as Birth;
