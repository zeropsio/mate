import {
  AccountFixture,
  type AccountFixtureProps,
  CHIEF,
  CHIEF_OFFERED,
  LED,
  PANEL,
  PICTURED,
} from "./account-panel.fixtures";
import states from "./account-panel.states";
import { defineFlow } from "./mount";

export default defineFlow<(typeof states.states)[number], AccountFixtureProps>(states, {
  view: AccountFixture,
  frame: "page",
  states: {
    owner: {},
    developer: {
      panel: {
        organizationLine: "Northwind · Developer",
        invites: false,
        facts: { ...PANEL.facts, credit: null },
        pages: {
          ...PANEL.pages,
          organization: PANEL.pages.organization.filter(
            ({ to }) => to !== "/settings/billing" && to !== "/settings/activity",
          ),
        },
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
        organizationLine: "The Long Now Research Cooperative of Greater Bohemia · Owner",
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
