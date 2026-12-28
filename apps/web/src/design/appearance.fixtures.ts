import type { ClientSettingsPatch } from "@t3tools/contracts/settings";

import type { EvidenceFixture } from "./mount";

const AT_DEFAULTS = {
  appearanceContrast: 100,
  glassOpacity: 80,
  diffColorScheme: "red-green",
  fontFamilySans: "",
  fontFamilyComposer: "",
  fontFamilyCode: "",
  fontFamilyTerminal: "",
  fontSizeInterface: null,
  fontSizePrompt: 14,
  fontSizeCode: 13,
  fontSizeTerminal: 12,
  wordWrap: true,
  fontSmoothing: true,
} as const satisfies ClientSettingsPatch;

const page = (clientSettings: ClientSettingsPatch): EvidenceFixture<Record<string, never>> => ({
  kind: "evidence",
  props: {},
  evidence: {
    viewer: { user: null, activeOrganization: null },
    clientSettings: { ...AT_DEFAULTS, ...clientSettings },
  },
});

export const appearanceAtDefaults = page({});

export const appearanceChanged = page({
  appearanceContrast: 130,
  glassOpacity: 60,
  diffColorScheme: "blue-orange",
  fontFamilySans: "Georgia",
  fontFamilyCode: "Courier New",
  fontSizeInterface: 15,
  fontSizeCode: 14,
  wordWrap: false,
});

export const appearanceLongNames = page({
  fontFamilySans: "Helvetica Neue, Segoe UI, Ubuntu, Cantarell, sans-serif",
  fontFamilyCode: "JetBrains Mono, Fira Code, Cascadia Code, monospace",
});
