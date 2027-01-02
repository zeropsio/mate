import type { OrgAiKeysRead, SettingValue } from "@t3tools/client-runtime/data";
import type { HqGithubView } from "@t3tools/shared/hqGithub";
import type {
  HqDiscordView,
  HqSlackChannels,
  HqSlackView,
  HqTaskLimitsView,
} from "@t3tools/shared/hqIntake";
import type { ComponentProps } from "react";

import {
  AutomatedProjectsView,
  type AutomationAdminParts,
  type AutomationPageView,
} from "~/components/settings/AutomationSettings";
import { GithubAppView } from "~/components/settings/GithubAppSettings";
import type { TaskSourceControls } from "~/zerops/useTaskSourceSettings";

import type states from "./automation.states";

export type AutomationProps = ComponentProps<typeof AutomationPageView>;
type GithubAppViewProps = ComponentProps<typeof GithubAppView>;

const nothing = () => {};
const known = <T,>(held: T): SettingValue<T> => ({
  state: "known",
  held,
  stale: false,
  checking: false,
});
const READING = { state: "reading" } as const;
const FAILED = { state: "failed", words: "No answer right now." } as const;

function controls<
  F extends
    | "hqSlack"
    | "hqDiscord"
    | "hqTaskLimits"
    | "hqSlackManifest"
    | "hqSlackChannels"
    | "hqGithub",
>(
  setting: TaskSourceControls<F>["read"]["setting"],
  action: TaskSourceControls<F>["read"]["action"] = { kind: "idle" },
): TaskSourceControls<F> {
  return { read: { setting, action, revealed: null }, write: nothing, again: nothing };
}

type FixtureApp = HqGithubView["apps"][number];
type Installation = FixtureApp["installations"][number];
type Answered = Extract<Installation, { readonly state: "accepted" | "waiting" | "suspended" }>;
const repository = (
  id: number,
  fullName: string,
  usedBy: {
    readonly application: string | null;
    readonly repo: string | null;
    readonly githubAppId: number | null;
  } | null = null,
) => ({ id, fullName, private: true, defaultBranch: "main", usedBy, archived: false });

const installation = (
  id: number,
  account: string,
  accountType: "Organization" | "User",
  repositories: Answered["repositories"],
  more: Partial<Answered> = {},
): Installation => ({
  id: String(id),
  account,
  accountType,
  repositorySelection: "selected",
  repositories,
  suspended: false,
  createsRepositories: false,
  state: "accepted",
  manageUrl: `https://github.com/organizations/${account}/settings/installations/${String(id)}`,
  addedBy: "user-nina",
  ...more,
});

/** The organization's own bot, on its GitHub organization: two of Mate's repositories through it. */
const NORTHWIND: FixtureApp = {
  appId: 101,
  slug: "northwind-mate",
  name: "Northwind Mate",
  botLogin: "northwind-mate[bot]",
  owner: "northwind",
  ownerType: "Organization",
  appUrl: "https://github.com/apps/northwind-mate",
  installUrl: "https://github.com/apps/northwind-mate/installations/new",
  public: true,
  sealedBy: "user-nina",
  sealedAt: "2026-11-09T09:00:00Z",
  installations: [
    installation(1, "northwind", "Organization", [
      repository(11, "northwind/plant-shop", {
        application: "app-plants",
        repo: "appdev",
        githubAppId: 101,
      }),
      repository(12, "northwind/ferry-times", {
        application: "app-ferry",
        repo: "webdev",
        githubAppId: 101,
      }),
      repository(13, "northwind/handbook"),
    ]),
  ],
};

/** A teammate's bot on their own account, on theirs and a partner's; one partner waits for an OK. */
const PERSONAL: FixtureApp = {
  appId: 102,
  slug: "ben-mate",
  name: "Ben's Mate",
  botLogin: "ben-mate[bot]",
  owner: "ben-okoro",
  ownerType: "User",
  appUrl: "https://github.com/apps/ben-mate",
  installUrl: "https://github.com/apps/ben-mate/installations/new",
  public: true,
  sealedBy: "user-ben",
  sealedAt: "2026-11-08T15:00:00Z",
  installations: [
    installation(
      2,
      "ben-okoro",
      "User",
      [
        repository(21, "ben-okoro/notes", {
          application: "app-notes",
          repo: "notesdev",
          githubAppId: 102,
        }),
      ],
      {
        repositorySelection: "all",
        addedBy: "user-ben",
        manageUrl: "https://github.com/settings/installations/2",
      },
    ),
    installation(3, "studio-fox", "Organization", [repository(31, "studio-fox/site")], {
      addedBy: null,
      suspended: true,
      state: "suspended",
    }),
    installation(4, "harbor-labs", "Organization", [repository(41, "harbor-labs/timetable")], {
      addedBy: null,
      state: "waiting",
    }),
  ],
};

const PEOPLE: Readonly<Record<string, string>> = {
  "user-nina": "Nina Hart",
  "user-ben": "Ben Okoro",
  "user-iva": "Iva Marek",
};
const APPLICATIONS: Readonly<Record<string, string>> = {
  "app-plants": "Plant shop",
  "app-ferry": "Ferry times",
  "app-notes": "Notes",
};
const nameOf = (id: string) => PEOPLE[id];

function githubProps(
  setting: SettingValue<HqGithubView>,
  more: Partial<GithubAppViewProps> = {},
): GithubAppViewProps {
  return {
    admin: true,
    controls: {
      read: controls<"hqGithub">(setting).read,
      again: nothing,
      manifest: async () => null,
      install: async () => null,
      forget: nothing,
      accept: nothing,
      suspend: nothing,
      resume: nothing,
    },
    applicationOf: (id) => APPLICATIONS[id],
    nameOf,
    onOpen: nothing,
    onPost: nothing,
    organization: "Northwind",
    returnTo: "https://mate.example/settings/automation?github=connected",
    returned: null,
    viewerId: "user-nina",
    ...more,
  };
}

const github = (setting: SettingValue<HqGithubView>, more: Partial<GithubAppViewProps> = {}) => (
  <GithubAppView {...githubProps(setting, more)} />
);

const SLACK_ON: HqSlackView = {
  connected: true,
  workspace: "Northwind",
  eventsUrl: "https://hq.example/api/intake/slack/northwind",
  eventsRefusedAt: null,
  eventsAcceptedAt: "2026-12-20T10:00:00.000Z",
  connectedBy: "user-nina",
  connectedAt: "2026-10-17T09:00:00.000Z",
};
const SLACK_OFF: HqSlackView = {
  ...SLACK_ON,
  connected: false,
  workspace: null,
  connectedBy: null,
  connectedAt: null,
};
const SLACK_REFUSED: HqSlackView = {
  ...SLACK_ON,
  eventsRefusedAt: "2026-12-21T22:05:00.000Z",
  eventsAcceptedAt: "2026-12-21T21:40:00.000Z",
};
const DISCORD_OFF: HqDiscordView = {
  connected: false,
  interactionsUrl: "",
  inviteUrl: null,
  connectedBy: null,
  connectedAt: null,
};
const DISCORD_ON: HqDiscordView = {
  connected: true,
  interactionsUrl: "https://hq.example/api/intake/discord/northwind",
  inviteUrl: "https://discord.com/oauth2/authorize?client_id=1",
  connectedBy: "user-iva",
  connectedAt: "2026-11-02T09:00:00.000Z",
};
const CHANNELS: HqSlackChannels = {
  bot: "mate",
  channels: [
    { id: "C0PLANTS", name: "plant-shop" },
    { id: "C0FERRY", name: "ferry-times" },
  ],
};
// As HQ makes it (`mate-hq spec/protocol.md` § Slack, Discord and the GitHub webhook).
const SLACK_MANIFEST = JSON.stringify({
  display_information: { name: "Mate" },
  features: { bot_user: { display_name: "Mate", always_online: true } },
  oauth_config: { scopes: { bot: ["app_mentions:read", "chat:write", "channels:history"] } },
  settings: {
    event_subscriptions: {
      request_url: "https://hq.example/api/intake/slack/northwind",
      bot_events: ["app_mention", "message.channels", "message.groups"],
    },
    org_deploy_enabled: false,
    socket_mode_enabled: false,
    token_rotation_enabled: false,
  },
});

const LIMITS: HqTaskLimitsView = {
  minutes: 60,
  costUsd: 10,
  monthlyBudgetUsd: 100,
  spentThisMonthUsd: 3.78,
  model: "nebius/zai-org/GLM-5.3",
};

const KEY_SET: OrgAiKeysRead = {
  keys: {
    state: "known",
    keys: [
      { provider: "nebius", set: true, setAt: "2026-10-17T09:00:00.000Z", setBy: "user-nina" },
    ],
    stale: false,
  },
  action: { kind: "idle" },
};
const KEY_UNSET: OrgAiKeysRead = {
  keys: {
    state: "known",
    keys: [{ provider: "nebius", set: false, setAt: null, setBy: null }],
    stale: false,
  },
  action: { kind: "idle" },
};

function admin(more: Partial<AutomationAdminParts> = {}): AutomationAdminParts {
  return {
    key: { read: KEY_SET, onSet: nothing, onRemove: nothing, onAgain: nothing },
    slack: controls<"hqSlack">(known(SLACK_ON)),
    slackManifest: controls<"hqSlackManifest">(known(SLACK_MANIFEST)),
    slackChannels: controls<"hqSlackChannels">(known(CHANNELS)),
    discord: controls<"hqDiscord">(known(DISCORD_OFF)),
    nameOf,
    ...more,
  };
}

const ONE = known<HqGithubView>({ apps: [NORTHWIND] });
const TWO = known<HqGithubView>({ apps: [NORTHWIND, PERSONAL] });
const NONE = known<HqGithubView>({ apps: [] });

const LIMITS_KNOWN = controls<"hqTaskLimits">(known(LIMITS));
/** What HQ tells a member of the limits: the minutes, the model, whether the month is spent. */
const MEMBER_LIMITS = controls<"hqTaskLimits">(
  known({ minutes: LIMITS.minutes, model: LIMITS.model, budgetReached: false }),
);
const PROJECTS = (
  <AutomatedProjectsView
    projects={[
      {
        groupId: "app-plants",
        name: "Plant shop",
        faces: [
          { projectId: "kit", tint: "slate", shape: "squircle" },
          { projectId: "nova", tint: "violet", shape: "gem" },
        ],
      },
      { groupId: "app-ferry", name: "Ferry times", faces: [] },
    ]}
  />
);
const shared = { limits: LIMITS_KNOWN, projects: PROJECTS };

const connected: AutomationProps = { ...shared, github: github(ONE), admin: admin() };
const attention: AutomationProps = { ...connected, github: github(TWO) };

export const automationFixtures = {
  connected,
  attention,
  manage: { ...attention, github: github(TWO, { defaultOpen: true }) },
  remove: { ...attention, github: github(TWO, { defaultRemoving: PERSONAL.appId }) },
  "add-bot": { ...attention, github: github(TWO, { defaultCreating: true }) },
  none: {
    ...shared,
    projects: null,
    github: github(NONE),
    admin: admin({
      key: { read: KEY_UNSET, onSet: nothing, onRemove: nothing, onAgain: nothing },
      slack: controls<"hqSlack">(known(SLACK_OFF)),
    }),
  },
  connect: {
    ...shared,
    github: github(NONE, { defaultCreating: true }),
    admin: admin({ slack: controls<"hqSlack">(known(SLACK_OFF)), opened: "slack" }),
  },
  "discord-steps": { ...connected, admin: admin({ opened: "discord" }) },
  unsealed: {
    ...connected,
    github: github(
      known<HqGithubView>({ apps: [{ ...NORTHWIND, sealedBy: null, sealedAt: null }] }),
    ),
  },
  private: {
    ...connected,
    github: github(known<HqGithubView>({ apps: [{ ...NORTHWIND, public: false }] }), {
      defaultOpen: true,
    }),
  },
  returned: {
    ...connected,
    github: github(known<HqGithubView>({ apps: [{ ...NORTHWIND, installations: [] }] }), {
      returned: "requested",
      question: "https://mate.example/t/lark?keep-on-github=x",
    }),
  },
  "slack-refused": {
    ...connected,
    admin: admin({ slack: controls<"hqSlack">(known(SLACK_REFUSED)), opened: "slack" }),
  },
  "discord-manage": {
    ...connected,
    admin: admin({ discord: controls<"hqDiscord">(known(DISCORD_ON)), opened: "discord" }),
  },
  model: { ...connected, admin: admin({ opened: "model" }) },
  saving: {
    ...connected,
    limits: controls<"hqTaskLimits">(known(LIMITS), { kind: "working", verb: "task-limits" }),
    admin: admin({
      key: {
        read: { ...KEY_SET, action: { kind: "working", verb: "set" } },
        onSet: nothing,
        onRemove: nothing,
        onAgain: nothing,
      },
    }),
  },
  refused: {
    ...connected,
    github: (
      <GithubAppView
        {...githubProps(ONE)}
        controls={{
          ...githubProps(ONE).controls,
          read: controls<"hqGithub">(ONE, {
            kind: "failed",
            words: "Refused: GitHub says the bot is gone.",
          }).read,
        }}
      />
    ),
  },
  "budget-reached": {
    ...connected,
    limits: controls<"hqTaskLimits">(known({ ...LIMITS, spentThisMonthUsd: 100.4 })),
  },
  "no-budget": {
    ...connected,
    limits: controls<"hqTaskLimits">(known({ ...LIMITS, monthlyBudgetUsd: null, costUsd: null })),
  },
  reading: {
    limits: controls<"hqTaskLimits">(READING),
    projects: null,
    github: github(READING),
    admin: admin({
      key: {
        read: { keys: { state: "reading" }, action: { kind: "idle" } },
        onSet: nothing,
        onRemove: nothing,
        onAgain: nothing,
      },
      slack: controls<"hqSlack">(READING),
      discord: controls<"hqDiscord">(READING),
    }),
  },
  failed: {
    limits: controls<"hqTaskLimits">(FAILED),
    projects: null,
    github: github(FAILED),
    admin: admin({
      key: {
        read: { keys: FAILED, action: { kind: "idle" } },
        onSet: nothing,
        onRemove: nothing,
        onAgain: nothing,
      },
      slack: controls<"hqSlack">(FAILED),
      discord: controls<"hqDiscord">(FAILED),
    }),
  },
  member: { ...shared, limits: MEMBER_LIMITS, github: github(TWO, { admin: false }), admin: null },
  "member-none": {
    limits: MEMBER_LIMITS,
    projects: null,
    github: github(NONE, { admin: false }),
    admin: null,
  },
  long: {
    ...connected,
    github: github(
      known<HqGithubView>({
        apps: [
          {
            ...NORTHWIND,
            name: "Northwind Research Cooperative Mate",
            installations: [
              installation(1, "northwind-research-cooperative-of-greater-bohemia", "Organization", [
                repository(11, "northwind-research-cooperative-of-greater-bohemia/plant-shop", {
                  application: "app-plants",
                  repo: "appdev",
                  githubAppId: 101,
                }),
              ]),
              installation(5, "ferry-times", "Organization", []),
              installation(6, "plant-shop-studio", "Organization", []),
              installation(7, "harbor-labs", "Organization", []),
            ],
          },
        ],
      }),
    ),
  },
  "no-organization": { ...shared, github: null, admin: null },
} satisfies Record<(typeof states.states)[number]["id"], AutomationProps>;
