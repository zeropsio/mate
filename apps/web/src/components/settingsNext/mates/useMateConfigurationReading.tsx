import { useAtomValue } from "@effect/atom-react";
import {
  mateDeletionOf,
  mateHandOverOf,
  mateProjectChangeOf,
  mateRestartOf,
  menuFaceOf,
  projectMoveOf,
  shownHqMateDirectoryAtom,
} from "@t3tools/client-runtime/data";
import { useMateRow } from "~/zerops/useMateRow";
import { mateNoComputer } from "../../zerops/useMateSetUpPress";
import { projectMates, type ProjectMate } from "@t3tools/client-runtime/data/projections/mate";
import { mateWorkMarks, type MateWorkMark } from "@t3tools/client-runtime/data/projections/work";
import type { MateSignInStanding } from "@t3tools/client-runtime/zerops/mateSignIn";
import {
  mateComingChip,
  mateConnection,
  mateStateChip,
  type MateConnection,
} from "@t3tools/client-runtime/data/mateStatus";
import type { EnvironmentId } from "@t3tools/contracts";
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
import { useNowMs } from "~/zerops/useNowMs";
import { useMateSignIn } from "~/zerops/useMateSignIn";
import { useMateUpdating } from "~/zerops/useMateMoments";
import {
  useMateAwayNow,
  useMateHqOfflineSince,
  useMateOfflineSince,
} from "~/zerops/useMenuMateReadings";
import { useHqProjectPerson } from "~/zerops/useZeropsMateOwners";
import { useHeldZeropsDetailCandidates } from "~/zerops/useZeropsCandidates";

import { isComingMate, settingsMateRowReading } from "./mates.logic";

/** A project's held row (`useHeldCandidate`); undefined where none is held. */
type HeldCandidate = ReturnType<typeof useHeldCandidate>;

type ConfigurationStatus = {
  readonly connection: MateConnection | undefined;
  /** Up as the Mate's row says it (`mateRow.up`). */
  readonly up: boolean;
  readonly updateFailed: boolean;
  readonly pauseTime: string | undefined;
};

export function useComingMateReading(member: ProjectMate) {
  const birth = useSharedBirths().find((reading) => reading.id === member.key);
  const reading = birth === undefined ? undefined : sharedBirthPresentation(birth);
  const shown = comingMember(member);
  const face = {
    tint: shown.face?.tint ?? "slate",
    shape: shown.face?.shape,
    state: reading?.stopped ? "closed" : "waking",
  } as const;
  const chip = mateComingChip(reading?.stopped === true, reading?.row);
  return {
    name: shown.name,
    face,
    chip,
    line: reading?.row,
    birthId: birth?.id,
    reading: settingsMateRowReading(chip, member.visibility, undefined, member.automated),
  };
}

const NO_WORK_MARKS = Atom.make<Readonly<Record<string, MateWorkMark>>>({});

/** The Mate's state, on its page and on its rows: never its Work, which its rows' marks say. */
function useSettingsMateState(
  projectId: string,
  candidate: HeldCandidate,
  name: string,
  signIn: MateSignInStanding,
  configuration?: ConfigurationStatus,
) {
  const placement = useAtomValue(
    shownHqMateDirectoryAtom,
    (directory) => directory.mates[projectId],
  );
  const current = placement?.mate?.work;
  // Its current Work stops it only where that failed, as its card and its menu row stand it.
  const orgId = useAccountOrgId();
  const workMarks = useProjection(mateWorkMarks, orgId, NO_WORK_MARKS);
  const workFailed = workMarks[projectId]?.failed === true;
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
  const nowMs = useNowMs();
  const projectChange = mateProjectChangeOf(operation.hq.operation);
  const restart = mateRestartOf(operation);
  // Where its computer stands in a stop and a start, as its row says it (`mateRow.stop`).
  const row = useMateRow(projectId);
  const inFlight =
    mateDeletionLine(deletion) ??
    (row.backBeforeHq
      ? undefined
      : (mateRestartLine(restart) ?? mateProjectChangeLine(projectChange, nowMs))) ??
    mateHandOverLine(mateHandOverOf(operation)) ??
    mateMoveLine(projectMoveOf(operation), candidate?.project.name ?? name) ??
    // Set up Mate makes it a computer: it comes up, as its menu row says, not Not answering.
    (row.settingUp === true
      ? { kind: "setting-up", text: `Starting ${name}'s computer…` }
      : undefined);
  const { stop } = row;
  // No computer, as HQ or the held listing reads it (a computer deleted while its Mate was already
  // offline, which HQ keeps offline): its menu row and page say so, not Not answering.
  const noContainer = mateNoComputer(row.noContainer, candidate);
  const chip = mateStateChip({
    name,
    operation: inFlight,
    noContainer,
    stop,
    keyRefused: personFacts?.keyRefused,
    updateFailed: configuration?.updateFailed === true,
    running: configuration?.up === true,
    connection: configuration?.connection,
    pauseTime: configuration?.pauseTime,
    signIn,
    working: activityKind === "working",
    needsInput: activityKind === "input" || activityKind === "approval",
    waitsOnViewer: personFacts?.waitsOnViewer,
    owner: personFacts?.owner?.called,
    paused,
    failedRun,
    // Which of its builds failed names why, once its Work failed.
    workFailures: workFailed ? current?.failed : undefined,
  });
  return {
    chip,
    deletion,
    person: personFacts,
    operationLine: inFlight,
    projectChange,
    restart,
    stop,
    noContainer,
  };
}

export function useMateConfigurationReading(
  member: ProjectMate,
  projectId: string,
  candidate: HeldCandidate,
  environmentId: EnvironmentId | undefined,
  organization: string | undefined,
  { page = false }: { readonly page?: boolean } = {},
) {
  const orgId = useAccountOrgId();
  const activity = mateActivityAtom(projectId);
  const state = useAtomValue(activity, menuFaceOf);
  const pausedUntil = useAtomValue(activity, (reading) => reading?.pausedUntil);
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  const pauseTime =
    pausedUntil === undefined ? undefined : formatUpcomingTimestamp(pausedUntil, timestampFormat);
  const tabOfflineSince = useMateOfflineSince(projectId, candidate?.key, candidate?.presence);
  const hqOfflineSince = useMateHqOfflineSince(projectId, candidate?.presence);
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
  const face = { ...row.face, state } as const;
  const { person, ...stateReading } = useSettingsMateState(projectId, candidate, name, signIn, {
    connection,
    up,
    updateFailed: row.updateFailed,
    pauseTime,
  });
  return {
    orgId,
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
 * A Mate's Mates row: whether it can work, what its menu row says where it cannot answer, and under
 * its name its owner and the version HQ last heard (`mateRow`). The Overview's Mates door reads its
 * face and whether it can work.
 */
function useSettingsMateRowReading(
  member: ProjectMate,
  projectId: string,
  candidate: HeldCandidate,
) {
  const { name, face, person, chip, version } = useMateConfigurationReading(
    member,
    projectId,
    candidate,
    undefined,
    undefined,
  );
  return {
    name,
    face,
    /** Whether it can work, the one state its card says (`mateCardState`). */
    chip: chip.canWork,
    reading: settingsMateRowReading(chip, member.visibility, person, member.automated, {
      canWork: chip.canWork,
      version,
      name,
    }),
  };
}

/** A Mate as its Mates row reads it: its name, its face and its row's reading, placed or coming. */
type MateRowRead =
  | ({
      readonly coming: false;
      /** Its held row, whose menu offers its stopped operation's presses. */
      readonly candidate: HeldCandidate;
    } & ReturnType<typeof useSettingsMateRowReading>)
  | ({ readonly coming: true } & Pick<
      ReturnType<typeof useComingMateReading>,
      "name" | "face" | "chip" | "reading"
    >);

/**
 * One of the project's Mates read as its Mates row reads it, placed or still coming, handed to
 * `children`; a Mate neither placed nor coming hands none. The Mates tab, Dev on Places and the
 * Overview's Mates door read each Mate through it, so each says the same of it.
 */
export function MateRowReading({
  member,
  children,
}: {
  readonly member: ProjectMate;
  readonly children: (read: MateRowRead | undefined) => ReactNode;
}) {
  if (isComingMate(member))
    return <ComingMateRowReading member={member}>{children}</ComingMateRowReading>;
  if (member.projectId === null) return <>{children(undefined)}</>;
  return (
    <PlacedMateRowReading member={member} projectId={member.projectId}>
      {children}
    </PlacedMateRowReading>
  );
}

function ComingMateRowReading({
  member,
  children,
}: {
  readonly member: ProjectMate;
  readonly children: (read: MateRowRead) => ReactNode;
}) {
  const { name, face, chip, reading } = useComingMateReading(member);
  return <>{children({ coming: true, name, face, chip, reading })}</>;
}

/** The project's held row, as every Mate surface reads it. */
export function useHeldCandidate(projectId: string) {
  return useHeldZeropsDetailCandidates().find((row) => row.project.id === projectId);
}

function PlacedMateRowReading({
  member,
  projectId,
  children,
}: {
  readonly member: ProjectMate;
  readonly projectId: string;
  readonly children: (read: MateRowRead) => ReactNode;
}) {
  const candidate = useHeldCandidate(projectId);
  const read = useSettingsMateRowReading(member, projectId, candidate);
  return <>{children({ coming: false, candidate, ...read })}</>;
}

const NO_PROJECT_MATES = Atom.make<ReadonlyArray<ProjectMate> | undefined>(undefined);

type RowReading = ReturnType<typeof useSettingsMateRowReading>["reading"];

interface MateRowStateLineProps {
  readonly projectId: string;
  /** HQ's application that lists it; none for a Mate in no application, which says only `rest`. */
  readonly groupId: string | undefined;
  readonly candidate: Parameters<typeof useSettingsMateRowReading>[2];
  /** Draws the state's words in the list's own type. */
  readonly render: (line: NonNullable<RowReading["line"]>) => ReactNode;
  /** What the list says wherever the Mate can answer: its main conversation's last message. */
  readonly rest: ReactNode;
}

/**
 * The menu's line of a Mate — its row and its group's lead: its last message (`rest`), and only
 * where the Mate cannot answer at all, that state's words (`settingsMateRowReading`'s `line`),
 * drawn by `render`. A Mate its application's list does not hold says `rest`.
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
  const { chip, reading } = useSettingsMateRowReading(member, projectId, candidate);
  // Off, its row's end says so and its line stays its last message (`mateLineOf`'s `off`).
  const off = chip.kind === "stopped" || chip.kind === "not-answering";
  return off || reading.line === undefined ? rest : render(reading.line);
}
