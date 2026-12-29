import type { PersonaTemplate } from "@t3tools/shared/personaTemplates";
import type { ComponentProps } from "react";

import type { MatesSettingsParts, MatesSettingsView } from "~/components/settings/MatesSettings";
import { HqRow } from "~/components/settings/HqRow";
import type { HqCardView } from "~/components/zerops/ZeropsHqCard.logic";
import type { FollowRow, FollowRows } from "~/zerops/follow.logic";
import type { TierTagsRow } from "~/zerops/useOrgTierTags";

import type states from "./how-mates-work.states";

export type HowMatesWorkProps = ComponentProps<typeof MatesSettingsView>;

const nothing = () => {};

// As `followRows` says them at the organization's level.
const EFFECTS = {
  "build-once": "Only a clash with main checks it again.",
  "follow-main": "Merge waits until it passes again.",
  "every-push": "Also a push on GitHub.",
  "own-merges": "Everything else waits for Update.",
  manual: "It says Out of date till then.",
} as const;
const LABELS = {
  "build-once": "Check once",
  "follow-main": "Check after every merge",
  "every-push": "Every merge",
  "own-merges": "Only its own merges",
  manual: "Only by hand",
} as const;

function rule(
  setting: FollowRow["setting"],
  value: FollowRow["value"],
  more: Partial<FollowRow> = {},
): FollowRow {
  const values =
    setting === "afterAccept"
      ? (["build-once", "follow-main"] as const)
      : (["every-push", "own-merges", "manual"] as const);
  return {
    setting,
    title: setting === "afterAccept" ? "After Accept" : "After Merge",
    line:
      setting === "afterAccept"
        ? "Changing this rechecks every accepted change open now."
        : "When a Mate's own copy of the merged app is brought up to date.",
    source: "Using the default",
    press: null,
    value,
    choices: values.map((one) => ({
      value: one,
      label: LABELS[one],
      effect: EFFECTS[one],
      builtIn: one === "build-once" || one === "every-push",
      checked: one === value,
    })),
    ...more,
  };
}

const RULES: FollowRows = {
  kind: "shown",
  rows: [rule("afterAccept", "build-once"), rule("afterMerge", "every-push")],
  editable: true,
  saving: false,
  note: null,
  alert: null,
};
const SET: FollowRows = {
  ...RULES,
  rows: [
    rule("afterAccept", "follow-main", {
      source: "Set by Nina Hart",
      press: { label: "Use the default", value: null },
    }),
    rule("afterMerge", "own-merges", {
      source: "Set by Ben Okoro",
      press: { label: "Use the default", value: null },
    }),
  ],
};

const follow = (rows: FollowRows): MatesSettingsParts["follow"] => ({
  rows,
  save: nothing,
  again: nothing,
});

const CAREFUL: PersonaTemplate = {
  id: "careful",
  name: "Careful",
  description: "Asks before it touches money or people's data",
  revision: 2,
  instructions: `Work carefully.
- Ask before changing anything that charges money or stores people's data.
- Keep each change small, one concern at a time.
- Check the preview at phone and desktop widths before calling it done.`,
};
const DESIGNER: PersonaTemplate = {
  id: "designer",
  name: "Designer",
  description: "Shows a sketch first, builds after your word",
  revision: 1,
  instructions: "Show a sketch of the screen first and wait for a yes before building it.",
};

const personas = (
  read: Partial<MatesSettingsParts["personas"]["read"]> = {},
  write: MatesSettingsParts["personas"]["write"] = { stage: "idle" },
): MatesSettingsParts["personas"] => ({
  read: {
    state: "ready",
    templates: [CAREFUL, DESIGNER],
    orgName: "Northwind",
    mayWrite: true,
    failure: null,
    retry: nothing,
    ...read,
  },
  write,
  onSave: nothing,
  onDelete: nothing,
  onReset: nothing,
  onAskAgain: nothing,
});

const autoUpdate = (
  policy: Partial<MatesSettingsParts["autoUpdate"]> = {},
): MatesSettingsParts["autoUpdate"] => ({
  enabled: true,
  editable: true,
  pending: false,
  words: "On",
  error: null,
  retryRead: false,
  recoverable: false,
  again: nothing,
  onSet: nothing,
  ...policy,
});

const TAGS: Extract<TierTagsRow, { readonly kind: "shown" }> = {
  kind: "shown",
  tags: { auto: true, stage: "stage", production: "production", setAt: null, setBy: null },
  keeper: true,
  editable: true,
  saving: false,
  note: null,
  alert: null,
};
const tierTags = (row: TierTagsRow = TAGS): MatesSettingsParts["tierTags"] => ({
  row,
  save: nothing,
  again: nothing,
  wordsRequest: () => null,
});

const HQ_RUNNING: HqCardView = {
  state: { kind: "healthy", tone: "ok", word: "Running" },
  opens: true,
  counts: "12 projects · 23 Mates · 9 online",
  coreDay: "Version of Dec 22",
  core: "2026-12-22 09:14 UTC · 3f9a1c0b7d22",
  troubles: [],
  press: null,
};
const hq = (view: HqCardView = HQ_RUNNING) => <HqRow onSignInAgain={nothing} view={view} />;

type ConnectedAppsSwitch = NonNullable<MatesSettingsParts["connectedApps"]>;
const connectedApps = (set: Partial<ConnectedAppsSwitch> = {}): ConnectedAppsSwitch => ({
  allowed: true,
  editable: true,
  saving: false,
  trouble: null,
  organization: "Acme",
  onSet: nothing,
  ...set,
});

const ready: MatesSettingsParts = {
  follow: follow(RULES),
  personas: personas(),
  autoUpdate: autoUpdate(),
  tierTags: tierTags(),
  hq: hq(),
  connectedApps: connectedApps(),
};

export const howMatesWorkFixtures = {
  default: { organization: ready },
  set: { organization: { ...ready, follow: follow(SET) } },
  saving: {
    organization: {
      ...ready,
      follow: follow({ ...SET, editable: false, saving: true }),
      autoUpdate: autoUpdate({ pending: true, editable: false, words: "Saving…" }),
      tierTags: tierTags({ ...TAGS, editable: false, saving: true }),
    },
  },
  refused: {
    organization: {
      ...ready,
      follow: follow({ ...RULES, alert: "Refused: only Owners and Admins change these." }),
      autoUpdate: autoUpdate({ error: "The change wasn't saved." }),
      tierTags: tierTags({ ...TAGS, alert: "The tags were refused: try again in a moment." }),
    },
  },
  stale: {
    organization: {
      ...ready,
      follow: follow({
        ...RULES,
        note: "No answer right now. Showing the last read.",
      }),
      autoUpdate: autoUpdate({ words: "Last known: On", editable: false }),
      tierTags: tierTags({
        ...TAGS,
        note: "No answer right now. Showing the last read.",
      }),
    },
  },
  unconfirmed: {
    organization: {
      ...ready,
      autoUpdate: autoUpdate({
        pending: true,
        editable: false,
        recoverable: true,
        words: "Current policy: On; change unconfirmed",
        error:
          "This change isn't confirmed. You can change it again once the current setting is read.",
      }),
    },
  },
  reading: {
    organization: {
      follow: follow({ kind: "reading" }),
      personas: personas({ state: "loading", templates: [] }),
      autoUpdate: autoUpdate({
        enabled: null,
        editable: false,
        words: "Waiting for an answer…",
      }),
      tierTags: tierTags({ kind: "reading" }),
      hq: hq({ ...HQ_RUNNING, state: null, opens: false, counts: null, coreDay: null, core: null }),
    },
  },
  failed: {
    organization: {
      follow: follow({ kind: "failed", words: "No answer right now." }),
      personas: personas({
        state: "failed",
        templates: [],
        failure: "No answer right now.",
      }),
      autoUpdate: autoUpdate({
        enabled: null,
        editable: false,
        words: "Policy unavailable",
        retryRead: true,
      }),
      tierTags: tierTags({ kind: "failed", words: "No answer right now." }),
      hq: hq({
        ...HQ_RUNNING,
        state: null,
        opens: false,
        coreDay: null,
        core: null,
        troubles: ["Mate's servers aren't reachable. Try again in a moment."],
      }),
    },
  },
  "view-only": {
    organization: {
      follow: follow({ ...RULES, editable: false, note: "Owners and Admins change these rules." }),
      personas: personas({ mayWrite: false }),
      autoUpdate: autoUpdate({ editable: false }),
      tierTags: tierTags({
        ...TAGS,
        keeper: false,
        editable: false,
        note: "On · Organization admins and the owner can change this.",
      }),
      hq: hq({ ...HQ_RUNNING, opens: false, coreDay: null, core: null }),
    },
  },
  "no-personas": { organization: { ...ready, personas: personas({ templates: [] }) } },
  "apps-off": { organization: { ...ready, connectedApps: connectedApps({ allowed: false }) } },
  "apps-saving": {
    organization: {
      ...ready,
      connectedApps: connectedApps({ allowed: false, editable: false, saving: true }),
    },
  },
  "apps-member": {
    organization: { ...ready, connectedApps: connectedApps({ editable: false }) },
  },
  long: {
    organization: {
      ...ready,
      personas: personas({
        templates: [
          {
            ...CAREFUL,
            name: "Careful with everything that touches the ferry company's booking and payments",
            description:
              "Asks before it touches money, people's data, the timetable published to the harbour office, or anything a passenger sees on the day of travel",
          },
          DESIGNER,
          { ...DESIGNER, id: "quiet", name: "Quiet", description: "" },
        ],
      }),
    },
  },
  "hq-attention": {
    organization: {
      ...ready,
      hq: hq({
        ...HQ_RUNNING,
        state: { kind: "degraded", tone: "attention", word: "Needs attention" },
        troubles: [
          "Mate's database isn't answering.",
          "The key for the deploy tokens is broken, so stages and production can't be deployed.",
        ],
      }),
    },
  },
  "hq-sign-in": {
    organization: {
      ...ready,
      hq: hq({
        ...HQ_RUNNING,
        state: { kind: "down", tone: "failed", word: "Refused your sign-in" },
        coreDay: null,
        core: null,
        press: "sign-in-again",
      }),
    },
  },
  "no-organization": { organization: null },
} satisfies Record<(typeof states.states)[number]["id"], HowMatesWorkProps>;
