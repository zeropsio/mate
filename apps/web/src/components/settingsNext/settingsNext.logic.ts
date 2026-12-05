export const settingsSections = {
  places: { title: "Places", line: "Stage, Production and addresses" },
  values: { title: "Values", line: "Vault values" },
  mates: { title: "Mates", line: "Mates in this project" },
  access: { title: "Access", line: "Who can reach this project" },
  automation: { title: "Automation", line: "Automated Mates and task sources" },
  general: { title: "General", line: "Project name and who can merge and release" },
  people: { title: "People", line: "Members and invitations" },
} as const;

export type SettingsSectionId = keyof typeof settingsSections;

export const projectSettingsSections = [
  "places",
  "values",
  "mates",
  "access",
  "automation",
  "general",
] as const;
export const organizationSettingsSections = ["people"] as const;
export const defaultSettingsSection = "places";

export interface SettingsSearch {
  readonly setup?: SettingsSectionId;
  readonly place?: string;
  readonly domain?: string;
  readonly mate?: string;
  readonly member?: string;
  readonly invite?: true;
}

/** Without a known section the address opens the index, with Places alongside it when it fits. */
export function settingsSearch(raw: Record<string, unknown>): SettingsSearch {
  const setup = [...projectSettingsSections, ...organizationSettingsSections].find(
    (id) => id === raw.setup,
  );
  if (setup === undefined) return {};
  if (setup === "mates" && typeof raw.mate === "string" && raw.mate !== "") {
    return { setup, mate: raw.mate };
  }
  if (setup === "people") {
    if (raw.invite === true) return { setup, invite: true };
    if (typeof raw.member === "string" && raw.member !== "") return { setup, member: raw.member };
  }
  const place =
    setup === "places" && typeof raw.place === "string" && raw.place !== "" ? raw.place : undefined;
  if (place === undefined) return { setup };
  const domain = typeof raw.domain === "string" && raw.domain !== "" ? raw.domain : undefined;
  return domain === undefined ? { setup, place } : { setup, place, domain };
}
