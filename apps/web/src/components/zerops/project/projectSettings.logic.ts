import { hqOperationOf, mateRestartOf, type PlaceAddresses } from "@t3tools/client-runtime/data";
import type { GroupFlow } from "@t3tools/client-runtime/zerops";
import { ZEROPS_AGENT_NAMES } from "@t3tools/client-runtime/zerops/agentSignIn";
import type { HqOperation } from "@t3tools/client-runtime/zerops/hq";
import {
  mateSignInNeeded,
  type MateSignInStanding,
} from "@t3tools/client-runtime/zerops/mateSignIn";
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

const MATE_LIFECYCLE_ACTIONS = new Set(["start", "stop", "restart"]);

export function mateSettingsActions(actions: MateRowActions | undefined) {
  const entries =
    actions?.entries.filter((entry): entry is ZeropsMenuAction => !("separator" in entry)) ?? [];
  const lifecycle = entries.filter(
    ({ id }) =>
      MATE_LIFECYCLE_ACTIONS.has(id) || id.startsWith("continue-") || id.startsWith("end-"),
  );
  const identity = entries.find(({ id }) => id === "identity");
  const projectChange = entries.find(({ id }) => id === "move");
  const handOver = entries.find(({ id }) => id === "assign");
  const leave = entries.find(({ id }) => id === "leave");
  const access = entries.some(({ id }) => id === "access");
  const platform = entries.some(({ id }) => id === "open-in-platform");
  const deletion = entries.find(({ id }) => id === "delete" || id === "delete-held");
  const notifications =
    actions?.toggleMute === undefined
      ? undefined
      : { enabled: !actions.muted, toggle: actions.toggleMute };
  return {
    lifecycle,
    identity,
    projectChange,
    handOver,
    leave,
    access,
    platform,
    deletion,
    notifications,
  };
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

export function mateConfigurationLine({
  automated,
  mine,
  owner,
  version,
  signIn,
  signers,
  operation,
  operationWaiting,
}: {
  readonly automated: boolean;
  readonly mine: boolean;
  readonly owner: string | undefined;
  readonly version: string | undefined;
  readonly signIn: MateSignInStanding;
  readonly signers: Readonly<Record<string, string>> | undefined;
  readonly operation: HqOperation | undefined;
  readonly operationWaiting: boolean;
}) {
  const ownership = automated ? "Automated" : mine ? "Yours" : owner && `Owned by ${owner}`;
  const signInNeeded = !automated && mateSignInNeeded(signIn) ? signIn : undefined;
  let agents = signInNeeded?.line;
  if (!automated && signInNeeded === undefined) {
    const names = Object.entries(ZEROPS_AGENT_NAMES).flatMap(([id, name]) =>
      signers?.[id] === undefined ? [] : [name],
    );
    if (names.length > 0) agents = `${names.join(", ")} signed in`;
    else if (signIn.kind === "signed-in") agents = "Agent signed in";
    else if (signIn.kind === "without-sign-in" && signIn.agentReady)
      agents = "Runs without sign-in";
  }
  const restartFailed = mateRestartOf({ hq: { operation } }).kind === "failed";
  const lifecycle = operationWaiting
    ? "Operation waiting"
    : restartFailed
      ? "Restart failed"
      : undefined;
  return {
    line: [ownership, agents, version, lifecycle].filter(Boolean).join(" · "),
    attention: signInNeeded?.waitsOnViewer === true || operationWaiting || restartFailed,
  };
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
