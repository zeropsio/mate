export const settingsSections = {
  places: { title: "Places", line: "Stage, Production and addresses" },
  values: { title: "Values", line: "Vault values" },
  mates: { title: "Mates", line: "Mates in this project" },
  access: { title: "Access", line: "Who can reach this project" },
  automation: { title: "Automation", line: "Automated Mates and task sources" },
  people: { title: "People", line: "Members and invitations" },
} as const;

export type SettingsSectionId = keyof typeof settingsSections;

export const projectSettingsSections = [
  "places",
  "values",
  "mates",
  "access",
  "automation",
] as const;
export const organizationSettingsSections = ["people"] as const;
export const defaultSettingsSection = "places";

export interface SettingsSearch {
  readonly setup?: SettingsSectionId;
}

/** Without a known section the address opens the index, with Places alongside it when it fits. */
export function settingsSearch(raw: Record<string, unknown>): SettingsSearch {
  const setup = [...projectSettingsSections, ...organizationSettingsSections].find(
    (id) => id === raw.setup,
  );
  return setup === undefined ? {} : { setup };
}
