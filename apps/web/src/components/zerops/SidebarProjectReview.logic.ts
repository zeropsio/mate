import { useAtomValue } from "@effect/atom-react";
import {
  accountReadsAtom,
  changeWorkKey,
  shownHqAppChangesAtom,
  shownHqNavigationAtom,
} from "@t3tools/client-runtime/data";
import { Atom } from "effect/reactivity";
import { useMemo } from "react";
import { useClientSettings } from "~/hooks/useSettings";
import { formatShortTimestamp } from "~/timestampFormat";
import { useAccountDataOptional } from "~/zerops/accountData";
import type { ZeropsMateIdentity } from "~/zerops/mateIdentities";
import { useMatePreview } from "~/zerops/projectFlows";
import { useZeropsSessionOptional } from "~/zerops/sessionContext";
import { useHqAppDetails } from "~/zerops/useHqAppDetail";
import { useMateNeedsYou, workAsksOf } from "~/zerops/useNeedsYou";
import { useHqAppMateWork } from "~/zerops/useZeropsMateNextStep";
import { useAppWork } from "~/zerops/useAppWork";
import { useHqPersonNames } from "~/zerops/useZeropsMateOwners";

import type { HqMateWork } from "@t3tools/shared/hqStream";
import { isCrewWork, isUnattachedWork } from "@t3tools/client-runtime/zerops";
import type { HqWorkAsk } from "@t3tools/shared/hqWork";
import {
  changePressWords,
  type ChangePlacement,
  type ChangeStatus,
  changeReference,
  workChangeTone,
} from "@t3tools/client-runtime/zerops";
import {
  toldByItsHolder,
  workNeedWord,
  type WorkStep,
} from "@t3tools/client-runtime/zerops/work/workStep";
import type { MateFlowChange } from "@t3tools/client-runtime/zerops/projectFlow";
import { changeWorkTitle, type WorkTitleRows } from "@t3tools/client-runtime/zerops/work/workTitle";
import { RECIPE_REPO } from "@t3tools/shared/hqRecipe";
import type { HqNavigationChange } from "@t3tools/shared/hqStream";
import {
  changeStandingLine,
  type ChangeStandingLine,
  type StandingReader,
} from "@t3tools/client-runtime/zerops";

import type { ReviewTarget } from "~/zerops/review";

/** The changes the application menu and Board show for review. */
export function applicationChangeStandings<Change extends Pick<HqNavigationChange, "repo">>(
  changes: ReadonlyArray<Change> | undefined,
): ReadonlyArray<Change> | undefined {
  return changes?.filter(({ repo }) => repo !== RECIPE_REPO);
}

/** A change the menu's jump box finds: its standing line where the reader has a press on it. */
export interface MenuStandingItem {
  /** `repository#number`. */
  readonly key: string;
  readonly target: Extract<ReviewTarget, { readonly kind: "change" }>;
  /** "#12", with its repository where the project's changes span several. */
  readonly label: string;
  /** Its Mate, by name. */
  readonly by: { readonly name: string } | undefined;
  readonly mateProjectId?: string | undefined;
  readonly standingLine: ChangeStandingLine;
}

export function menuStandingItem(input: {
  readonly change: HqNavigationChange;
  readonly among: ReadonlyArray<HqNavigationChange>;
  readonly groupId: string;
  readonly by: MenuStandingItem["by"];
  readonly reader: StandingReader;
  readonly mateProjectId?: string | null | undefined;
}): MenuStandingItem | undefined {
  const { change, among, groupId, by, reader } = input;
  const line = changeStandingLine(change, reader);
  if (line === undefined) return undefined;
  const { repo: repository, number } = change;
  const reference = `#${String(number)}`;
  return {
    key: `${repository}${reference}`,
    target: { kind: "change", groupId, repository, number },
    label: among.some((other) => other.repo !== change.repo)
      ? `${repository} ${reference}`
      : reference,
    by,
    mateProjectId:
      input.mateProjectId === null ? undefined : (input.mateProjectId ?? change.mateProjectId),
    standingLine: line,
  };
}

/** What waits for production, as the menu's release mark tells it. */
export interface ReleaseWaiting {
  /** How many changes the release carries (HQ's `release.carries`). */
  readonly count: number;
}

/** The release mark's words: what waits for production. */
export function releaseTagTip(release: ReleaseWaiting): string {
  const { count } = release;
  if (count <= 0) return "Ready for production";
  return `${count === 1 ? "1 change waits" : `${String(count)} changes wait`} for production`;
}

type RowButton = "Review" | "View";
export interface MateStandingLine {
  readonly repository: string;
  readonly number: number;
  readonly title: string;
  readonly kind: "draft" | "change";
  readonly step: WorkStep;
  readonly status: ChangeStatus;
  /**
   * Where it stands in a few words, as a row says it after the change's number: whom it asks, whose
   * draft it is, else its short state; `undefined` where HQ says nothing more than its title.
   */
  readonly state: string | undefined;
  /** The ink of Work standing. */
  readonly tone: "attention" | "busy" | "quiet";
  readonly asks: boolean;
  readonly busy: boolean;
  readonly button: RowButton;
  readonly askMate?: { readonly expectedVersion: number } & ReturnType<typeof changePressWords>;
  readonly waitingVersion?: number;
  readonly viewBase?: { readonly number: number; readonly label: `View ${string}` };
  /** The act HQ's Work ask needs of the reader (`workNeedWord`). */
  readonly need?: string;
  readonly words: NonNullable<ChangeStandingLine["review"]>;
}

export function mateStandingRows(
  changes: ReadonlyArray<MateFlowChange>,
  reader: StandingReader,
  crewmatesFor?: (change: MateFlowChange) => ReadonlyArray<string | undefined> | undefined,
  previews?: ChangePlacement["previews"],
  workAsks?: ReadonlyMap<string, HqWorkAsk>,
): ReadonlyArray<MateStandingLine> {
  const lines = changes.flatMap((change) => {
    if (toldByItsHolder(change)) return [];
    const row = changeStandingLine(change, reader, { previews });
    if (row?.workKind === undefined) return [];
    const { step, status, title, presses, review } = row;
    if (step.state === "ended" || step.state === "merged" || step.state === "live") return [];
    const crewmates = step.cell === "D1" ? crewmatesFor?.(change) : undefined;
    const ask = workAsks?.get(changeWorkKey(change.repo, change.number));
    const waitingVersion = presses.includes("not-now") ? change.acceptedVersion?.number : undefined;
    const workingNames = crewmates?.filter((name) => name !== undefined).slice(0, 2) ?? [];
    const others = (crewmates?.length ?? 0) - workingNames.length;
    const state =
      workingNames.length > 0
        ? `${workingNames.join(", ")}${others > 0 ? ` +${others}` : ""} building`
        : others > 0
          ? "Crew building"
          : row.words;
    const words = { ...review, title: state ?? title, detail: review?.detail ?? title };
    const titleOf = (number: number) =>
      reader.relatedChange?.(change.repo, number)?.title ??
      changes.find((other) => other.repo === change.repo && other.number === number)?.title;
    const viewBase = row.basePresses?.find((press) => press.kind === "view-base");
    const inked = workChangeTone(step);
    const line: MateStandingLine = {
      repository: change.repo,
      number: change.number,
      title,
      kind: row.workKind,
      step,
      status,
      state,
      tone: inked === "attention" ? "attention" : inked === "busy" ? "busy" : "quiet",
      asks: ask !== undefined,
      busy: crewmates !== undefined || inked === "busy",
      button: row.button ?? "View",
      ...(presses.includes("ask-mate") && change.acceptedVersion !== undefined
        ? {
            askMate: {
              expectedVersion: change.acceptedVersion.number,
              ...changePressWords("ask-mate", { mateName: reader.mateName }),
            },
          }
        : {}),
      ...(waitingVersion === undefined ? {} : { waitingVersion }),
      ...(ask === undefined ? {} : { need: workNeedWord(ask.kind) }),
      ...(viewBase === undefined
        ? {}
        : {
            viewBase: {
              number: viewBase.number,
              label: `View ${changeReference(viewBase.number, titleOf)}`,
            },
          }),
      words,
    };
    return [{ line, updatedAt: change.updatedAt }];
  });
  return lines
    .sort(
      (left, right) =>
        Number(right.line.asks) - Number(left.line.asks) ||
        Number(right.line.busy) - Number(left.line.busy) ||
        right.updatedAt.localeCompare(left.updatedAt) ||
        right.line.number - left.line.number ||
        left.line.repository.localeCompare(right.line.repository),
    )
    .map(({ line }) => line);
}

type WorkLine = HqMateWork["lines"][number];
type WorkChange = Pick<MateFlowChange, "repo" | "number"> & {
  readonly branch?: string | undefined;
};

interface WorkWriter {
  readonly piece: string;
  readonly name?: string | undefined;
}

interface MateWorkRow {
  readonly key: string;
  readonly branch: string;
  readonly kind: WorkLine["kind"];
  readonly phraseKey: "workspace" | "crew-copy" | "helper" | "branch";
  readonly unsaved: number;
  readonly unpushed: number;
  readonly writer?: WorkWriter | undefined;
  /** The Board task whose work it holds, as the Mate's inventory names it. */
  readonly taskId?: string | undefined;
  /** A crew's own copy or branch (`isCrewWork`). */
  readonly crew?: true | undefined;
}

interface ChangeWriters {
  readonly crewmates: ReadonlyArray<string | undefined>;
  readonly helpers: number;
}

export interface MateWorkRows {
  readonly notDraftYet: ReadonlyArray<MateWorkRow>;
  /** Change numbers belong to their repository. */
  readonly writersByChange: ReadonlyMap<string, ReadonlyMap<number, ChangeWriters>>;
  readonly beads: number;
  readonly lastSeen: string | null;
}

const noWork: MateWorkRows = {
  notDraftYet: [],
  writersByChange: new Map(),
  beads: 0,
  lastSeen: null,
};

const workPhrases = {
  lease: "workspace",
  worktree: "workspace",
  "crew-copy": "crew-copy",
  helper: "helper",
  branch: "branch",
} as const;

/**
 * HQ supplies the attachment. The Work title of the change on a branch (`workTitleOf`) only
 * supplies words for an unattached writer.
 */
export function mateWorkRows(
  work: HqMateWork | undefined,
  changes: ReadonlyArray<WorkChange>,
  linked: boolean,
  workRows: WorkTitleRows | undefined,
): MateWorkRows {
  if (work === undefined) return noWork;
  const titles = new Map(
    changes.flatMap((change) =>
      change.branch === undefined
        ? []
        : [
            [
              JSON.stringify([change.repo, change.branch]),
              changeWorkTitle(change, workRows),
            ] as const,
          ],
    ),
  );
  const unattached: WorkLine[] = [];
  const writersByChange = new Map<string, Map<number, ChangeWriters>>();
  for (const line of work.lines) {
    if (isUnattachedWork(line)) {
      unattached.push(line);
      continue;
    }
    if (line.change === undefined || line.writes === undefined) continue;
    if (line.kind !== "crew-copy" && line.kind !== "helper") continue;
    const repo = writersByChange.get(line.repo) ?? new Map<number, ChangeWriters>();
    const writers = repo.get(line.change) ?? { crewmates: [], helpers: 0 };
    const name = line.holder?.crewmate?.name;
    repo.set(line.change, {
      crewmates: line.kind === "crew-copy" ? [...writers.crewmates, name] : writers.crewmates,
      helpers: writers.helpers + Number(line.kind === "helper"),
    });
    writersByChange.set(line.repo, repo);
  }
  const notDraftYet = unattached
    .sort(
      (left, right) =>
        Number(right.writes !== undefined) - Number(left.writes !== undefined) ||
        right.unsaved - left.unsaved ||
        left.branch.localeCompare(right.branch, "en") ||
        left.repo.localeCompare(right.repo, "en") ||
        left.host.localeCompare(right.host, "en"),
    )
    .map((line): MateWorkRow => {
      const { repo, host, branch, kind, unsaved, unpushed, writes } = line;
      const taskId = line.holder?.taskId;
      return {
        key: JSON.stringify([repo, host, branch]),
        branch,
        kind,
        phraseKey: workPhrases[kind],
        unsaved,
        unpushed,
        ...(taskId === undefined ? {} : { taskId }),
        ...(isCrewWork(line) ? { crew: true as const } : {}),
        ...(writes !== undefined
          ? {
              writer: {
                piece: titles.get(JSON.stringify([repo, writes])) ?? writes,
                name: line.holder?.crewmate?.name,
              },
            }
          : {}),
      };
    });
  return {
    notDraftYet,
    writersByChange,
    beads: notDraftYet.length,
    lastSeen: linked ? null : work.at,
  };
}

/** The strip can describe live crew work on a Draft even when the pill has no reason to show it. */
export function mateWorkStandingRows(
  changes: ReadonlyArray<MateFlowChange>,
  reader: StandingReader,
  work: MateWorkRows,
  previews?: ChangePlacement["previews"],
  workAsks?: ReadonlyMap<string, HqWorkAsk>,
): ReadonlyArray<MateStandingLine> {
  return mateStandingRows(
    changes,
    reader,
    ({ repo, number }) => work.writersByChange.get(repo)?.get(number)?.crewmates,
    previews,
    workAsks,
  );
}

const NO_ROWS: ReadonlyArray<MateStandingLine> = [];

/** The chat's two doors read one Mate's admitted rows from the mounted account. */
export function useZeropsMateStanding(
  mate: ZeropsMateIdentity | undefined,
  surface: "strip" | "pill" = "strip",
) {
  const session = useZeropsSessionOptional();
  const userId = session?.user?.id;
  const account = useAccountDataOptional();
  const data = account?.data;
  const orgId = account?.orgId ?? null;
  const groupId =
    session?.status === "signed-in" &&
    session.activeOrganization?.id === orgId &&
    mate?.chief !== true
      ? mate?.groupId
      : undefined;
  const projectId = mate?.projectId;
  const waits = useMateNeedsYou(projectId);
  const previews = useMatePreview(groupId, projectId);
  const { rows: workRows } = useAppWork(groupId ?? null);
  const changesAtom = useMemo(
    () =>
      Atom.make((get) => {
        const mounted = get(accountReadsAtom);
        if (
          groupId === undefined ||
          mounted === null ||
          mounted.data !== data ||
          mounted.orgId !== orgId
        )
          return undefined;
        return get(shownHqAppChangesAtom)[groupId];
      }),
    [groupId, data, orgId],
  );
  const changes = useAtomValue(changesAtom);
  const hqLive = useAtomValue(shownHqNavigationAtom, (read) => read.link.kind === "live");
  const report = useHqAppMateWork(groupId)[projectId ?? ""];
  const appIds = useMemo(() => (groupId === undefined ? [] : [groupId]), [groupId]);
  const detailRead = useHqAppDetails(appIds)[groupId ?? ""];
  const detail = detailRead?.failure === null ? detailRead.changes : undefined;
  const person = useHqPersonNames(orgId ?? undefined);
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  const mateName = mate?.name;
  const { rows, inventory } = useMemo(() => {
    if (projectId === undefined || mateName === undefined)
      return { rows: NO_ROWS, inventory: undefined };
    const clock = (iso: string) => formatShortTimestamp(iso, timestampFormat);
    const reader: StandingReader = {
      mateName,
      userId,
      person,
      clock,
      workRows,
      relatedChange: (repo, number) =>
        detail?.find((change) => change.repo === repo && change.number === number) ??
        changes?.find((change) => change.repo === repo && change.number === number),
    };
    const mateDetails = detail?.filter((change) => change.mateProjectId === projectId);
    const mateChanges = (
      mateDetails?.map((change) => ({ ...change, hasHead: change.head !== null })) ??
      changes?.filter((change) => change.mateProjectId === projectId) ??
      []
    ).map((change) => {
      const work = workRows.get(changeWorkKey(change.repo, change.number));
      return work === undefined ? change : { ...change, work };
    });
    const work = mateWorkRows(
      report?.work,
      mateDetails ?? mateChanges,
      report?.linked === true,
      workRows,
    );
    const asks = workAsksOf(waits);
    return {
      rows:
        surface === "pill"
          ? mateStandingRows(mateChanges, reader, undefined, previews, asks)
          : mateWorkStandingRows(mateChanges, reader, work, previews, asks),
      inventory:
        surface === "pill" && work.notDraftYet.length > 0
          ? {
              rows: work.notDraftYet,
              mateName,
              lastSeen: work.lastSeen === null ? null : clock(work.lastSeen),
            }
          : undefined,
    };
  }, [
    changes,
    detail,
    mateName,
    person,
    previews,
    projectId,
    report?.work,
    report?.linked,
    surface,
    timestampFormat,
    userId,
    waits,
    workRows,
  ]);
  return {
    groupId,
    orgId,
    rows,
    inventory,
    changes,
    // The start strip needs a successful read. The standing rows can use held detail.
    detail: detailRead?.failure === null ? detail : undefined,
    hqLive,
    person,
  };
}
