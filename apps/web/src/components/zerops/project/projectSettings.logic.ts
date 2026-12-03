import { hqOperationOf, type PlaceAddresses } from "@t3tools/client-runtime/data";
import type { GroupFlow } from "@t3tools/client-runtime/zerops";
import type { HqOperation } from "@t3tools/client-runtime/zerops/hq";
import type { MateRowActions } from "../mateActions/mateRowActions";
import type { ZeropsMenuAction } from "../ZeropsProjectMenu";

const SECTIONS = [
  { id: "vault", label: "Vault", summary: "Values for places and Mates" },
  { id: "places", label: "Places", summary: "Production, Stage and their addresses" },
  { id: "mates", label: "Mates", summary: "Workspaces, agents and sign-ins" },
  { id: "automation", label: "Automation", summary: "Automated Mates and task sources" },
  { id: "people", label: "People and access", summary: "Who can reach places and Mates" },
  { id: "merging", label: "Merging and releasing", summary: "Merge policy and draft mode" },
  { id: "code", label: "Code", summary: "Repositories and mirrors" },
  { id: "project", label: "Project", summary: "Name, spend and deletion" },
] as const;

export type ProjectSettingsSection = (typeof SECTIONS)[number]["id"];
export const DEFAULT_PROJECT_SETTINGS_SECTION = SECTIONS[0].id;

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
  readonly mateOperations?: ReadonlyArray<string>;
  readonly accessRequest?: boolean;
  readonly codeKey?: boolean;
  readonly projectOperation?: string | undefined;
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
export function projectSettingsSections(
  attention: SettingsAttention,
  summary?: {
    readonly flow: Pick<GroupFlow, "production" | "stages">;
    readonly mateCount: number;
  },
) {
  const marks: Partial<Record<ProjectSettingsSection, boolean>> = {
    places:
      attention.hiddenPlaces === true ||
      attention.finishSetup === true ||
      attention.placeOperation === true ||
      attention.places?.some((place) => place.attention) === true,
    mates: (attention.mateOperations?.length ?? 0) > 0,
    people: attention.accessRequest === true,
    code: attention.codeKey === true,
    project: attention.projectOperation !== undefined,
  };
  const summaries: Partial<Record<ProjectSettingsSection, string | undefined>> =
    summary === undefined
      ? {}
      : {
          places:
            [
              summary.flow.production.kind === "live"
                ? "Production live"
                : summary.flow.production.kind === "outside"
                  ? "Production outside Mate"
                  : "stop" in summary.flow.production
                    ? "Production"
                    : undefined,
              summary.flow.stages.length === 0
                ? undefined
                : summary.flow.stages.length === 1
                  ? "Stage"
                  : `${summary.flow.stages.length} stages`,
            ]
              .filter(Boolean)
              .join(" · ") || undefined,
          mates: summary.mateCount === 1 ? "1 Mate" : `${summary.mateCount} Mates`,
        };
  return SECTIONS.map((section) => ({
    ...section,
    summary: summaries[section.id] ?? section.summary,
    attention: marks[section.id] === true,
  }));
}
