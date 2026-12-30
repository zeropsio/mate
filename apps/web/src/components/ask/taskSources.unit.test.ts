// @vitest-environment happy-dom
import {
  HqChannelView,
  HqDiscordChannelView,
  HqIntakeView,
  HqSlackView,
  HqScheduleView,
  HqWebhookView,
} from "@t3tools/shared/hqIntake";
import { HqNavigationIntake } from "@t3tools/shared/hqStream";
import * as Schema from "effect/Schema";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vite-plus/test";
import {
  heard,
  neverHeard,
  refused,
  sourceHooks,
  stoppedSchedule,
} from "../../design/taskSources.fixtures";
import { SlackSettingsView } from "../settings/TaskSourcesSettings";
import {
  sourceRows,
  webhookDisplay,
  type SourceReads,
} from "../zerops/projectAutomation/projectAutomation.logic";
import {
  AppSchedulesView,
  AppIntakeView,
  AppWebhooksView,
} from "../zerops/projectAutomation/sourceForms";
import { TaskSourcesView } from "../zerops/projectAutomation/TaskSourcesPage";

const known = <T>(held: T) => ({ state: "known", held, stale: false, checking: false }) as const;
const nothing = () => {};
const controls = <T>(held: T, revealed: HqWebhookView | null = null) => ({
  read: {
    setting: known(held),
    action: revealed
      ? ({ kind: "working", verb: "webhook-make" } as const)
      : ({ kind: "idle" } as const),
    revealed,
  },
  again: nothing,
  write: nothing,
});
const sources = (patch: Partial<SourceReads>) =>
  sourceRows({
    intake: null,
    slack: known({ channel: null }),
    discord: known({ channel: null }),
    webhooks: known([]),
    schedules: known([]),
    slackConnected: true,
    discordConnected: true,
    ...patch,
  });
const list = (patch: Partial<SourceReads>) =>
  renderToStaticMarkup(
    createElement(TaskSourcesView, { sources: sources(patch), admin: undefined, onBoard: nothing }),
  );
const hooks = sourceHooks.map((hook) => Schema.decodeUnknownSync(HqWebhookView)(hook));
const channel = { appId: "app", channelId: "id", channel: "help" };
const repo = { repo: "owner/repo", label: "mate" };

// witness: apps/web/src/components/zerops/projectAutomation/sourceForms.tsx | !listed && <SourceReading → listed && <SourceReading
it("AK-SOURCENEW: A newly made webhook shows Never heard while its first list is still coming.", () => {
  const made = Schema.decodeUnknownSync(HqWebhookView)({
    ...sourceHooks[1],
    stands: neverHeard,
    secret: "one-time",
  });
  const form = renderToStaticMarkup(
    createElement(AppWebhooksView, { name: "App", controls: controls([hooks[0]!], made) }),
  );
  expect(form).toContain(neverHeard.label);
  expect(form).toContain(neverHeard.line);
  const pending = webhookDisplay(controls([hooks[0]!], made).read);
  const page = list({ webhooks: pending.setting });
  expect(page).toContain(neverHeard.line);
  expect(page).not.toContain("one-time");
});

// witness: apps/web/src/components/zerops/projectAutomation/TaskSourcesPage.tsx | row.reading && <SourceReading → row.kind !== "webhook" && row.reading && <SourceReading
it("AK-SOURCELIST: A working webhook and a refused one each show their name and outcome in the list and form.", () => {
  const form = renderToStaticMarkup(
    createElement(AppWebhooksView, { name: "App", controls: controls(hooks) }),
  );
  for (const page of [list({ webhooks: known(hooks) }), form]) {
    for (const hook of sourceHooks) {
      expect(page).toContain(hook.name);
      expect(page).toContain(hook.stands.label);
      expect(page).toContain(hook.stands.line);
    }
  }
});

// witness: apps/web/src/components/zerops/projectAutomation/sourceForms.tsx | sourceReading(read.intake) → sourceReading(read.answer ?? read.intake)
it("AK-SOURCEFRESH: The current intake replaces the saved answer in the form and list after a recovery.", () => {
  const answer = Schema.decodeUnknownSync(HqIntakeView)({
    ...repo,
    appId: "app",
    public: false,
    webhookUrl: "url",
    hook: { kind: "made" },
    stands: neverHeard,
    approval: "all",
  });
  const intake = Schema.decodeUnknownSync(HqNavigationIntake)({
    ...repo,
    waiting: 0,
    health: { state: "down", since: refused.since, cause: "access-lost" },
    stands: heard,
    approval: "outside",
  });
  const form = (current: typeof intake | null) =>
    renderToStaticMarkup(
      createElement(AppIntakeView, {
        appId: "app",
        name: "App",
        choices: [],
        reposRead: true,
        onSet: nothing,
        onStop: nothing,
        read: { intake: current, answer, action: { kind: "done", verb: "set" } },
      }),
    );
  expect(form(null)).toContain(neverHeard.line);
  expect(list({ intake: answer })).toContain(neverHeard.line);
  expect(form(null)).toContain("Every ask waits for an Owner or Admin.");
  for (const page of [form(intake), list({ intake })]) {
    expect(page).toContain(heard.line);
    expect(page).toContain("Asks from outside the team wait for an Owner or Admin.");
    expect(page).not.toContain(neverHeard.line);
  }
});

// witness: apps/web/src/components/settings/taskSourcesSettings.logic.ts | accepted === null || refused > accepted → accepted !== null && refused > accepted
it("AK-SOURCEOLD: Missing evidence stays unknown while an older explicit down or Slack signature refusal remains visible.", () => {
  const discord = Schema.decodeUnknownSync(HqDiscordChannelView)({
    ...channel,
    approval: "all",
    health: { state: "down", since: refused.since, cause: "bot-removed" },
  });
  const old = list({
    slack: known({ channel }),
    discord: known({ channel: discord }),
    webhooks: { state: "failed", words: "Read failed." },
  });
  expect(old).toContain("It is unknown whether anything has come from it.");
  expect(old).toContain("the bot was removed");
  expect(old).toContain("Read failed.");
  const slack = (stands?: typeof heard) =>
    renderToStaticMarkup(
      createElement(SlackSettingsView, {
        controls: controls(
          Schema.decodeUnknownSync(HqSlackView)({
            connected: true,
            workspace: "Team",
            eventsUrl: "url",
            eventsAcceptedAt: null,
            eventsRefusedAt: refused.since,
            connectedAt: null,
            connectedBy: null,
            ...(stands ? { stands } : {}),
          }),
        ),
        nameOf: () => undefined,
      }),
    );
  expect(slack()).toContain("the signing secret does not match");
  expect(slack(heard)).toContain(heard.line);
});

// witness: apps/web/src/components/settings/automatedMatesSettings.logic.ts | kind === "webhook" → kind !== "webhook"
it("AK-SOURCEPOLICY: Only a webhook promises immediate work for every ask under none, and a missing rule makes no promise.", () => {
  const asks = (approval?: string) =>
    list({
      slack: known({
        channel: Schema.decodeUnknownSync(HqChannelView)({
          ...channel,
          ...(approval ? { approval } : {}),
        }),
      }),
    });
  expect(asks("none")).toContain("Team members’ asks start at once. Other asks are refused.");
  expect(asks("all")).toContain("Every ask waits for an Owner or Admin.");
  expect(asks("outside")).toContain("Asks from outside the team wait for an Owner or Admin.");
  expect(asks()).not.toContain("start at once");
  expect(list({ webhooks: known(hooks) })).toContain("Every ask starts at once.");
});

// witness: apps/web/src/components/zerops/projectAutomation/projectAutomation.logic.ts | key: `webhook:${hook.id}` → key: `webhook:${hook.name}`
it("AK-SOURCEREMOVED: Removing one webhook leaves the other of the same name with its own identity and reading.", () => {
  const pair = hooks.map((hook) => ({ ...hook, name: "Reports" }));
  const before = sources({ webhooks: known(pair) }).rows;
  const after = sources({ webhooks: known(pair.slice(0, 1)) }).rows;
  expect(new Set(before.map((row) => row.key)).size).toBe(2);
  expect(after).toEqual(before.slice(0, 1));
  const held = controls(pair.slice(0, 1), pair[1]!);
  const form = renderToStaticMarkup(
    createElement(AppWebhooksView, {
      name: "App",
      controls: {
        ...held,
        read: { ...held.read, action: { kind: "done", verb: "webhook-delete" } },
      },
    }),
  );
  expect(form).not.toContain(refused.line);
  expect(list({ webhooks: known(pair.slice(0, 1)) })).not.toContain(refused.line);
  expect(sources({ webhooks: { state: "withheld" } })).toMatchObject({ rows: [], withheld: true });
});

const schedule = {
  id: "s",
  name: "Upkeep",
  brief: "Check updates",
  rule: { every: "day", at: "09:00", timeZone: "UTC" },
  nextAt: null,
} as const;
const scheduleForm = (held: HqScheduleView) =>
  renderToStaticMarkup(
    createElement(AppSchedulesView, { name: "App", controls: controls([held]) }),
  );

// witness: apps/web/src/components/settings/taskSourcesSettings.logic.ts | "The last run is unknown." → "It has not run yet."
it("AK-RUNUNKNOWN: Without a last run from HQ the schedule and its source row say the result is unknown.", () => {
  for (const page of [list({ schedules: known([schedule]) }), scheduleForm(schedule)]) {
    expect(page).toContain("The last run is unknown.");
    expect(page).not.toContain("Paused");
    expect(page).not.toContain("Run it in my name");
  }
});

// witness: apps/web/src/components/zerops/projectAutomation/sourceForms.tsx | act === "adopt" → act !== "adopt"
it("AK-ADOPT: The refreshed schedule shows the next run and retires the adopting Admin’s offer.", () => {
  const read = Schema.decodeUnknownSync(HqScheduleView);
  const before = read({ ...schedule, ...stoppedSchedule });
  expect(scheduleForm(before)).toContain("Run it in my name");
  const after = read({ ...before, may: [], nextAt: "2027-01-04T09:00:00Z" });
  for (const page of [scheduleForm(after), list({ schedules: known([after]) })]) {
    expect(page).toContain(stoppedSchedule.stands.line);
    expect(page).toContain("Next ");
    expect(page).not.toContain("Run it in my name");
  }
  expect(scheduleForm(after)).toContain("Delete");
});

// witness: apps/web/src/components/zerops/projectAutomation/sourceForms.tsx | text={schedule.brief} → text={schedule.name}
it("AK-ADOPTBRIEF: Each adoption offer shows its own stored brief even when the names and rules match.", () => {
  const first = Schema.decodeUnknownSync(HqScheduleView)({ ...schedule, ...stoppedSchedule });
  const second = { ...first, id: "other", brief: "Review open changes" };
  const page = renderToStaticMarkup(
    createElement(AppSchedulesView, { name: "App", controls: controls([first, second]) }),
  );
  const rows = page.split("Run it in my name");
  expect(rows).toHaveLength(3);
  expect(rows[0]).toContain(first.brief);
  expect(rows[1]).toContain(second.brief);
});
