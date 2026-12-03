import { hqOperationOf, type PlaceAddresses } from "@t3tools/client-runtime/data";
import type { HqOperation } from "@t3tools/client-runtime/zerops/hq";
import type { MateRowActions } from "../mateActions/mateRowActions";
import type { ZeropsMenuAction } from "../ZeropsProjectMenu";

const SECTIONS = [
  { id: "vault", label: "Vault" },
  { id: "places", label: "Places" },
  { id: "mates", label: "Mates" },
  { id: "automation", label: "Automation" },
  { id: "people", label: "People and access" },
  { id: "merging", label: "Merging and releasing" },
  { id: "code", label: "Code" },
  { id: "project", label: "Project" },
] as const;

export type ProjectSettingsSection = (typeof SECTIONS)[number]["id"];

export function projectSettingsSection(value: unknown): ProjectSettingsSection | undefined {
  return SECTIONS.find(({ id }) => id === value)?.id;
}

const MATE_LIFECYCLE_ACTIONS = new Set(["start", "stop", "restart", "update", "open-in-platform"]);
const MATE_CONFIGURATION_ACTIONS = new Set([
  "rename-agent",
  "face",
  "assign",
  "move",
  "leave",
  "access",
]);

export function mateSettingsActions(
  actions: MateRowActions | undefined,
  checkUnavailable?: string,
) {
  const entries =
    actions?.entries.filter((entry): entry is ZeropsMenuAction => !("separator" in entry)) ?? [];
  const lifecycle = entries.filter(
    ({ id }) =>
      MATE_LIFECYCLE_ACTIONS.has(id) || id.startsWith("continue-") || id.startsWith("end-"),
  );
  const rows = entries.filter(({ id }) => MATE_CONFIGURATION_ACTIONS.has(id));
  const check =
    entries.find(({ id }) => id === "check-for-updates") ??
    (checkUnavailable === undefined || actions?.setupOnly === true
      ? undefined
      : {
          id: "check-for-updates",
          label: "Check for updates",
          disabled: true,
          why: checkUnavailable,
        });
  const deletion = entries.find(({ id }) => id === "delete" || id === "delete-held");
  const version = entries.find(({ id }) => id === "server-version")?.label;
  const notifications =
    actions?.toggleMute === undefined
      ? undefined
      : { enabled: !actions.muted, toggle: actions.toggleMute };
  return { lifecycle, rows, check, deletion, version, notifications };
}

export interface SettingsAttention {
  /** Only the places this reader can see, and the requests HQ names for those they cannot see. */
  readonly places?: ReadonlyArray<PlaceSettingsRead>;
  readonly hiddenPlaces?: boolean;
  readonly finishSetup?: boolean;
  readonly placeOperation?: boolean;
  readonly mateOperation?: boolean;
  readonly accessRequest?: boolean;
  readonly codeKey?: boolean;
  readonly projectOperation?: boolean;
}

export interface PlaceSettingsRead {
  readonly addressCount: number | undefined;
  readonly attention: boolean;
}

export function placeSettingsRead({
  addresses,
  keyHeld,
  keyInvalid,
  operation,
}: {
  readonly addresses?: PlaceAddresses | undefined;
  readonly keyHeld?: boolean | undefined;
  readonly keyInvalid?: boolean | undefined;
  readonly operation?: HqOperation | undefined;
}): PlaceSettingsRead {
  return {
    addressCount:
      addresses?.state === "ready" && addresses.portsState === "ready"
        ? addresses.domains.length +
          addresses.zerops.reduce((count, row) => count + row.hosts.length, 0) +
          addresses.ports.length
        : undefined,
    attention:
      keyInvalid === true ||
      keyHeld === false ||
      operationNeedsReader(operation) ||
      addresses?.domains.some(
        ({ face }) => face === "dns" || face === "elsewhere" || face === "certificate-failed",
      ) === true,
  };
}

export function operationNeedsReader(operation: HqOperation | undefined): boolean {
  if (operation === undefined) return false;
  const standing = hqOperationOf(operation, operation.kind);
  return standing.kind === "waiting" && (standing.yours || standing.endable === true);
}

/** The section holding an action wears its owner's mark, even while another section is open. */
export function projectSettingsSections(attention: SettingsAttention) {
  const marks: Partial<Record<ProjectSettingsSection, boolean>> = {
    places:
      attention.hiddenPlaces === true ||
      attention.finishSetup === true ||
      attention.placeOperation === true ||
      attention.places?.some((place) => place.attention) === true,
    mates: attention.mateOperation === true,
    people: attention.accessRequest === true,
    code: attention.codeKey === true,
    project: attention.projectOperation === true,
  };
  return SECTIONS.map((section) => ({ ...section, attention: marks[section.id] === true }));
}
