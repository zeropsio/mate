import { oneOrMany } from "@t3tools/shared/listWords";
import { useAtomValue } from "@effect/atom-react";
import {
  accountReadsAtom,
  changeWorkKey,
  shownHqAppChangesAtom,
  shownHqNavigationAtom,
} from "@t3tools/client-runtime/data";
import { Atom } from "effect/reactivity";
import { useMemo } from "react";
import { useAccountDataOptional } from "~/zerops/accountData";
import type { ZeropsMateIdentity } from "~/zerops/mateIdentities";
import { useZeropsSessionOptional } from "~/zerops/sessionContext";
import { useHqPersonNames } from "~/zerops/useZeropsMateOwners";

import type { HqWorkAsk } from "@t3tools/shared/hqWork";
import {
  changePressWords,
  type ChangeStatus,
  changeReference,
} from "@t3tools/client-runtime/zerops";
import { workNeedWord, type WorkStep } from "@t3tools/client-runtime/zerops/work/workStep";
import type { MateFlowChange } from "@t3tools/client-runtime/zerops/projectFlow";
import { RECIPE_REPO } from "@t3tools/shared/recipeRepo";
import type { HqNavigationChange } from "@t3tools/shared/hqStream";
import {
  changeStandingLine,
  type ChangeStandingLine,
  type StandingReader,
} from "@t3tools/client-runtime/zerops";

import type { ReviewTarget } from "~/zerops/review";

/**
 * The changes the application menu lists and counts: its code changes. The menu has no item for a
 * recipe change, so counting one would give a waiting count and a Mate line that lead nowhere; the
 * Board and the projects page show every change HQ lists.
 */
export function applicationChangeStandings<
  Change extends { readonly repos: ReadonlyArray<{ readonly repo: string }> },
>(changes: ReadonlyArray<Change> | undefined): ReadonlyArray<Change> | undefined {
  return changes?.filter((change) => !change.repos.some(({ repo }) => repo === RECIPE_REPO));
}

/** A change the menu's jump box finds: its standing line where the reader has a press on it. */
export interface MenuStandingItem {
  /** `#number`. */
  readonly key: string;
  readonly target: Extract<ReviewTarget, { readonly kind: "change" }>;
  /** "#12": its number alone names it in the project. */
  readonly label: string;
  /** Its Mate, by name. */
  readonly by: { readonly name: string } | undefined;
  readonly mateProjectId?: string | undefined;
  readonly standingLine: ChangeStandingLine;
}

export function menuStandingItem(input: {
  readonly change: HqNavigationChange;
  readonly groupId: string;
  readonly by: MenuStandingItem["by"];
  readonly reader: StandingReader;
  readonly mateProjectId?: string | null | undefined;
}): MenuStandingItem | undefined {
  const { change, groupId, by, reader } = input;
  const line = changeStandingLine(change, reader);
  if (line === undefined) return undefined;
  const reference = `#${String(change.number)}`;
  return {
    key: reference,
    target: { kind: "change", groupId, number: change.number },
    label: reference,
    by,
    mateProjectId:
      input.mateProjectId === null ? undefined : (input.mateProjectId ?? change.mateProjectId),
    standingLine: line,
  };
}

/** What waits for production, as the menu's release mark tells it (`releaseWaits`). */
export interface ReleaseWaiting {
  /** How many changes the release carries (HQ's `summary.changeCount`). */
  readonly count: number;
  /** It waits for the project's first production, which Put it live makes. */
  readonly first?: true;
}

/** The release mark's words: what waits for production, or for the first. */
export function releaseTagTip(release: ReleaseWaiting): string {
  const { count } = release;
  // Before a first production a release may carry changes outside production's setup, uncounted.
  if (count <= 0)
    return release.first === true ? "Ready for the first production" : "Ready for production";
  const waits = oneOrMany(count, "1 change waits", `${String(count)} changes wait`);
  return release.first === true ? `${waits} for the first production` : `${waits} for production`;
}

type RowButton = "Review" | "View";
export interface MateStandingLine {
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
  workAsks?: ReadonlyMap<string, HqWorkAsk>,
): ReadonlyArray<MateStandingLine> {
  const lines = changes.flatMap((change) => {
    const row = changeStandingLine(change, reader);
    if (row?.workKind === undefined) return [];
    const { step, status, title, presses, review } = row;
    if (step.state === "ended" || step.state === "merged" || step.state === "live") return [];
    const crewmates = step.cell === "D1" ? crewmatesFor?.(change) : undefined;
    const ask = workAsks?.get(changeWorkKey(change.number));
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
      reader.relatedChange?.(number)?.title ??
      changes.find((other) => other.number === number)?.title;
    const viewBase = row.basePresses?.find((press) => press.kind === "view-base");
    const inked = row.ink;
    const line: MateStandingLine = {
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
        right.line.number - left.line.number,
    )
    .map(({ line }) => line);
}

/**
 * What the chat reads of one Mate's work from the mounted account: its application's changes
 * (`shownHqAppChangesAtom`), whether HQ's navigation is live, and the people HQ names.
 */
export function useZeropsMateStanding(mate: ZeropsMateIdentity | undefined) {
  const session = useZeropsSessionOptional();
  const account = useAccountDataOptional();
  const data = account?.data;
  const orgId = account?.orgId ?? null;
  const groupId =
    session?.status === "signed-in" &&
    session.activeOrganization?.id === orgId &&
    mate?.chief !== true
      ? mate?.groupId
      : undefined;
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
  const person = useHqPersonNames(orgId ?? undefined);
  return { changes, hqLive, person };
}
