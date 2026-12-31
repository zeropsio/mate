import {
  AccountFixture,
  type AccountFixtureProps,
  CHIEF,
  CHIEF_OFFERED,
  LED,
  NINA,
  PANEL,
  PICTURED,
} from "./account-panel.fixtures";
import states from "./account-panel.states";
import { defineFlow } from "./mount";

const EIGHT_MORE = [
  "Fernhill Books",
  "Harbour & Pine",
  "Institute for Applied Research and Development of Sustainable Systems",
  "Juniper Labs",
  "Kestrel Freight",
  "Linden Clinic",
  "Marlow Press",
  "Orchard Row",
].map((name, at) => ({ id: `x${String(at)}`, membershipId: `mx${String(at)}`, name }));

const waiting = (count: number | "unknown") => ({ count, muted: false });

export default defineFlow<(typeof states.states)[number], AccountFixtureProps>(states, {
  view: AccountFixture,
  frame: "page",
  states: {
    owner: {},
    developer: {
      panel: {
        organizationRole: "Developer",
        invites: false,
        facts: { ...PANEL.facts, credit: null },
        pages: {
          ...PANEL.pages,
          organization: PANEL.pages.organization.filter(
            ({ to }) =>
              to !== "/settings/billing" && to !== "/settings/activity" && to !== "/settings/voice",
          ),
        },
      },
    },
    "needed-elsewhere": {
      person: { ...NINA, neededElsewhere: "Something needs you in Atelier Fox and Nina's sandbox" },
      panel: { waits: { o2: waiting(3), o3: waiting(1) } },
    },
    "quiet-elsewhere": {
      person: { ...NINA, neededElsewhere: "Something needs you in Fernhill Books" },
      panel: {
        organizations: [...PANEL.organizations, ...EIGHT_MORE.slice(0, 2)],
        waits: {
          o1: waiting("unknown"),
          o2: { count: 2, muted: true },
          o3: waiting("unknown"),
          x0: waiting(12),
        },
      },
    },
    "mute-refused": {
      panel: {
        mutes: {
          ...PANEL.mutes,
          failure: "HQ is not answering. Try again in a moment.",
        },
      },
    },
    "many-organizations": {
      person: {
        ...NINA,
        neededElsewhere: "Something needs you in Nina's sandbox and Linden Clinic",
      },
      panel: {
        organizations: [...PANEL.organizations, ...EIGHT_MORE],
        invitations: [{ id: "i1", name: "Studio Fox" }],
        waits: { o3: waiting(1), x5: waiting(12) },
      },
    },
    "one-organization": { panel: { organizations: PANEL.organizations.slice(0, 1) } },
    invited: {
      panel: {
        organizations: PANEL.organizations.slice(0, 1),
        invitations: [{ id: "i1", name: "Studio Fox" }],
      },
    },
    "no-chief": {
      chief: CHIEF_OFFERED,
      panel: { chiefOffer: { mates: LED.slice(0, 4), onSetUp: () => {} } },
    },
    "no-chief-many": {
      chief: CHIEF_OFFERED,
      panel: { chiefOffer: { mates: LED, onSetUp: () => {} } },
    },
    "no-chief-one": {
      chief: CHIEF_OFFERED,
      panel: { chiefOffer: { mates: LED.slice(0, 1), onSetUp: () => {} } },
    },
    "no-chief-none": {
      chief: CHIEF_OFFERED,
      panel: { chiefOffer: { mates: [], onSetUp: () => {} } },
    },
    "chief-working": { chief: { ...CHIEF, dot: null, works: true } },
    "chief-setting-up": { chief: { ...CHIEF, dot: null, setup: "running" } },
    "chief-stopped": { chief: { ...CHIEF, dot: "attention", setup: "stopped" } },
    "rings-off": { panel: { facts: { ...PANEL.facts, rings: false } } },
    "credit-low": {
      panel: {
        facts: {
          ...PANEL.facts,
          credit: { amount: "$4.10", tone: "low", live: true, words: "credit running low" },
        },
      },
    },
    "credit-not-live": {
      panel: {
        facts: {
          ...PANEL.facts,
          credit: { amount: "$1,284", tone: "quiet", live: false, words: "not live" },
        },
      },
    },
    "sign-out-failed": {
      panel: { signOut: { busy: false, failed: true, onPress: () => {} } },
    },
    "long-names": {
      person: {
        name: "Maximiliana Featherstonehaugh-Cholmondeley",
        picture: null,
        organization: "The Long Now Research Cooperative of Greater Bohemia",
        organizationPicture: null,
      },
      panel: {
        name: "Maximiliana Featherstonehaugh-Cholmondeley",
        email: "maximiliana.featherstonehaugh-cholmondeley@research.example",
        organization: {
          id: "o1",
          membershipId: "m1",
          name: "The Long Now Research Cooperative of Greater Bohemia",
          roleCode: "OWNER",
        },
      },
    },
    pictures: {
      person: PICTURED.person,
      panel: {
        organization: PICTURED.organization,
        organizations: [PICTURED.organization, ...PICTURED.others],
      },
    },
    "menu-closed": { upright: true },
  },
});
