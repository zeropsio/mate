import type { ClientSettingsPatch } from "@t3tools/contracts/settings";

import type { EvidenceFixture } from "./mount";

const AT_DEFAULTS = {
  sendShortcut: "enter",
  followUps: "steer",
  showSkillsInSlashMenu: true,
  timestampFormat: "locale",
  diffIgnoreWhitespace: true,
  adobeExpressPanel: false,
  designCanvas: false,
} as const satisfies ClientSettingsPatch;

const page = (clientSettings: ClientSettingsPatch): EvidenceFixture<Record<string, never>> => ({
  kind: "evidence",
  props: {},
  evidence: { viewer: { user: null, activeOrganization: null }, clientSettings },
});

export const generalAtDefaults = page(AT_DEFAULTS);

export const generalChanged = page({
  sendShortcut: "mod-enter-multiline",
  followUps: "queue",
  showSkillsInSlashMenu: false,
  timestampFormat: "24-hour",
  diffIgnoreWhitespace: false,
  adobeExpressPanel: true,
  designCanvas: true,
});
