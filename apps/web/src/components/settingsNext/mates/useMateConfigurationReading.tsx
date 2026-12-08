import { useAtomValue } from "@effect/atom-react";
import {
  mateDeletionOf,
  mateHandOverOf,
  mateProjectChangeOf,
  mateRestartOf,
  menuFaceOf,
  projectMoveOf,
  shownHqAppChangesAtom,
  shownHqMateDirectoryAtom,
  shownHqMateIdentitiesAtom,
  shownHqMenuNavigationAtom,
} from "@t3tools/client-runtime/data";
import {
  mateRow,
  projectMates,
  type MateRowFacts,
  type ProjectMate,
} from "@t3tools/client-runtime/data/projections/mate";
import { currentWorkLine } from "@t3tools/client-runtime/zerops";
import type { ZeropsCandidate } from "@t3tools/client-runtime/zerops/candidates";
import {
  mateAgentSummary,
  type MateSignInStanding,
} from "@t3tools/client-runtime/zerops/mateSignIn";
import { mateStopStanding } from "@t3tools/client-runtime/zerops/mateState";
import {
  mateComingChip,
  mateConnection,
  mateStateChip,
  type MateConnection,
} from "@t3tools/client-runtime/data/mateStatus";
import type { EnvironmentId } from "@t3tools/contracts";
import { readMateFace } from "@t3tools/shared/mateFaces";
import { Atom } from "effect/reactivity";
import type { ReactNode } from "react";

import {
  mateDeletionLine,
  mateHandOverLine,
  mateMoveLine,
  mateProjectChangeLine,
  mateRestartLine,
} from "~/components/zerops/SidebarMateRow.logic";
import { useClientSettings } from "~/hooks/useSettings";
import { formatUpcomingTimestamp } from "~/timestampFormat";
import { useAccountOrgId, useProjection } from "~/zerops/accountData";
import { mateAwaySettling } from "~/zerops/lastKnownMate.logic";
import { mateActivityAtom } from "~/zerops/mateActivityAtoms";
import { comingMember } from "~/zerops/menuRows";
import { sharedBirthPresentation, useSharedBirths } from "~/zerops/sharedBirths";
import { useMateSignIn } from "~/zerops/useMateSignIn";
import { useMateUpdating } from "~/zerops/useMateMoments";
import {
  useMateAwayNow,
  useMateHqOfflineSince,
  useMateOfflineSince,
} from "~/zerops/useMenuMateReadings";
import { useHqProjectPerson, usePersonNames } from "~/zerops/useZeropsMateOwners";
import { useZeropsSessionOptional } from "~/zerops/sessionContext";

import { settingsMateRowReading } from "./mates.logic";

const NO_MATE_ROW = Atom.make<MateRowFacts>({
  mate: false,
  name: "Mate",
  up: false,
  version: undefined,
  updateFailed: false,
  automated: false,
  moment: undefined,
});

/** One placed Mate's row facts from the Mate directory (`mateRow`). */
function useMateRow(projectId: string): MateRowFacts {
  const orgId = useAccountOrgId();
  return useProjection(mateRow, orgId === null ? null : { orgId, projectId }, NO_MATE_ROW);
}

type ConfigurationStatus = {
  readonly connection: MateConnection | undefined;
  /** Up as the Mate's row says it (`mateRow.up`). */
  readonly up: boolean;
  readonly updateFailed: boolean;
  readonly pauseTime: string | undefined;
  /** The Mate's own page: its state alone, and its link as this tab sees it. */
  readonly page: boolean;
};

export function useComingMateReading(member: ProjectMate, groupName: string | undefined) {
  const birth = useSharedBirths().find((reading) => reading.id === member.key);
  const reading = birth === undefined ? undefined : sharedBirthPresentation(birth);
  const shown = comingMember(member, groupName);
  const face = {
    tint: shown.face?.tint ?? "slate",
    shape: shown.face?.shape,
    state: reading?.stopped ? "closed" : "waking",
  } as const;
  const chip = mateComingChip(reading?.stopped === true, reading?.row);
  return { name: shown.name, face, chip, line: reading?.row, birthId: birth?.id };
}

/** The page shows the Mate's state. Overview and the Mates row also name its selected Work. */
export function useSettingsMateState(
  projectId: string,
  candidate: ZeropsCandidate | undefined,
  name: string,
  signIn: MateSignInStanding,
  configuration?: ConfigurationStatus,
) {
  const placement = useAtomValue(
    shownHqMateDirectoryAtom,
    (directory) => directory.mates[projectId],
  );
  const appId = placement?.appId;
  const current = placement?.mate?.work;
  const showsWork = configuration?.page !== true && current != null;
  const changes = useAtomValue(shownHqAppChangesAtom, (apps) =>
    appId == null || !showsWork ? undefined : apps[appId],
  );
  const asks = useAtomValue(shownHqMenuNavigationAtom, ({ structure }) =>
    !showsWork ? undefined : structure?.apps.find(({ id }) => id === appId)?.asks,
  );
  const userId = useZeropsSessionOptional()?.user?.id;
  const person = usePersonNames(useAccountOrgId() ?? undefined);
  const work = !showsWork
    ? undefined
    : currentWorkLine(placement?.mate, changes, asks, {
        mateName: name,
        projectId,
        userId,
        person,
      });
  const personFacts = useHqProjectPerson(projectId);
  const activity = mateActivityAtom(projectId);
  const activityKind = useAtomValue(activity, (reading) => reading?.kind);
  const paused = useAtomValue(
    activity,
    (reading) =>
      menuFaceOf(reading) === "sleep" &&
      (reading?.usageLimited === true || reading?.pausedUntil !== undefined),
  );
  // A run that broke off: its error line and the restart that cut it (`mateStoppedLine`).
  const failedRun = useAtomValue(activity, (reading) =>
    reading?.kind === "failed" ? reading : undefined,
  );
  const operation = { hq: { operation: placement?.operation } };
  const deletion = mateDeletionOf({
    operation: operation.hq.operation,
    status: candidate?.project.status,
  });
  const projectChange = mateProjectChangeOf(operation.hq.operation);
  const restart = mateRestartOf(operation);
  const inFlight =
    mateDeletionLine(deletion) ??
    mateRestartLine(restart) ??
    mateProjectChangeLine(projectChange) ??
    mateHandOverLine(mateHandOverOf(operation)) ??
    mateMoveLine(projectMoveOf(operation), candidate?.project.name ?? name);
  const stop = candidate === undefined ? undefined : mateStopStanding(candidate);
  const chip = mateStateChip({
    name,
    operation: inFlight,
    stop,
    updateFailed: configuration?.updateFailed === true,
    running: configuration?.up === true,
    connection: configuration?.connection,
    pauseTime: configuration?.pauseTime,
    signIn,
    work,
    working: activityKind === "working",
    needsInput: activityKind === "input" || activityKind === "approval",
    waitsOnViewer: personFacts?.waitsOnViewer,
    owner: personFacts?.owner?.called,
    paused,
    failedRun,
    workFailures: current?.failed,
  });
  return {
    chip,
    deletion,
    person: personFacts,
    operationLine: inFlight,
    projectChange,
    restart,
    stop,
  };
}

export function useMateConfigurationReading(
  member: ProjectMate,
  projectId: string,
  candidate: ZeropsCandidate | undefined,
  environmentId: EnvironmentId | undefined,
  organization: string | undefined,
  { page = false }: { readonly page?: boolean } = {},
) {
  const orgId = useAccountOrgId();
  const identity = useAtomValue(shownHqMateIdentitiesAtom, (identities) => identities[projectId]);
  const activity = mateActivityAtom(projectId);
  const state = useAtomValue(activity, menuFaceOf);
  const pausedUntil = useAtomValue(activity, (reading) => reading?.pausedUntil);
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  const pauseTime =
    pausedUntil === undefined ? undefined : formatUpcomingTimestamp(pausedUntil, timestampFormat);
  const tabOfflineSince = useMateOfflineSince(projectId, candidate?.key);
  const hqOfflineSince = useMateHqOfflineSince(projectId);
  const row = useMateRow(projectId);
  const { up } = row;
  // A row says a Mate is away only while it is not up: its page says what this tab's link sees.
  const offlineSince = page ? tabOfflineSince : up ? undefined : hqOfflineSince;
  const awayNow = useMateAwayNow(offlineSince);
  const connection = mateConnection({
    page,
    open: member.visibility === "open",
    connected: up,
    updating: useMateUpdating(environmentId ?? null),
    offlineSince,
    settling: offlineSince !== undefined && mateAwaySettling(offlineSince, awayNow),
  });
  const signIn = useMateSignIn(projectId);
  const automatedKey = member.automated ? { organization } : undefined;
  const { name } = row;
  const placed = member.placement?.mate;
  const faceTag = placed?.face;
  const namedFace = faceTag === undefined ? undefined : readMateFace(faceTag);
  const face = {
    tint: identity?.tint ?? namedFace?.tint ?? "slate",
    shape: identity?.shape ?? namedFace?.shape,
    state,
  } as const;
  const { person, ...stateReading } = useSettingsMateState(projectId, candidate, name, signIn, {
    connection,
    up,
    updateFailed: row.updateFailed,
    pauseTime,
    page,
  });
  return {
    orgId,
    identity,
    name,
    face,
    person,
    signIn,
    automatedKey,
    connection,
    version: row.version,
    ...stateReading,
  };
}

/**
 * A Mate's Mates row: its one ranked line, the same on its Overview card, and the facts under its
 * name — its owner, the agents signed in to it (`mateAgentSummary`) and the version HQ last heard
 * (`mateRow`).
 */
export function useSettingsMateRowReading(
  member: ProjectMate,
  projectId: string,
  candidate: ZeropsCandidate | undefined,
) {
  const { name, face, person, chip, signIn, version } = useMateConfigurationReading(
    member,
    projectId,
    candidate,
    undefined,
    undefined,
  );
  return {
    name,
    face,
    reading: settingsMateRowReading(chip, member.visibility, person, member.automated, {
      agents: mateAgentSummary(signIn),
      version,
    }),
  };
}

const NO_PROJECT_MATES = Atom.make<ReadonlyArray<ProjectMate> | undefined>(undefined);

type RowReading = ReturnType<typeof useSettingsMateRowReading>["reading"];

interface MateRowStateLineProps {
  readonly projectId: string;
  /** HQ's application that lists it; none for a Mate in no application, which says only `rest`. */
  readonly groupId: string | undefined;
  readonly candidate: Parameters<typeof useSettingsMateRowReading>[2];
  /** Draws the ranked line in the list's own type. */
  readonly render: (line: NonNullable<RowReading["line"]>) => ReactNode;
  /** What the list says where the Mate's state ranks no line: at rest, its last message. */
  readonly rest: ReactNode;
}

/**
 * A Mate's ranked line (`mate.line`) on a list other than its Mates tab — the menu's row and its
 * group's lead: the very words its Mates row says (`useSettingsMateRowReading`), drawn by `render`;
 * where its state ranks none, `rest`. A Mate its application's list does not hold says `rest`.
 */
export function MateRowStateLine({ projectId, groupId, ...line }: MateRowStateLineProps) {
  const orgId = useAccountOrgId();
  const members = useProjection(
    projectMates,
    orgId === null || groupId === undefined ? null : { orgId, groupId },
    NO_PROJECT_MATES,
  );
  const member = members?.find((each) => each.projectId === projectId);
  return member === undefined ? (
    line.rest
  ) : (
    <ListedMateStateLine member={member} projectId={projectId} {...line} />
  );
}

function ListedMateStateLine({
  member,
  projectId,
  candidate,
  render,
  rest,
}: Omit<MateRowStateLineProps, "groupId"> & { readonly member: ProjectMate }) {
  const { reading } = useSettingsMateRowReading(member, projectId, candidate);
  return reading.line === undefined ? rest : render(reading.line);
}
